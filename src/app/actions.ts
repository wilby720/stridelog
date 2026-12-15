"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, ensureLocalSchema } from "@/db";
import {
  bodyWeights,
  courses,
  equipment,
  people,
  raceResults,
  stravaConnections,
  workoutExercises,
  workoutIntervals,
  workoutPeople,
  workouts,
} from "@/db/schema";
import { requireOwner } from "@/lib/require-owner";
import {
  getStravaConnection,
  registerStravaWebhook,
  syncRecentStravaActivities,
} from "@/lib/strava";
import {
  normalizeUnit,
  parseDurationToSeconds,
  toMeters,
  MILE_METERS,
} from "@/lib/units";

const intervalInputSchema = z.object({
  intervalType: z.string().min(1).default("Interval"),
  distance: z.string().optional().default(""),
  unit: z.string().optional().default("mi"),
  duration: z.string().optional().default(""),
  avgHr: z.string().optional().default(""),
  maxHr: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

const exerciseInputSchema = z.object({
  name: z.string().min(1),
  sets: z.string().optional().default(""),
  reps: z.string().optional().default(""),
  weightLbs: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

const workoutPayloadSchema = z.object({
  id: z.string().uuid().optional(),
  workoutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  activityType: z.string().min(1),
  subtype: z.string().optional().nullable(),
  distance: z.string().optional().default(""),
  unit: z.string().optional().default("mi"),
  duration: z.string().optional().default(""),
  avgHr: z.string().optional().default(""),
  maxHr: z.string().optional().default(""),
  restHr: z.string().optional().default(""),
  effort: z.string().optional().default(""),
  quality: z.string().optional().default(""),
  excludeFromPr: z.boolean().optional().default(false),
  tempF: z.string().optional().default(""),
  weatherConditions: z.array(z.string()).optional().default([]),
  courseId: z.string().optional().default(""),
  newCourseName: z.string().optional().default(""),
  equipmentId: z.string().optional().default(""),
  bodyWeightLbs: z.string().optional().default(""),
  companions: z.array(z.string()).optional().default([]),
  intervalGroupName: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  externalUrl: z.string().optional().default(""),
  fieldPlacement: z.string().optional().default(""),
  fieldSize: z.string().optional().default(""),
  genderPlacement: z.string().optional().default(""),
  genderSize: z.string().optional().default(""),
  groupPlacement: z.string().optional().default(""),
  groupSize: z.string().optional().default(""),
  intervals: z.array(intervalInputSchema).optional().default([]),
  exercises: z.array(exerciseInputSchema).optional().default([]),
});

export type WorkoutPayload = z.infer<typeof workoutPayloadSchema>;

function parseOptionalInt(s?: string): number | null {
  if (!s || !s.trim()) return null;
  const n = Number(s.trim());
  return Number.isFinite(n) ? Math.round(n) : null;
}

function parseOptionalFloat(s?: string): number | null {
  if (!s || !s.trim()) return null;
  const n = Number(s.trim());
  return Number.isFinite(n) ? n : null;
}

export async function saveWorkoutAction(raw: WorkoutPayload): Promise<{ id: string }> {
  await requireOwner();
  await ensureLocalSchema();

  const data = workoutPayloadSchema.parse(raw);

  // Resolve or create course
  let resolvedCourseId: string | null = data.courseId.trim() || null;
  if (!resolvedCourseId && data.newCourseName.trim()) {
    const [createdCourse] = await db
      .insert(courses)
      .values({ name: data.newCourseName.trim() })
      .returning({ id: courses.id });
    resolvedCourseId = createdCourse.id;
  }

  const distNum = parseOptionalFloat(data.distance);
  const unit = normalizeUnit(data.unit);
  const distanceM = distNum != null ? toMeters(distNum, unit) : null;
  const displayDistance = distNum != null ? String(distNum) : null;
  const displayUnit = distNum != null ? unit : null;
  const durationSec = parseDurationToSeconds(data.duration);

  // Normalize & deduplicate companion names case-insensitively
  const seenCompanions = new Set<string>();
  const normalizedCompanions: Array<{ name: string; normalizedName: string }> = [];
  for (const rawName of data.companions) {
    const cleaned = rawName.replace(/\s+/g, " ").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seenCompanions.has(key)) {
      seenCompanions.add(key);
      normalizedCompanions.push({ name: cleaned, normalizedName: key });
    }
  }

  const workoutValues = {
    workoutDate: data.workoutDate,
    activityType: data.activityType,
    subtype: data.subtype?.trim() || null,
    distanceM,
    displayDistance,
    displayUnit,
    durationSec,
    avgHr: parseOptionalInt(data.avgHr),
    maxHr: parseOptionalInt(data.maxHr),
    restHr: parseOptionalInt(data.restHr),
    effort: parseOptionalInt(data.effort),
    quality: parseOptionalInt(data.quality),
    excludeFromPr: data.excludeFromPr,
    tempF: parseOptionalFloat(data.tempF) != null ? String(parseOptionalFloat(data.tempF)) : null,
    weatherConditions: data.weatherConditions.length > 0 ? data.weatherConditions : null,
    intervalGroupName: data.intervalGroupName.trim() || null,
    courseId: resolvedCourseId,
    equipmentId: data.equipmentId.trim() || null,
    notes: data.notes.trim() || null,
    externalUrl: data.externalUrl.trim() || null,
    sourceChannel: "web",
    updatedAt: new Date(),
  };

  let workoutId: string;
  if (data.id) {
    workoutId = data.id;
    await db.update(workouts).set(workoutValues).where(eq(workouts.id, workoutId));
    await db.delete(workoutIntervals).where(eq(workoutIntervals.workoutId, workoutId));
    await db.delete(workoutExercises).where(eq(workoutExercises.workoutId, workoutId));
    await db.delete(workoutPeople).where(eq(workoutPeople.workoutId, workoutId));
    await db.delete(raceResults).where(eq(raceResults.workoutId, workoutId));
    await db.delete(bodyWeights).where(eq(bodyWeights.workoutId, workoutId));
  } else {
    const [inserted] = await db
      .insert(workouts)
      .values(workoutValues)
      .returning({ id: workouts.id });
    workoutId = inserted.id;
  }

  // Tagged people (upsert canonical records, then link via workout_people)
  if (normalizedCompanions.length > 0) {
    await db
      .insert(people)
      .values(normalizedCompanions)
      .onConflictDoNothing({ target: people.normalizedName });

    const resolvedPeople = await db
      .select({ id: people.id })
      .from(people)
      .where(
        inArray(
          people.normalizedName,
          normalizedCompanions.map((p) => p.normalizedName)
        )
      );

    if (resolvedPeople.length > 0) {
      await db
        .insert(workoutPeople)
        .values(resolvedPeople.map((p) => ({ workoutId, personId: p.id })))
        .onConflictDoNothing();
    }
  }

  // Intervals
  const validIntervals = data.intervals.filter(
    (iv) => iv.distance.trim() || iv.duration.trim() || iv.notes.trim()
  );
  if (validIntervals.length > 0) {
    await db.insert(workoutIntervals).values(
      validIntervals.map((iv, idx) => {
        const dNum = parseOptionalFloat(iv.distance);
        const ivUnit = normalizeUnit(iv.unit);
        return {
          workoutId,
          seqOrder: idx + 1,
          intervalType: iv.intervalType || "Interval",
          distanceM: dNum != null ? toMeters(dNum, ivUnit) : null,
          displayDistance: dNum != null ? String(dNum) : null,
          displayUnit: dNum != null ? ivUnit : null,
          durationSec: parseDurationToSeconds(iv.duration),
          avgHr: parseOptionalInt(iv.avgHr),
          maxHr: parseOptionalInt(iv.maxHr),
          notes: iv.notes.trim() || null,
        };
      })
    );
  }

  // Strength Exercises
  const validExercises = data.exercises.filter((ex) => ex.name.trim());
  if (validExercises.length > 0) {
    await db.insert(workoutExercises).values(
      validExercises.map((ex, idx) => ({
        workoutId,
        seqOrder: idx + 1,
        name: ex.name.trim(),
        sets: parseOptionalInt(ex.sets),
        reps: parseOptionalInt(ex.reps),
        weightLbs:
          parseOptionalFloat(ex.weightLbs) != null
            ? String(parseOptionalFloat(ex.weightLbs))
            : null,
        notes: ex.notes.trim() || null,
      }))
    );
  }

  // Race placement
  const fieldPlacement = parseOptionalInt(data.fieldPlacement);
  const genderPlacement = parseOptionalInt(data.genderPlacement);
  const groupPlacement = parseOptionalInt(data.groupPlacement);
  if (fieldPlacement || genderPlacement || groupPlacement) {
    await db.insert(raceResults).values({
      workoutId,
      fieldPlacement,
      fieldSize: parseOptionalInt(data.fieldSize),
      genderPlacement,
      genderSize: parseOptionalInt(data.genderSize),
      groupPlacement,
      groupSize: parseOptionalInt(data.groupSize),
    });
  }

  // Body weight
  const bw = parseOptionalFloat(data.bodyWeightLbs);
  if (bw != null && bw > 0) {
    await db.insert(bodyWeights).values({
      measuredDate: data.workoutDate,
      weightLbs: String(bw),
      workoutId,
    });
  }

  revalidatePath("/");
  revalidatePath("/calendar");
  revalidatePath("/log");
  revalidatePath("/equipment");
  revalidatePath("/courses");
  revalidatePath("/people");
  revalidatePath(`/workouts/${workoutId}`);

  return { id: workoutId };
}

export async function deleteWorkoutAction(id: string) {
  await requireOwner();
  await ensureLocalSchema();
  const validId = z.string().uuid().parse(id);

  await db.delete(workouts).where(eq(workouts.id, validId));
  revalidatePath("/");
  revalidatePath("/calendar");
  revalidatePath("/log");
  revalidatePath("/equipment");
  revalidatePath("/courses");
  revalidatePath("/people");
  redirect("/log");
}

const equipmentPayloadSchema = z.object({
  id: z.string().uuid().optional(),
  activityType: z.string().min(1),
  name: z.string().min(1),
  make: z.string().optional().default(""),
  model: z.string().optional().default(""),
  serial: z.string().optional().default(""),
  purchaseDate: z.string().optional().default(""),
  priceUsd: z.string().optional().default(""),
  size: z.string().optional().default(""),
  initialMiles: z.string().optional().default("0"),
  retired: z.boolean().optional().default(false),
  notes: z.string().optional().default(""),
});

export type EquipmentPayload = z.infer<typeof equipmentPayloadSchema>;

export async function saveEquipmentAction(raw: EquipmentPayload) {
  await requireOwner();
  await ensureLocalSchema();
  const data = equipmentPayloadSchema.parse(raw);

  const initialMilesNum = parseOptionalFloat(data.initialMiles) ?? 0;
  const priceNum = parseOptionalFloat(data.priceUsd);

  const values = {
    activityType: data.activityType,
    name: data.name.trim(),
    make: data.make.trim() || null,
    model: data.model.trim() || null,
    serial: data.serial.trim() || null,
    purchaseDate: data.purchaseDate.trim() || null,
    priceUsd: priceNum != null ? priceNum.toFixed(2) : null,
    size: data.size.trim() || null,
    initialDistanceM: initialMilesNum * MILE_METERS,
    retired: data.retired,
    notes: data.notes.trim() || null,
  };

  if (data.id) {
    await db.update(equipment).set(values).where(eq(equipment.id, data.id));
  } else {
    await db.insert(equipment).values(values);
  }

  revalidatePath("/equipment");
  revalidatePath("/");
}

export async function toggleEquipmentRetiredAction(id: string, retired: boolean) {
  await requireOwner();
  await ensureLocalSchema();
  const validId = z.string().uuid().parse(id);
  await db.update(equipment).set({ retired }).where(eq(equipment.id, validId));
  revalidatePath("/equipment");
  revalidatePath("/");
}

export async function syncStravaNowAction(afterDate?: string) {
  await requireOwner();
  await ensureLocalSchema();
  const cleanDate =
    afterDate && /^\d{4}-\d{2}-\d{2}$/.test(afterDate) ? afterDate : undefined;
  const result = await syncRecentStravaActivities({ afterDate: cleanDate });
  revalidatePath("/");
  revalidatePath("/calendar");
  revalidatePath("/log");
  revalidatePath("/equipment");
  revalidatePath("/settings");
  return result;
}

export async function updateStravaSyncDateAction(syncAfterDate: string) {
  await requireOwner();
  await ensureLocalSchema();
  const validDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(syncAfterDate);
  const conn = await getStravaConnection();
  if (!conn) throw new Error("Strava is not connected");
  await db
    .update(stravaConnections)
    .set({ syncAfterDate: validDate, updatedAt: new Date() })
    .where(eq(stravaConnections.athleteId, conn.athleteId));
  revalidatePath("/settings");
}

export async function registerStravaWebhookAction(callbackUrl: string) {
  await requireOwner();
  await ensureLocalSchema();
  const parsed = z.string().url().parse(callbackUrl);
  if (!parsed.startsWith("https://")) {
    throw new Error("Strava webhooks require a public HTTPS URL (deploy to Vercel first).");
  }
  const result = await registerStravaWebhook(parsed);
  revalidatePath("/settings");
  return result;
}

export async function disconnectStravaAction() {
  await requireOwner();
  await ensureLocalSchema();
  await db.delete(stravaConnections);
  revalidatePath("/settings");
}

export async function updateEquipmentStravaGearIdAction(
  equipmentId: string,
  stravaGearId: string
) {
  await requireOwner();
  await ensureLocalSchema();
  const validId = z.string().uuid().parse(equipmentId);
  const trimmed = stravaGearId.trim() || null;
  await db
    .update(equipment)
    .set({ stravaGearId: trimmed })
    .where(eq(equipment.id, validId));
  revalidatePath("/settings");
  revalidatePath("/equipment");
}

const personPayloadSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1, "Name is required"),
  notes: z.string().optional().default(""),
});

