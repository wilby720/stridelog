import fs from "node:fs";
import path from "node:path";
import { XMLParser } from "fast-xml-parser";
import { eq } from "drizzle-orm";
import { getDb, ensureLocalSchema, closeLocalDb } from "../src/db";
import {
  courses,
  equipment,
  workouts,
  workoutIntervals,
  workoutExercises,
  raceResults,
  bodyWeights,
  type CourseRouteGeoJson,
} from "../src/db/schema";
import { normalizeUnit, toMeters } from "../src/lib/units";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function asArray<T>(val: unknown): T[] {
  if (val == null) return [];
  return (Array.isArray(val) ? val : [val]) as T[];
}

function textOf(node: unknown): string | null {
  if (node == null) return null;
  if (typeof node === "string") {
    const t = node.trim();
    return t.length > 0 ? t : null;
  }
  if (typeof node === "number") return String(node);
  if (typeof node === "object" && "#text" in (node as Record<string, unknown>)) {
    const raw = (node as Record<string, unknown>)["#text"];
    if (raw == null) return null;
    const t = String(raw).trim();
    return t.length > 0 ? t : null;
  }
  return null;
}

function numOf(node: unknown): number | null {
  const s = textOf(node);
  if (s == null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function intOf(node: unknown): number | null {
  const n = numOf(node);
  return n == null ? null : Math.round(n);
}

function attrOf(node: unknown, attr: string): string | null {
  if (node == null || typeof node !== "object") return null;
  const val = (node as Record<string, unknown>)[`@_${attr}`];
  if (val == null) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

async function chunkInsert<T>(items: T[], size: number, fn: (batch: T[]) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    await fn(items.slice(i, i + size));
  }
}

async function main() {
  loadEnvLocal();
  await ensureLocalSchema();
  const db = getDb();

  const xmlArg = process.argv[2] || "runningAheadFullBackup.xml";
  const xmlPath = path.resolve(process.cwd(), xmlArg);
  if (!fs.existsSync(xmlPath)) {
    console.error(`XML file not found: ${xmlPath}`);
    process.exit(1);
  }

  console.log(`Reading ${xmlPath}...`);
  const xmlText = fs.readFileSync(xmlPath, "utf8");
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    isArray: (tagName) =>
      [
        "Course",
        "Equipment",
        "Event",
        "Interval",
        "Exercise",
        "LatLng",
        "Elevation",
        "Surface",
      ].includes(tagName),
  });

  const parsed = parser.parse(xmlText);
  const root = parsed.RunningAHEADLog;
  if (!root) {
    throw new Error("Invalid RunningAHEADLog XML: missing root element");
  }

  // 1. Courses
  const xmlCourses = asArray<Record<string, unknown>>(root.CourseCollection?.Course);
  console.log(`Importing ${xmlCourses.length} courses...`);
  const courseRows = xmlCourses.map((c) => {
    const legacyId = attrOf(c, "id")!;
    const name = textOf(c.Name) ?? "Unnamed Course";
    const surfaces = asArray<unknown>((c.SurfaceList as Record<string, unknown> | undefined)?.Surface)
      .map(textOf)
      .filter((s): s is string => Boolean(s));
    const surface = surfaces.length > 0 ? surfaces.join(", ") : null;

    let defaultDistanceM: number | null = null;
    if (c.DefaultDistance) {
      const distVal = numOf(c.DefaultDistance);
      if (distVal != null) {
        const unit = normalizeUnit(attrOf(c.DefaultDistance, "unit"));
        defaultDistanceM = toMeters(distVal, unit);
      }
    }

    let routeGeojson: CourseRouteGeoJson | null = null;
    const routeObj = c.Route as Record<string, unknown> | undefined;
    if (routeObj) {
      const wpNodes = asArray<Record<string, unknown>>(
        (routeObj.WayPoints as Record<string, unknown> | undefined)?.LatLng
      );
      const elNodes = asArray<Record<string, unknown>>(
        (routeObj.Elevations as Record<string, unknown> | undefined)?.Elevation
      );
      const waypoints = wpNodes
        .map((w) => ({
          lat: Number(attrOf(w, "lat")),
          lng: Number(attrOf(w, "lng")),
        }))
        .filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lng));
      const elevations = elNodes
        .map((e) => ({
          offset: Number(attrOf(e, "offset")),
          alt: Number(attrOf(e, "alt")),
        }))
        .filter((e) => Number.isFinite(e.offset) && Number.isFinite(e.alt));
      if (waypoints.length > 0 || elevations.length > 0) {
        routeGeojson = { waypoints, elevations };
      }
    }

    return {
      legacyId,
      name,
      surface,
      defaultDistanceM,
      routeGeojson,
    };
  });

  await chunkInsert(courseRows, 200, async (batch) => {
    await db.insert(courses).values(batch).onConflictDoNothing({ target: courses.legacyId });
  });

  const existingCourses = await db.select({ id: courses.id, legacyId: courses.legacyId }).from(courses);
  const courseIdMap = new Map<string, string>();
  for (const row of existingCourses) {
    if (row.legacyId) courseIdMap.set(row.legacyId, row.id);
  }

  // 2. Equipment
  const xmlEquip = asArray<Record<string, unknown>>(root.EquipmentCollection?.Equipment);
  console.log(`Importing ${xmlEquip.length} equipment items...`);
  const equipRows = xmlEquip.map((eqItem) => {
    const legacyId = attrOf(eqItem, "id")!;
    const activityType = textOf(eqItem.Activity) ?? "Run";
    const nameNode = eqItem.Name;
    const name = textOf(nameNode) ?? "Unnamed Equipment";
    const make = attrOf(nameNode, "make");
    const model = attrOf(nameNode, "model");
    const serial = attrOf(nameNode, "serial");
    const retired = attrOf(nameNode, "retired") === "true";
    const notes = textOf(eqItem.Notes);

    const purchaseInfo = eqItem.PurchaseInfo as Record<string, unknown> | undefined;
    const purchaseDate = attrOf(purchaseInfo, "date");
    const priceUsd = textOf(purchaseInfo?.Price);
    const size = textOf(eqItem.Size);

    let initialDistanceM = 0;
    const initDistStr = attrOf(eqItem.Distance, "initialDistance");
    if (initDistStr != null) {
      const initNum = Number(initDistStr);
      if (Number.isFinite(initNum)) {
        const unit = normalizeUnit(attrOf(eqItem.Distance, "unit"));
        initialDistanceM = toMeters(initNum, unit);
      }
    }

    return {
      legacyId,
      activityType,
      name,
      make,
      model,
      serial,
      purchaseDate,
      priceUsd,
      size,
      initialDistanceM,
      retired,
      notes,
    };
  });

  await chunkInsert(equipRows, 100, async (batch) => {
    await db.insert(equipment).values(batch).onConflictDoNothing({ target: equipment.legacyId });
  });

  const existingEquip = await db.select({ id: equipment.id, legacyId: equipment.legacyId }).from(equipment);
  const equipIdMap = new Map<string, string>();
  for (const row of existingEquip) {
    if (row.legacyId) equipIdMap.set(row.legacyId, row.id);
  }

  // 3. Events (Workouts + child tables)
  const xmlEvents = asArray<Record<string, unknown>>(root.EventCollection?.Event);
  console.log(`Importing ${xmlEvents.length} workouts...`);

  const existingWorkouts = await db
    .select({ id: workouts.id, legacyId: workouts.legacyId })
    .from(workouts);
  const existingWorkoutLegacyIds = new Set(
    existingWorkouts.map((w) => w.legacyId).filter((v): v is string => Boolean(v))
  );

  const newXmlEvents = xmlEvents.filter((ev) => {
    const legId = attrOf(ev, "id");
    return legId != null && !existingWorkoutLegacyIds.has(legId);
  });

  console.log(
    `  (${existingWorkoutLegacyIds.size} already imported, ${newXmlEvents.length} new to insert)`
  );

  const workoutRows = newXmlEvents.map((ev) => {
    const legacyId = attrOf(ev, "id")!;
    const rawTime = attrOf(ev, "time") ?? "2008-01-01";
    const workoutDate = rawTime.slice(0, 10);
    const startedAt = rawTime.length > 10 ? new Date(rawTime) : null;
    const activityType = attrOf(ev, "typeName") ?? "Other";
    const subtype = attrOf(ev, "subtypeName");
    const sourceChannel = attrOf(ev, "channel");
    const excludeFromPr = attrOf(ev, "excludeFromPR") === "true";

    let distanceM: number | null = null;
    let displayDistance: string | null = null;
    let displayUnit: string | null = null;
    if (ev.Distance != null) {
      const distVal = numOf(ev.Distance);
      if (distVal != null) {
        const unit = normalizeUnit(attrOf(ev.Distance, "unit"));
        distanceM = toMeters(distVal, unit);
        displayDistance = String(distVal);
        displayUnit = unit;
      }
    }

    let durationSec: number | null = null;
    if (ev.Duration != null) {
      const secAttr = attrOf(ev.Duration, "seconds");
      if (secAttr != null && Number.isFinite(Number(secAttr))) {
        durationSec = Number(secAttr);
      }
    }

    const hr = ev.HeartRate as Record<string, unknown> | undefined;
    const avgHr = intOf(hr?.AvgHR);
    const maxHr = intOf(hr?.MaxHR);
    const restHr = intOf(hr?.RestHR);

    const effort = intOf(ev.Effort);
    const quality = intOf(ev.Quality);

    const env = ev.EnvironmentalConditions as Record<string, unknown> | undefined;
    const tempF = textOf(env?.Temperature);
    let weatherConditions: string[] | null = null;
    const condObj = env?.Conditions as Record<string, unknown> | undefined;
    if (condObj && typeof condObj === "object") {
      const keys = Object.keys(condObj).filter((k) => !k.startsWith("@_") && k !== "#text");
      if (keys.length > 0) weatherConditions = keys;
    }

    const icObj = ev.IntervalCollection as Record<string, unknown> | undefined;
    const intervalGroupName = attrOf(icObj, "name");

    const routeLegacyId = attrOf(ev.Route, "id");
    const courseId = routeLegacyId ? (courseIdMap.get(routeLegacyId) ?? null) : null;

    const equipNode = asArray<unknown>(ev.Equipment)[0];
    const equipLegacyId = attrOf(equipNode, "id");
    const equipmentId = equipLegacyId ? (equipIdMap.get(equipLegacyId) ?? null) : null;

    const notes = textOf(ev.Notes);
    const externalUrl = textOf(ev.Url);

    return {
      legacyId,
      workoutDate,
      startedAt: startedAt && !Number.isNaN(startedAt.getTime()) ? startedAt : null,
      activityType,
      subtype,
      distanceM,
      displayDistance,
      displayUnit,
      durationSec,
      avgHr,
      maxHr,
      restHr,
      effort,
      quality,
      excludeFromPr,
      tempF,
      weatherConditions,
      intervalGroupName,
      courseId,
      equipmentId,
      notes,
      externalUrl,
      sourceChannel,
    };
  });

  await chunkInsert(workoutRows, 150, async (batch) => {
    await db.insert(workouts).values(batch).onConflictDoNothing({ target: workouts.legacyId });
  });

  // Re-fetch workout UUID map for newly inserted events
  const allWorkouts = await db.select({ id: workouts.id, legacyId: workouts.legacyId }).from(workouts);
  const workoutIdMap = new Map<string, string>();
  for (const w of allWorkouts) {
    if (w.legacyId) workoutIdMap.set(w.legacyId, w.id);
  }

  // Child rows for newly inserted events only
  const intervalRows: Array<typeof workoutIntervals.$inferInsert> = [];
  const exerciseRows: Array<typeof workoutExercises.$inferInsert> = [];
  const raceRows: Array<typeof raceResults.$inferInsert> = [];
  const weightRows: Array<typeof bodyWeights.$inferInsert> = [];

  for (const ev of newXmlEvents) {
    const legacyId = attrOf(ev, "id");
    if (!legacyId) continue;
    const workoutId = workoutIdMap.get(legacyId);
    if (!workoutId) continue;
    const workoutDate = (attrOf(ev, "time") ?? "2008-01-01").slice(0, 10);

    // Intervals
    const icObj = ev.IntervalCollection as Record<string, unknown> | undefined;
    const ivs = asArray<Record<string, unknown>>(icObj?.Interval);
    ivs.forEach((iv, idx) => {
      const intervalType = attrOf(iv, "typeName") ?? "Interval";
      let distanceM: number | null = null;
      let displayDistance: string | null = null;
      let displayUnit: string | null = null;
      if (iv.Distance != null) {
        const dVal = numOf(iv.Distance);
        if (dVal != null) {
          const unit = normalizeUnit(attrOf(iv.Distance, "unit"));
          distanceM = toMeters(dVal, unit);
          displayDistance = String(dVal);
          displayUnit = unit;
        }
      }
      let durationSec: number | null = null;
      if (iv.Duration != null) {
        const secAttr = attrOf(iv.Duration, "seconds");
        if (secAttr != null && Number.isFinite(Number(secAttr))) {
          durationSec = Number(secAttr);
        }
      }
      const hr = iv.HeartRate as Record<string, unknown> | undefined;
      intervalRows.push({
        workoutId,
        seqOrder: idx + 1,
        intervalType,
        distanceM,
        displayDistance,
        displayUnit,
        durationSec,
        avgHr: intOf(hr?.AvgHR),
        maxHr: intOf(hr?.MaxHR),
        notes: textOf(iv.Notes),
      });
    });

    // Strength exercises
    const exObj = ev.ExerciseCollection as Record<string, unknown> | undefined;
    const exs = asArray<Record<string, unknown>>(exObj?.Exercise);
    exs.forEach((ex, idx) => {
      const name = textOf(ex.Name) ?? "Exercise";
      const setsStr = attrOf(ex, "numSets");
      const repsStr = attrOf(ex, "numReps");
      exerciseRows.push({
        workoutId,
        seqOrder: idx + 1,
        name,
        sets: setsStr != null && Number.isFinite(Number(setsStr)) ? Number(setsStr) : null,
        reps: repsStr != null && Number.isFinite(Number(repsStr)) ? Number(repsStr) : null,
        weightLbs: textOf(ex.Weight),
        notes: textOf(ex.Notes),
      });
    });

    // Race placement
    const pl = ev.PlacementInfo as Record<string, unknown> | undefined;
    if (pl) {
      raceRows.push({
        workoutId,
        fieldPlacement: intOf(pl.FieldPlacement),
        fieldSize: intOf(pl.FieldSize),
        genderPlacement: intOf(pl.GenderPlacement),
        genderSize: intOf(pl.GenderSize),
        groupPlacement: intOf(pl.GroupPlacement),
        groupSize: intOf(pl.GroupSize),
        groupMinAge: intOf(pl.GroupMinAge),
        groupMaxAge: intOf(pl.GroupMaxAge),
      });
    }

    // Body weight
    const weightVal = textOf(ev.Weight);
    if (weightVal != null && Number.isFinite(Number(weightVal))) {
      weightRows.push({
        measuredDate: workoutDate,
        weightLbs: weightVal,
        workoutId,
      });
    }
  }

  console.log(`Inserting ${intervalRows.length} intervals...`);
  await chunkInsert(intervalRows, 300, async (batch) => {
    await db.insert(workoutIntervals).values(batch);
  });

  console.log(`Inserting ${exerciseRows.length} strength exercises...`);
  await chunkInsert(exerciseRows, 100, async (batch) => {
    await db.insert(workoutExercises).values(batch);
  });

  console.log(`Inserting ${raceRows.length} race placements...`);
  await chunkInsert(raceRows, 50, async (batch) => {
    await db.insert(raceResults).values(batch).onConflictDoNothing({ target: raceResults.workoutId });
  });

  console.log(`Inserting ${weightRows.length} body weight entries...`);
  await chunkInsert(weightRows, 300, async (batch) => {
    await db.insert(bodyWeights).values(batch).onConflictDoNothing({ target: bodyWeights.workoutId });
  });

  // Silence unused import lint if eq isn't used
  void eq;

  console.log("Import complete!");
  await closeLocalDb();
}

main().catch(async (err) => {
  console.error("Import failed:", err);
  await closeLocalDb();
  process.exit(1);
});
