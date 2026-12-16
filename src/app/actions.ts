"use server";

import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, ensureLocalSchema, runAtomicBatch, type AtomicBatchItem } from "@/db";
import {
  bodyWeights,
  courses,
  equipment,
  invitedUsers,
  people,
  raceResults,
  stravaConnections,
  workoutExercises,
  workoutIntervals,
  workoutPeople,
  workouts,
} from "@/db/schema";
import { isAllowedOwnerEmail } from "@/lib/auth-mode";
import { isValidIsoDate, isValidUuid } from "@/lib/dates";
import { requireOwnerAction } from "@/lib/require-owner";
import { revalidateTrainingViews } from "@/lib/revalidate";
import { sanitizeHttpUrl } from "@/lib/security";
import {
  disconnectAndDeauthorizeStrava,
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

const optionalUuidString = z
  .string()
  .optional()
  .default("")
  .refine((v) => v.trim() === "" || isValidUuid(v.trim()), {
    message: "Invalid identifier.",
  });

const validIsoDateSchema = z
  .string()
  .refine((v) => isValidIsoDate(v), { message: "Please enter a valid calendar date (YYYY-MM-DD)." });

const optionalIsoDateSchema = z
  .string()
  .optional()
  .default("")
  .refine((v) => v.trim() === "" || isValidIsoDate(v.trim()), {
    message: "Please enter a valid calendar date (YYYY-MM-DD).",
  });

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
  workoutDate: validIsoDateSchema,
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
  courseId: optionalUuidString,
  newCourseName: z.string().optional().default(""),
  equipmentId: optionalUuidString,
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
  groupMinAge: z.string().optional().default(""),
  groupMaxAge: z.string().optional().default(""),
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

function assertRange(
  val: number | null,
  min: number,
  max: number,
  label: string
): number | null {
  if (val == null) return null;
  if (val < min || val > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
  return val;
}

export async function saveWorkoutAction(raw: WorkoutPayload): Promise<{ id: string }> {
  await requireOwnerAction();
  await ensureLocalSchema();

  const data = workoutPayloadSchema.parse(raw);

  const rawUrl = data.externalUrl.trim();
  const safeExternalUrl = rawUrl ? sanitizeHttpUrl(rawUrl) : null;
  if (rawUrl && !safeExternalUrl) {
    throw new Error("External link must be a valid http:// or https:// URL.");
  }

  // If editing, verify the workout exists and preserve its original sourceChannel
  let preservedSourceChannel = "web";
  if (data.id) {
    const [existingWorkout] = await db
      .select({ id: workouts.id, sourceChannel: workouts.sourceChannel })
      .from(workouts)
      .where(eq(workouts.id, data.id))
      .limit(1);
    if (!existingWorkout) {
      throw new Error("Workout not found.");
    }
    preservedSourceChannel = existingWorkout.sourceChannel ?? "web";
  }

  // Resolve existing course or prepare a new course (case-insensitive dedupe)
  let resolvedCourseId: string | null = data.courseId.trim() || null;
  let newCourseToInsert: { id: string; name: string } | null = null;
  if (!resolvedCourseId && data.newCourseName.trim()) {
    const cleanedCourseName = data.newCourseName.replace(/\s+/g, " ").trim();
    const [existingCourse] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(sql`lower(btrim(${courses.name})) = lower(${cleanedCourseName})`)
      .limit(1);
    if (existingCourse) {
      resolvedCourseId = existingCourse.id;
    } else {
      resolvedCourseId = crypto.randomUUID();
      newCourseToInsert = { id: resolvedCourseId, name: cleanedCourseName };
    }
  }

  const distNum = assertRange(parseOptionalFloat(data.distance), 0, 100000, "Distance");
  const unit = normalizeUnit(data.unit);
  const distanceM = distNum != null ? toMeters(distNum, unit) : null;
  const displayDistance = distNum != null ? String(distNum) : null;
  const displayUnit = distNum != null ? unit : null;
  const durationSec = parseDurationToSeconds(data.duration);

  const avgHr = assertRange(parseOptionalInt(data.avgHr), 20, 260, "Avg HR");
  const maxHr = assertRange(parseOptionalInt(data.maxHr), 20, 260, "Max HR");
  const restHr = assertRange(parseOptionalInt(data.restHr), 20, 200, "Rest HR");
  const effort = assertRange(parseOptionalInt(data.effort), 1, 10, "Effort");
  const quality = assertRange(parseOptionalInt(data.quality), 1, 10, "Quality");
  const tempVal = assertRange(parseOptionalFloat(data.tempF), -100, 160, "Temperature");
  const bw = assertRange(parseOptionalFloat(data.bodyWeightLbs), 0, 1000, "Body weight");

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

  // Upsert canonical people records before the atomic workout transaction
  let resolvedPersonIds: string[] = [];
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
    resolvedPersonIds = resolvedPeople.map((p) => p.id);
  }

  const workoutId = data.id ?? crypto.randomUUID();

  const workoutValues = {
    workoutDate: data.workoutDate,
    activityType: data.activityType,
    subtype: data.subtype?.trim() || null,
    distanceM,
    displayDistance,
    displayUnit,
    durationSec,
    avgHr,
    maxHr,
    restHr,
    effort,
    quality,
    excludeFromPr: data.excludeFromPr,
    tempF: tempVal != null ? String(tempVal) : null,
    weatherConditions: data.weatherConditions.length > 0 ? data.weatherConditions : null,
    intervalGroupName: data.intervalGroupName.trim() || null,
    courseId: resolvedCourseId,
    equipmentId: data.equipmentId.trim() || null,
    notes: data.notes.trim() || null,
    externalUrl: safeExternalUrl,
    sourceChannel: preservedSourceChannel,
    updatedAt: new Date(),
  };

  const validIntervals = data.intervals
    .filter((iv) => iv.distance.trim() || iv.duration.trim() || iv.notes.trim())
    .map((iv, idx) => {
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
    });

  const validExercises = data.exercises
    .filter((ex) => ex.name.trim())
    .map((ex, idx) => {
      const exWeight = assertRange(
        parseOptionalFloat(ex.weightLbs),
        0,
        5000,
        `Exercise weight (${ex.name.trim()})`
      );
      return {
        workoutId,
        seqOrder: idx + 1,
        name: ex.name.trim(),
        sets: parseOptionalInt(ex.sets),
        reps: parseOptionalInt(ex.reps),
        weightLbs: exWeight != null ? String(exWeight) : null,
        notes: ex.notes.trim() || null,
      };
    });

  const fieldPlacement = parseOptionalInt(data.fieldPlacement);
  const genderPlacement = parseOptionalInt(data.genderPlacement);
  const groupPlacement = parseOptionalInt(data.groupPlacement);
  const groupMinAge = parseOptionalInt(data.groupMinAge);
  const groupMaxAge = parseOptionalInt(data.groupMaxAge);
  const hasRaceData = Boolean(
    fieldPlacement || genderPlacement || groupPlacement || groupMinAge || groupMaxAge
  );

  await runAtomicBatch((tx) => {
    const ops: AtomicBatchItem[] = [];

    if (newCourseToInsert) {
      ops.push(tx.insert(courses).values(newCourseToInsert));
    }

    if (data.id) {
      ops.push(tx.update(workouts).set(workoutValues).where(eq(workouts.id, workoutId)));
      ops.push(tx.delete(workoutIntervals).where(eq(workoutIntervals.workoutId, workoutId)));
      ops.push(tx.delete(workoutExercises).where(eq(workoutExercises.workoutId, workoutId)));
      ops.push(tx.delete(workoutPeople).where(eq(workoutPeople.workoutId, workoutId)));
      ops.push(tx.delete(raceResults).where(eq(raceResults.workoutId, workoutId)));
      ops.push(tx.delete(bodyWeights).where(eq(bodyWeights.workoutId, workoutId)));
    } else {
      ops.push(tx.insert(workouts).values({ id: workoutId, ...workoutValues }));
    }

    if (resolvedPersonIds.length > 0) {
      ops.push(
        tx
          .insert(workoutPeople)
          .values(resolvedPersonIds.map((personId) => ({ workoutId, personId })))
          .onConflictDoNothing()
      );
    }

    if (validIntervals.length > 0) {
      ops.push(tx.insert(workoutIntervals).values(validIntervals));
    }

    if (validExercises.length > 0) {
      ops.push(tx.insert(workoutExercises).values(validExercises));
    }

    if (hasRaceData) {
      ops.push(
        tx.insert(raceResults).values({
          workoutId,
          fieldPlacement,
          fieldSize: parseOptionalInt(data.fieldSize),
          genderPlacement,
          genderSize: parseOptionalInt(data.genderSize),
          groupPlacement,
          groupSize: parseOptionalInt(data.groupSize),
          groupMinAge,
          groupMaxAge,
        })
      );
    }

    if (bw != null && bw > 0) {
      ops.push(
        tx.insert(bodyWeights).values({
          measuredDate: data.workoutDate,
          weightLbs: String(bw),
          workoutId,
        })
      );
    }

    return ops;
  });

  revalidateTrainingViews(workoutId);

  return { id: workoutId };
}

export async function deleteWorkoutAction(id: string) {
  await requireOwnerAction();
  await ensureLocalSchema();
  const validId = z.string().uuid().parse(id);

  await db.delete(workouts).where(eq(workouts.id, validId));
  revalidateTrainingViews(validId);
  redirect("/log");
}

const equipmentPayloadSchema = z.object({
  id: z.string().uuid().optional(),
  activityType: z.string().min(1),
  name: z.string().min(1),
  make: z.string().optional().default(""),
  model: z.string().optional().default(""),
  serial: z.string().optional().default(""),
  purchaseDate: optionalIsoDateSchema,
  priceUsd: z.string().optional().default(""),
  size: z.string().optional().default(""),
  initialMiles: z.string().optional().default("0"),
  retired: z.boolean().optional().default(false),
  notes: z.string().optional().default(""),
});

export type EquipmentPayload = z.infer<typeof equipmentPayloadSchema>;

export async function saveEquipmentAction(raw: EquipmentPayload) {
  await requireOwnerAction();
  await ensureLocalSchema();
  const data = equipmentPayloadSchema.parse(raw);

  const cleanedName = data.name.trim();
  if (!cleanedName) {
    throw new Error("Equipment display name is required.");
  }

  const initialMilesNum = assertRange(
    parseOptionalFloat(data.initialMiles) ?? 0,
    0,
    100000,
    "Initial miles"
  )!;
  const priceNum = assertRange(parseOptionalFloat(data.priceUsd), 0, 100000, "Price");

  const values = {
    activityType: data.activityType,
    name: cleanedName,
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

  revalidateTrainingViews();
}

export async function toggleEquipmentRetiredAction(id: string, retired: boolean) {
  await requireOwnerAction();
  await ensureLocalSchema();
  const validId = z.string().uuid().parse(id);
  await db.update(equipment).set({ retired }).where(eq(equipment.id, validId));
  revalidateTrainingViews();
}

export async function syncStravaNowAction(afterDate?: string) {
  await requireOwnerAction();
  await ensureLocalSchema();
  const cleanDate = afterDate && isValidIsoDate(afterDate) ? afterDate : undefined;
  const result = await syncRecentStravaActivities({ afterDate: cleanDate });
  revalidateTrainingViews();
  return result;
}

export async function updateStravaSyncDateAction(syncAfterDate: string) {
  await requireOwnerAction();
  await ensureLocalSchema();
  const validDate = validIsoDateSchema.parse(syncAfterDate);
  const conn = await getStravaConnection();
  if (!conn) throw new Error("Strava is not connected");
  await db
    .update(stravaConnections)
    .set({ syncAfterDate: validDate, updatedAt: new Date() })
    .where(eq(stravaConnections.athleteId, conn.athleteId));
  revalidateTrainingViews();
}

export async function registerStravaWebhookAction(callbackUrl: string) {
  await requireOwnerAction();
  await ensureLocalSchema();
  const parsedUrl = new URL(z.string().url().parse(callbackUrl));
  if (parsedUrl.protocol !== "https:") {
    throw new Error("Strava webhooks require a public HTTPS URL (deploy to Vercel first).");
  }
  if (parsedUrl.pathname !== "/api/strava/webhook") {
    throw new Error("Invalid Strava webhook callback path.");
  }
  const result = await registerStravaWebhook(parsedUrl.toString());
  revalidateTrainingViews();
  return result;
}

export async function disconnectStravaAction() {
  await requireOwnerAction();
  await ensureLocalSchema();
  await disconnectAndDeauthorizeStrava();
  revalidateTrainingViews();
}

export async function updateEquipmentStravaGearIdAction(
  equipmentId: string,
  stravaGearId: string
) {
  await requireOwnerAction();
  await ensureLocalSchema();
  const validId = z.string().uuid().parse(equipmentId);
  const trimmed = stravaGearId.trim() || null;
  await db
    .update(equipment)
    .set({ stravaGearId: trimmed })
    .where(eq(equipment.id, validId));
  revalidateTrainingViews();
}

const personPayloadSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1, "Name is required"),
  notes: z.string().optional().default(""),
});