export type PersonPayload = z.infer<typeof personPayloadSchema>;

export async function savePersonAction(raw: PersonPayload) {
  await requireOwner();
  await ensureLocalSchema();

  const data = personPayloadSchema.parse(raw);
  const cleanedName = data.name.replace(/\s+/g, " ").trim();
  if (!cleanedName) {
    throw new Error("Name is required.");
  }
  const normalizedName = cleanedName.toLowerCase();
  const notes = data.notes.trim() || null;

  const conflictCondition = data.id
    ? and(eq(people.normalizedName, normalizedName), ne(people.id, data.id))
    : eq(people.normalizedName, normalizedName);

  const existing = await db
    .select({ id: people.id, name: people.name })
    .from(people)
    .where(conflictCondition)
    .limit(1);

  if (existing.length > 0) {
    throw new Error(
      `A person named "${existing[0].name}" already exists. Use Merge if you want to combine them.`
    );
  }

  if (data.id) {
    await db
      .update(people)
      .set({ name: cleanedName, normalizedName, notes })
      .where(eq(people.id, data.id));
  } else {
    await db.insert(people).values({
      name: cleanedName,
      normalizedName,
      notes,
    });
  }

  revalidatePath("/people");
  revalidatePath("/log");
  revalidatePath("/workouts/new");
}

