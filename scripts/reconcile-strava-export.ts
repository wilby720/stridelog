import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, ensureLocalSchema, closeLocalDb } from "../src/db";
import { equipment, workouts } from "../src/db/schema";
import { MILE_METERS, YARD_METERS } from "../src/lib/units";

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
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") {
        row.push(cur);
        cur = "";
      } else if (ch === "\n") {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = "";
      } else if (ch !== "\r") {
        cur += ch;
      }
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

function toChicagoDate(stravaDateStr: string): string {
  const d = new Date(stravaDateStr + " UTC");
  if (Number.isNaN(d.getTime())) return "INVALID";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")!.value;
  const m = parts.find((p) => p.type === "month")!.value;
  const day = parts.find((p) => p.type === "day")!.value;
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, delta: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function mapStravaExportType(rawType: string, name: string): { activityType: string; subtype: string } {
  const l = rawType.toLowerCase();
  const nl = name.toLowerCase();

  if (l.includes("run")) return { activityType: "Run", subtype: "Easy" };
  if (l.includes("ride")) return { activityType: "Bike", subtype: "Easy" };
  if (l.includes("swim")) return { activityType: "Swim", subtype: "Mixed" };
  if (l.includes("walk")) return { activityType: "Walk", subtype: "Default" };
  if (l.includes("stair")) return { activityType: "Stair-Stepper", subtype: "Default" };
  if (l.includes("elliptical")) return { activityType: "Elliptical", subtype: "Default" };
  if (nl.includes("hiit")) return { activityType: "HIIT", subtype: "Intervals" };
  if (l.includes("weight") || nl.includes("strength")) return { activityType: "Weights", subtype: "Strength" };
  if (nl.includes("core")) return { activityType: "Weights", subtype: "Core" };
  return { activityType: "Other", subtype: "Default" };
}

// Explicitly exclude Strava runs/rides that are already logged in RunningAhead
// (either as combined multi-segment sessions or GPS-shortened duplicates)
const ALREADY_ACCOUNTED_DATES_BY_TYPE: Record<string, Set<string>> = {
  Run: new Set([
    "2026-11-15",
    "2026-03-14",
    "2025-11-18",
    "2025-10-16",
    "2024-11-10",
    "2024-10-25",
    "2024-10-18",
    "2024-09-24",
    "2024-09-23",
    "2024-09-12",
    "2024-09-06",
    "2024-06-24",
    "2024-06-19",
    "2024-03-29",
    "2023-09-15",
    "2023-08-25",
  ]),
  Bike: new Set([
    "2025-07-12",
    "2025-05-31",
    "2025-03-22",
    "2025-02-04",
  ]),
};

async function main() {
  loadEnvLocal();
  await ensureLocalSchema();
  const db = getDb();

  const apply = process.argv.includes("--apply");
  const includeWalks = process.argv.includes("--include-walks");
  const csvPath =
    process.argv.find((a) => a.endsWith(".csv")) ||
    path.resolve(process.cwd(), "data/export_122815941 (1)/activities.csv");

  if (!fs.existsSync(csvPath)) {
    console.error(`Strava CSV not found: ${csvPath}`);
    process.exit(1);
  }

  console.log(`Mode: ${apply ? "APPLY (writing to database)" : "DRY-RUN (read-only preview)"}`);
  console.log(`Source: ${csvPath}\n`);

  const rawCsv = fs.readFileSync(csvPath, "utf8").replace(/^\uFEFF/, "");
  const dataRows = parseCsv(rawCsv)
    .slice(1)
    .filter((r) => r.length > 5 && r[0]);

  const dbWorkouts = await db.select().from(workouts);
  const dbGear = await db.select().from(equipment);

  const byDate = new Map<string, typeof dbWorkouts>();
  const byLegacy = new Map<string, (typeof dbWorkouts)[number]>();
  for (const w of dbWorkouts) {
    if (w.legacyId) byLegacy.set(w.legacyId, w);
    const arr = byDate.get(w.workoutDate) ?? [];
    arr.push(w);
    byDate.set(w.workoutDate, arr);
  }

  function findGearId(gearName: string): string | null {
    const cleaned = gearName.trim().toLowerCase();
    if (!cleaned) return null;
    const match =
      dbGear.find((g) => g.name.toLowerCase() === cleaned) ??
      dbGear.find(
        (g) =>
          g.name.toLowerCase().includes(cleaned) || cleaned.includes(g.name.toLowerCase())
      );
    return match?.id ?? null;
  }

  type StravaAct = {
    id: string;
    localDate: string;
    utcDate: string;
    startedAt: Date | null;
    name: string;
    description: string;
    rawType: string;
    mappedType: string;
    mappedSubtype: string;
    distM: number;
    movingSec: number;
    elapsedSec: number;
    avgHr: number | null;
    maxHr: number | null;
    gearName: string;
    url: string;
  };

  const stravaActs: StravaAct[] = dataRows.map((r) => {
    const localDate = toChicagoDate(r[1]);
    const parsedUtc = new Date(r[1] + " UTC");
    const utcDate = Number.isNaN(parsedUtc.getTime())
      ? localDate
      : parsedUtc.toISOString().slice(0, 10);
    const { activityType, subtype } = mapStravaExportType(r[3] || "", r[2] || "");
    return {
      id: r[0],
      localDate,
      utcDate,
      startedAt: Number.isNaN(parsedUtc.getTime()) ? null : parsedUtc,
      name: (r[2] || "").trim(),
      description: (r[4] || "").trim(),
      rawType: (r[3] || "").trim(),
      mappedType: activityType,
      mappedSubtype: subtype,
      distM: Number(r[17] || 0) || Number(r[6] || 0) * 1000,
      movingSec: Number(r[16] || 0),
      elapsedSec: Number(r[15] || r[5] || 0),
      avgHr: r[31] && Number.isFinite(Number(r[31])) ? Math.round(Number(r[31])) : null,
      maxHr: r[30] && Number.isFinite(Number(r[30])) ? Math.round(Number(r[30])) : null,
      gearName: (r[11] || "").trim(),
      url: `https://www.strava.com/activities/${r[0]}`,
    };
  });

  const toInsert: StravaAct[] = [];
  const typeUpgrades: Array<{
    workoutId: string;
    date: string;
    fromType: string;
    toType: string;
    toSubtype: string;
    stravaName: string;
  }> = [];
  const enrichments: Array<{
    workoutId: string;
    date: string;
    avgHr?: number;
    maxHr?: number;
    externalUrl?: string;
  }> = [];

  const matchedDbIds = new Set<string>();

  for (const s of stravaActs) {
    const durRef = s.movingSec || s.elapsedSec;

    // 1. Check already synced via strava:<id>
    const leg = byLegacy.get(`strava:${s.id}`);
    if (leg) {
      matchedDbIds.add(leg.id);
      continue;
    }

    const candidates = [
      ...(byDate.get(s.localDate) ?? []),
      ...(s.utcDate !== s.localDate ? (byDate.get(s.utcDate) ?? []) : []),
    ];

    // 2. Same mapped type + metrics match
    let matched = candidates.find((w) => {
      if (w.activityType !== s.mappedType) return false;
      const distOk =
        s.distM > 50 && w.distanceM != null
          ? Math.abs(s.distM - w.distanceM) <= Math.max(400, s.distM * 0.12)
          : s.distM <= 50 && (w.distanceM == null || w.distanceM <= 50);
      const durOk =
        durRef > 0 && w.durationSec != null
          ? Math.abs(durRef - w.durationSec) <= Math.max(300, durRef * 0.15) ||
            Math.abs(s.elapsedSec - w.durationSec) <= Math.max(300, s.elapsedSec * 0.15)
          : true;
      return distOk && durOk;
    });

    // 3. Same type on exact date with close duration (indoor bike/weights/swim/other)
    if (!matched && ["Bike", "Weights", "Other", "Swim", "HIIT", "Stair-Stepper", "Elliptical"].includes(s.mappedType)) {
      matched = candidates.find((w) => {
        if (w.activityType !== s.mappedType || w.workoutDate !== s.localDate) return false;
        return (
          durRef > 0 &&
          w.durationSec != null &&
          Math.abs(durRef - w.durationSec) <= Math.max(600, durRef * 0.25)
        );
      });
    }

    // 4. Timezone +/-1 day tight match
    if (!matched) {
      const adj = [
        ...(byDate.get(addDays(s.localDate, -1)) ?? []),
        ...(byDate.get(addDays(s.localDate, 1)) ?? []),
      ];
      matched = adj.find((w) => {
        if (w.activityType !== s.mappedType) return false;
        const distTight =
          s.distM > 100 && w.distanceM != null && Math.abs(s.distM - w.distanceM) <= 150;
        const durTight =
          durRef > 0 && w.durationSec != null && Math.abs(durRef - w.durationSec) <= 60;
        return distTight && durTight;
      });
    }

    // 5. Pack 2: Type upgrades (Strava HIIT currently stored as Weights, or Elliptical stored as Other)
    if (!matched && s.mappedType === "HIIT") {
      const weightMatch = candidates.find(
        (w) =>
          w.activityType === "Weights" &&
          w.workoutDate === s.localDate &&
          durRef > 0 &&
          w.durationSec != null &&
          (Math.abs(durRef - w.durationSec) <= Math.max(360, durRef * 0.18) ||
            Math.abs(s.elapsedSec - w.durationSec) <= Math.max(360, s.elapsedSec * 0.18))
      );
      if (weightMatch && !matchedDbIds.has(weightMatch.id)) {
        matched = weightMatch;
        typeUpgrades.push({
          workoutId: weightMatch.id,
          date: weightMatch.workoutDate,
          fromType: weightMatch.activityType,
          toType: "HIIT",
          toSubtype: "Intervals",
          stravaName: s.name,
        });
      }
    }

    if (!matched && s.mappedType === "Elliptical") {
      const otherMatch = candidates.find(
        (w) =>
          w.activityType === "Other" &&
          w.workoutDate === s.localDate &&
          durRef > 0 &&
          w.durationSec != null &&
          Math.abs(durRef - w.durationSec) <= 300
      );
      if (otherMatch && !matchedDbIds.has(otherMatch.id)) {
        matched = otherMatch;
        typeUpgrades.push({
          workoutId: otherMatch.id,
          date: otherMatch.workoutDate,
          fromType: otherMatch.activityType,
          toType: "Elliptical",
          toSubtype: "Default",
          stravaName: s.name,
        });
      }
    }

    // Also handle Strava Rock Climb matching same-day DB Other (already logged, do not duplicate)
    if (!matched && s.rawType === "Rock Climb") {
      matched = candidates.find(
        (w) => w.activityType === "Other" && w.workoutDate === s.localDate
      );
    }

    if (matched) {
      if (!matchedDbIds.has(matched.id)) {
        matchedDbIds.add(matched.id);
        const upd: {
          workoutId: string;
          date: string;
          avgHr?: number;
          maxHr?: number;
          externalUrl?: string;
        } = { workoutId: matched.id, date: matched.workoutDate };
        if (matched.avgHr == null && s.avgHr != null) upd.avgHr = s.avgHr;
        if (matched.maxHr == null && s.maxHr != null) upd.maxHr = s.maxHr;
        if (!matched.externalUrl) upd.externalUrl = s.url;
        if (upd.avgHr != null || upd.maxHr != null || upd.externalUrl != null) {
          enrichments.push(upd);
        }
      }
      continue;
    }

    // Pack 4 (Walks): only include when --include-walks is passed
    if (s.mappedType === "Walk" && !includeWalks) continue;

    // Skip non-workout chore ("Shoveling snow is terrible")
    if (s.localDate === "2025-03-19" && s.mappedType === "Other") continue;

    // Skip combined multi-segment or GPS-shortened runs/rides already accounted for in RunningAhead
    if (ALREADY_ACCOUNTED_DATES_BY_TYPE[s.mappedType]?.has(s.localDate)) {
      continue;
    }

    // Skip tiny/duplicate "Afternoon HIIT - arms" (15m) on 2025-01-05 where DB already has 31m Weights
    if (s.localDate === "2025-01-05" && s.rawType === "Weight Training") {
      continue;
    }

    // Skip 2024-03-05 Morning HIIT (49m) where DB already has 75m combined Weights session
    if (s.localDate === "2024-03-05" && s.mappedType === "HIIT") {
      continue;
    }

    toInsert.push(s);
  }

  console.log(`=== PACK 1${includeWalks ? " + PACK 4 (WALKS)" : ""}: MISSING WORKOUTS TO INSERT ===`);
  console.log(`Total to insert: ${toInsert.length}`);
  const previewLimit = toInsert.length > 45 ? 15 : toInsert.length;
  for (const s of toInsert.slice(0, previewLimit)) {
    const mi = s.distM > 0 ? `${(s.distM / MILE_METERS).toFixed(2)} mi` : "—";
    const mins = Math.round((s.movingSec || s.elapsedSec) / 60);
    console.log(
      `  + ${s.localDate} | ${s.mappedType.padEnd(13)} (${s.mappedSubtype.padEnd(9)}) | ${mi.padStart(8)} | ${String(mins).padStart(3)}m | HR=${s.avgHr ?? "-"} | "${s.name}"`
    );
  }
  if (toInsert.length > previewLimit) {
    console.log(`  ... and ${toInsert.length - previewLimit} more rows.`);
  }

  console.log("\n=== PACK 2: EXISTING ACTIVITY TYPE UPGRADES ===");
  console.log(`Total to upgrade: ${typeUpgrades.length}`);
  for (const u of typeUpgrades) {
    console.log(`  ~ ${u.date} | ${u.fromType} -> ${u.toType} (${u.toSubtype}) | "${u.stravaName}"`);
  }

  const hrUpdates = enrichments.filter((e) => e.avgHr != null || e.maxHr != null).length;
  const urlUpdates = enrichments.filter((e) => e.externalUrl != null).length;
  console.log("\n=== PACK 3: MATCHED WORKOUT ENRICHMENT (FILL-WHEN-NULL ONLY) ===");
  console.log(`  Workouts receiving missing HR (Avg/Max): ${hrUpdates}`);
  console.log(`  Workouts receiving Strava URL link:      ${urlUpdates}`);
  console.log(`  Total matched rows touched:              ${enrichments.length}`);

  if (!apply) {
    console.log("\nDry-run complete. Re-run with --apply to commit these changes.");
    await closeLocalDb();
    return;
  }

  console.log("\nApplying Pack 1 (inserts)...");
  for (const s of toInsert) {
    const distanceM = s.distM > 0 ? s.distM : null;
    let displayDistance: string | null = null;
    let displayUnit: string | null = null;
    if (distanceM != null) {
      if (s.mappedType === "Swim") {
        displayUnit = "yd";
        displayDistance = String(Math.round(distanceM / YARD_METERS));
      } else {
        displayUnit = "mi";
        displayDistance = (distanceM / MILE_METERS).toFixed(2);
      }
    }
    const durationSec = s.movingSec > 0 ? s.movingSec : s.elapsedSec > 0 ? s.elapsedSec : null;
    const notes = [s.name, s.description].filter(Boolean).join("\n\n") || null;

    await db
      .insert(workouts)
      .values({
        legacyId: `strava:${s.id}`,
        workoutDate: s.localDate,
        startedAt: s.startedAt,
        activityType: s.mappedType,
        subtype: s.mappedSubtype,
        distanceM,
        displayDistance,
        displayUnit,
        durationSec,
        avgHr: s.avgHr,
        maxHr: s.maxHr,
        equipmentId: findGearId(s.gearName),
        notes,
        externalUrl: s.url,
        sourceChannel: "strava_export",
      })
      .onConflictDoNothing({ target: workouts.legacyId });
  }

  console.log("Applying Pack 2 (activity type upgrades)...");
  for (const u of typeUpgrades) {
    await db
      .update(workouts)
      .set({
        activityType: u.toType,
        subtype: u.toSubtype,
        updatedAt: new Date(),
      })
      .where(eq(workouts.id, u.workoutId));
  }

  console.log("Applying Pack 3 (HR & Strava URL enrichments)...");
  for (const e of enrichments) {
    const patch: Partial<typeof workouts.$inferInsert> = { updatedAt: new Date() };
    if (e.avgHr != null) patch.avgHr = e.avgHr;
    if (e.maxHr != null) patch.maxHr = e.maxHr;
    if (e.externalUrl != null) patch.externalUrl = e.externalUrl;
    await db.update(workouts).set(patch).where(eq(workouts.id, e.workoutId));
  }

  console.log("\nAll approved packs applied cleanly!");
  await closeLocalDb();
}

main().catch(async (err) => {
  console.error("Reconciliation failed:", err);
  await closeLocalDb();
  process.exit(1);
});