export type PersonPayload = z.infer<typeof personPayloadSchema>;

export async function savePersonAction(raw: PersonPayload) {
  await requireOwnerAction();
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

  revalidateTrainingViews();
}

export async function mergePeopleAction(raw: { sourceId: string; targetId: string }) {
  await requireOwnerAction();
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

  const [[source], [target], sourceLinks] = await Promise.all([
    db.select().from(people).where(eq(people.id, sourceId)).limit(1),
    db.select().from(people).where(eq(people.id, targetId)).limit(1),
    db
      .select({ workoutId: workoutPeople.workoutId })
      .from(workoutPeople)
      .where(eq(workoutPeople.personId, sourceId)),
  ]);

  if (!source || !target) {
    throw new Error("One of the selected people could not be found.");
  }

  let combinedNotes: string | null = null;
  if (source.notes?.trim()) {
    const targetNotes = target.notes?.trim() ?? "";
    const sourceNotes = source.notes.trim();
    if (!targetNotes.includes(sourceNotes)) {
      combinedNotes = targetNotes ? `${targetNotes}\n\n${sourceNotes}` : sourceNotes;
    }
  }

  await runAtomicBatch((tx) => {
    const ops: AtomicBatchItem[] = [];

    if (sourceLinks.length > 0) {
      ops.push(
        tx
          .insert(workoutPeople)
          .values(sourceLinks.map((l) => ({ workoutId: l.workoutId, personId: targetId })))
          .onConflictDoNothing()
      );
    }

    if (combinedNotes !== null) {
      ops.push(tx.update(people).set({ notes: combinedNotes }).where(eq(people.id, targetId)));
    }

    ops.push(tx.delete(people).where(eq(people.id, sourceId)));
    return ops;
  });

  revalidateTrainingViews();
}