export async function mergePeopleAction(raw: { sourceId: string; targetId: string }) {
  await requireOwner();
  await ensureLocalSchema();

  const { sourceId, targetId } = z
    .object({
      sourceId: z.string().uuid(),
      targetId: z.string().uuid(),
    })
    .parse(raw);

  if (sourceId === targetId) {
    throw new Error("Choose two different people to merge.");
  }

  const [source] = await db.select().from(people).where(eq(people.id, sourceId)).limit(1);
  const [target] = await db.select().from(people).where(eq(people.id, targetId)).limit(1);
  if (!source || !target) {
    throw new Error("One of the selected people could not be found.");
  }

  // Re-link all workouts from source to target without creating duplicates
  await db.execute(sql`
    INSERT INTO workout_people (workout_id, person_id)
    SELECT workout_id, ${targetId}::uuid
    FROM workout_people
    WHERE person_id = ${sourceId}::uuid
    ON CONFLICT (workout_id, person_id) DO NOTHING
  `);

  // Preserve notes from source if present and not already on target
  if (source.notes?.trim()) {
    const targetNotes = target.notes?.trim() ?? "";
    const sourceNotes = source.notes.trim();
    if (!targetNotes.includes(sourceNotes)) {
      const combinedNotes = targetNotes ? `${targetNotes}\n\n${sourceNotes}` : sourceNotes;
      await db.update(people).set({ notes: combinedNotes }).where(eq(people.id, targetId));
    }
  }

  // Delete source person (cascades remaining source links)
  await db.delete(people).where(eq(people.id, sourceId));

  revalidatePath("/people");
  revalidatePath("/log");
  revalidatePath("/workouts/new");
}

