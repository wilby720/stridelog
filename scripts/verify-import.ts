import fs from "node:fs";
import path from "node:path";
import { XMLParser } from "fast-xml-parser";
import { sql } from "drizzle-orm";
import { getDb, ensureLocalSchema, closeLocalDb } from "../src/db";
import {
  courses,
  equipment,
  workouts,
  workoutIntervals,
  workoutExercises,
  raceResults,
  bodyWeights,
} from "../src/db/schema";
import { MILE_METERS } from "../src/lib/units";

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

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val == null) return [];
  return Array.isArray(val) ? val : [val];
}

async function main() {
  loadEnvLocal();
  await ensureLocalSchema();
  const db = getDb();

  const xmlArg = process.argv[2] || "runningAheadFullBackup.xml";
  const xmlPath = path.resolve(process.cwd(), xmlArg);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseTagValue: false,
    parseAttributeValue: false,
    isArray: (tagName) =>
      ["Course", "Equipment", "Event", "Interval", "Exercise"].includes(tagName),
  });
  const root = parser.parse(fs.readFileSync(xmlPath, "utf8")).RunningAHEADLog;

  const xmlCourses = asArray<Record<string, unknown>>(root.CourseCollection?.Course);
  const xmlEquip = asArray<Record<string, unknown>>(root.EquipmentCollection?.Equipment);
  const xmlEvents = asArray<Record<string, unknown>>(root.EventCollection?.Event);

  let xmlIntervalsCount = 0;
  let xmlExercisesCount = 0;
  let xmlRacesCount = 0;
  let xmlWeightsCount = 0;
  for (const ev of xmlEvents) {
    const ic = ev.IntervalCollection as Record<string, unknown> | undefined;
    xmlIntervalsCount += asArray(ic?.Interval).length;
    const ec = ev.ExerciseCollection as Record<string, unknown> | undefined;
    xmlExercisesCount += asArray(ec?.Exercise).length;
    if (ev.PlacementInfo) xmlRacesCount += 1;
    if (ev.Weight) xmlWeightsCount += 1;
  }

  const [courseCnt] = await db.select({ c: sql<number>`count(*)::int` }).from(courses);
  const [equipCnt] = await db.select({ c: sql<number>`count(*)::int` }).from(equipment);
  const [workoutCnt] = await db.select({ c: sql<number>`count(*)::int` }).from(workouts);
  const [intervalCnt] = await db.select({ c: sql<number>`count(*)::int` }).from(workoutIntervals);
  const [exerciseCnt] = await db.select({ c: sql<number>`count(*)::int` }).from(workoutExercises);
  const [raceCnt] = await db.select({ c: sql<number>`count(*)::int` }).from(raceResults);
  const [weightCnt] = await db.select({ c: sql<number>`count(*)::int` }).from(bodyWeights);

  const checks: Array<{ label: string; expected: number; actual: number }> = [
    { label: "Courses", expected: xmlCourses.length, actual: courseCnt.c },
    { label: "Equipment", expected: xmlEquip.length, actual: equipCnt.c },
    { label: "Workouts", expected: xmlEvents.length, actual: workoutCnt.c },
    { label: "Intervals", expected: xmlIntervalsCount, actual: intervalCnt.c },
    { label: "Exercises", expected: xmlExercisesCount, actual: exerciseCnt.c },
    { label: "Race Results", expected: xmlRacesCount, actual: raceCnt.c },
    { label: "Body Weights", expected: xmlWeightsCount, actual: weightCnt.c },
  ];

  let ok = true;
  console.log("\n=== Row Count Integrity Check ===");
  for (const chk of checks) {
    const pass = chk.expected === chk.actual;
    if (!pass) ok = false;
    console.log(
      `  ${pass ? "PASS" : "FAIL"}  ${chk.label.padEnd(14)} expected=${chk.expected} actual=${chk.actual}`
    );
  }

  // Equipment mileage reconciliation
  console.log("\n=== Equipment Mileage Check ===");
  const dbGear = await db.execute<{
    legacy_id: string;
    name: string;
    total_m: number;
  }>(sql`
    SELECT e.legacy_id, e.name,
           e.initial_distance_m + COALESCE(SUM(w.distance_m), 0) AS total_m
    FROM equipment e
    LEFT JOIN workouts w ON w.equipment_id = e.id
    GROUP BY e.id
  `);

  const dbGearMap = new Map<string, { name: string; miles: number }>();
  for (const row of dbGear.rows) {
    if (row.legacy_id) {
      dbGearMap.set(row.legacy_id, {
        name: row.name,
        miles: Number(row.total_m) / MILE_METERS,
      });
    }
  }

  let maxDelta = 0;
  let gearFailures = 0;
  for (const eqItem of xmlEquip) {
    const id = String(eqItem["@_id"]);
    const distNode = eqItem.Distance as Record<string, unknown> | undefined;
    const xmlMiles = Number(distNode?.["#text"] ?? distNode ?? 0);
    const dbEntry = dbGearMap.get(id);
    if (!dbEntry) {
      gearFailures++;
      ok = false;
      continue;
    }
    const delta = Math.abs(xmlMiles - dbEntry.miles);
    if (delta > maxDelta) maxDelta = delta;
    if (delta > 0.05) {
      gearFailures++;
      ok = false;
      console.log(
        `  FAIL  ${dbEntry.name}: xml=${xmlMiles.toFixed(2)} mi vs db=${dbEntry.miles.toFixed(2)} mi (delta=${delta.toFixed(3)})`
      );
    }
  }
  console.log(
    `  ${gearFailures === 0 ? "PASS" : "FAIL"}  Checked ${xmlEquip.length} items, max mileage delta = ${maxDelta.toFixed(4)} mi`
  );

  await closeLocalDb();
  if (!ok) {
    console.error("\nIntegrity verification FAILED!");
    process.exit(1);
  }
  console.log("\nAll integrity checks PASSED!");
}

main().catch(async (err) => {
  console.error("Verify failed:", err);
  await closeLocalDb();
  process.exit(1);
});