export async function deletePersonAction(id: string) {
  await requireOwnerAction();
  await ensureLocalSchema();

  const validId = z.string().uuid().parse(id);
  await db.delete(people).where(eq(people.id, validId));

  revalidateTrainingViews();
}

const coursePayloadSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1, "Course name is required"),
  surface: z.string().optional().default(""),
});

export type CoursePayload = z.infer<typeof coursePayloadSchema>;

export async function saveCourseAction(raw: CoursePayload) {
  await requireOwnerAction();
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

  revalidateTrainingViews();
}

export async function mergeCoursesAction(raw: { sourceId: string; targetId: string }) {
  await requireOwnerAction();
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

  const [[source], [target]] = await Promise.all([
    db.select().from(courses).where(eq(courses.id, sourceId)).limit(1),
    db.select().from(courses).where(eq(courses.id, targetId)).limit(1),
  ]);
  if (!source || !target) {
    throw new Error("One of the selected courses could not be found.");
  }

  const patch: Partial<typeof courses.$inferInsert> = {};
  if (!target.routeGeojson && source.routeGeojson) patch.routeGeojson = source.routeGeojson;
  if (!target.surface && source.surface) patch.surface = source.surface;
  if (target.defaultDistanceM == null && source.defaultDistanceM != null) {
    patch.defaultDistanceM = source.defaultDistanceM;
  }

  await runAtomicBatch((tx) => {
    const ops: AtomicBatchItem[] = [
      tx
        .update(workouts)
        .set({ courseId: targetId, updatedAt: new Date() })
        .where(eq(workouts.courseId, sourceId)),
    ];
    if (Object.keys(patch).length > 0) {
      ops.push(tx.update(courses).set(patch).where(eq(courses.id, targetId)));
    }
    ops.push(tx.delete(courses).where(eq(courses.id, sourceId)));
    return ops;
  });

  revalidateTrainingViews();
}