export async function deletePersonAction(id: string) {
  await requireOwner();
  await ensureLocalSchema();

  const validId = z.string().uuid().parse(id);
  await db.delete(people).where(eq(people.id, validId));

  revalidatePath("/people");
  revalidatePath("/log");
  revalidatePath("/workouts/new");
}

const coursePayloadSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1, "Course name is required"),
  surface: z.string().optional().default(""),
});

export type CoursePayload = z.infer<typeof coursePayloadSchema>;

export async function saveCourseAction(raw: CoursePayload) {
  await requireOwner();
  await ensureLocalSchema();

  const data = coursePayloadSchema.parse(raw);
  const cleanedName = data.name.replace(/\s+/g, " ").trim();
  if (!cleanedName) {
    throw new Error("Course name is required.");
  }
  const surface = data.surface.trim() || null;

  const duplicateCheck = data.id
    ? sql`lower(btrim(${courses.name})) = lower(${cleanedName}) AND ${courses.id} <> ${data.id}::uuid`
    : sql`lower(btrim(${courses.name})) = lower(${cleanedName})`;

  const existing = await db
    .select({ id: courses.id, name: courses.name })
    .from(courses)
    .where(duplicateCheck)
    .limit(1);

  if (existing.length > 0) {
    throw new Error(
      `A course named "${existing[0].name}" already exists. Use Merge if you want to combine them.`
    );
  }

  if (data.id) {
    await db
      .update(courses)
      .set({ name: cleanedName, surface })
      .where(eq(courses.id, data.id));
  } else {
    await db.insert(courses).values({
      name: cleanedName,
      surface,
    });
  }

  revalidatePath("/courses");
  revalidatePath("/log");
  revalidatePath("/calendar");
  revalidatePath("/");
  revalidatePath("/workouts/new");
}

export async function mergeCoursesAction(raw: { sourceId: string; targetId: string }) {
  await requireOwner();
  await ensureLocalSchema();

  const { sourceId, targetId } = z
    .object({
      sourceId: z.string().uuid(),
      targetId: z.string().uuid(),
    })
    .parse(raw);

  if (sourceId === targetId) {
    throw new Error("Choose two different courses to merge.");
  }

  const [source] = await db.select().from(courses).where(eq(courses.id, sourceId)).limit(1);
  const [target] = await db.select().from(courses).where(eq(courses.id, targetId)).limit(1);
  if (!source || !target) {
    throw new Error("One of the selected courses could not be found.");
  }

  // Reassign all workouts from source to target
  await db
    .update(workouts)
    .set({ courseId: targetId, updatedAt: new Date() })
    .where(eq(workouts.courseId, sourceId));

  // Preserve metadata on target if target is missing it
  const patch: Partial<typeof courses.$inferInsert> = {};
  if (!target.routeGeojson && source.routeGeojson) patch.routeGeojson = source.routeGeojson;
  if (!target.surface && source.surface) patch.surface = source.surface;
  if (target.defaultDistanceM == null && source.defaultDistanceM != null) {
    patch.defaultDistanceM = source.defaultDistanceM;
  }
  if (Object.keys(patch).length > 0) {
    await db.update(courses).set(patch).where(eq(courses.id, targetId));
  }

  // Delete now-empty source course
  await db.delete(courses).where(eq(courses.id, sourceId));

  revalidatePath("/courses");
  revalidatePath("/log");
  revalidatePath("/calendar");
  revalidatePath("/");
  revalidatePath("/workouts/new");
}

export async function deleteCourseAction(id: string) {
  await requireOwner();
  await ensureLocalSchema();

  const validId = z.string().uuid().parse(id);
  await db.delete(courses).where(eq(courses.id, validId));

  revalidatePath("/courses");
  revalidatePath("/log");
  revalidatePath("/calendar");
  revalidatePath("/");
  revalidatePath("/workouts/new");
}