export async function deleteCourseAction(id: string) {
  await requireOwnerAction();
  await ensureLocalSchema();

  const validId = z.string().uuid().parse(id);
  await db.delete(courses).where(eq(courses.id, validId));

  revalidateTrainingViews();
}

const inviteViewerSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  name: z.string().trim().max(120).optional().default(""),
});

export async function inviteViewerAction(raw: { email: string; name?: string }) {
  await requireOwnerAction();
  await ensureLocalSchema();

  const data = inviteViewerSchema.parse(raw);
  const email = data.email.toLowerCase();
  const name = data.name.trim() || null;

  if (isAllowedOwnerEmail(email)) {
    throw new Error("That email is already the primary owner account.");
  }

  const [existing] = await db
    .select()
    .from(invitedUsers)
    .where(eq(invitedUsers.email, email))
    .limit(1);

  if (existing) {
    if (existing.status === "active") {
      if (name && name !== existing.name) {
        await db.update(invitedUsers).set({ name }).where(eq(invitedUsers.id, existing.id));
        revalidateTrainingViews();
        return;
      }
      throw new Error(`${email} already has active read-only access.`);
    }
    // Re-activate revoked or refresh pending invite
    await db
      .update(invitedUsers)
      .set({
        status: existing.acceptedAt ? "active" : "invited",
        name: name ?? existing.name,
        revokedAt: null,
        invitedAt: new Date(),
      })
      .where(eq(invitedUsers.id, existing.id));
  } else {
    await db.insert(invitedUsers).values({
      email,
      name,
      role: "viewer",
      status: "invited",
    });
  }

  revalidateTrainingViews();
}

export async function revokeViewerAction(id: string) {
  await requireOwnerAction();
  await ensureLocalSchema();

  const validId = z.string().uuid().parse(id);
  await db
    .update(invitedUsers)
    .set({ status: "revoked", revokedAt: new Date() })
    .where(eq(invitedUsers.id, validId));

  revalidateTrainingViews();
}

export async function deleteInvitedUserAction(id: string) {
  await requireOwnerAction();
  await ensureLocalSchema();

  const validId = z.string().uuid().parse(id);
  await db.delete(invitedUsers).where(eq(invitedUsers.id, validId));

  revalidateTrainingViews();
}
