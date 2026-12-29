import { z } from "zod";
import { addDaysIso, isValidIsoDate } from "@/lib/dates";
import {
  ACTIVITY_BADGE_STYLES,
  ACTIVITY_COLORS,
  MILE_METERS,
  formatDistance,
  formatDuration,
  metersToMiles,
  normalizeUnit,
  toMeters,
  type DistanceUnit,
} from "@/lib/units";

export const PLAN_SCHEMA_VERSION = 1 as const;

export const PLAN_ACTIVITY_TYPES = [
  "Run",
  "Bike",
  "HIIT",
  "Stair-Stepper",
  "Walk",
  "Weights",
  "Elliptical",
  "Swim",
  "Mobility",
  "Rest",
  "Other",
] as const;

export type PlanActivityType = (typeof PLAN_ACTIVITY_TYPES)[number];

export const PLAN_TARGET_MODES = [
  "distance",
  "duration",
  "distance_and_duration",
  "open",
] as const;

export type PlanTargetMode = (typeof PLAN_TARGET_MODES)[number];

export const PLAN_ITEM_STATUSES = [
  "planned",
  "completed",
  "partial",
  "skipped",
] as const;

export type PlanItemStatus = (typeof PLAN_ITEM_STATUSES)[number];

export const PLAN_STATUSES = ["draft", "active", "completed", "archived"] as const;

export type PlanStatus = (typeof PLAN_STATUSES)[number];

export const PLAN_ACTIVITY_BADGE_STYLES: Record<string, string> = {
  ...ACTIVITY_BADGE_STYLES,
  Mobility: "bg-lime-500/15 text-lime-700 border-lime-500/30",
  Rest: "bg-slate-200/70 text-slate-600 border-slate-300",
};

export const PLAN_ACTIVITY_COLORS: Record<string, string> = {
  ...ACTIVITY_COLORS,
  Mobility: "#84cc16",
  Rest: "#94a3b8",
};

export const PLAN_STATUS_STYLES: Record<PlanStatus, string> = {
  active: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  draft: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  completed: "bg-sky-500/15 text-sky-700 border-sky-500/30",
  archived: "bg-slate-200/80 text-slate-600 border-slate-300",
};

export const ITEM_STATUS_STYLES: Record<PlanItemStatus, string> = {
  planned: "bg-slate-100 text-slate-700 border-slate-200",
  completed: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  partial: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  skipped: "bg-rose-500/10 text-rose-700 border-rose-500/25",
};

export function normalizePlanActivityType(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const cleaned = raw.trim();
  const exact = PLAN_ACTIVITY_TYPES.find(
    (t) => t.toLowerCase() === cleaned.toLowerCase()
  );
  if (exact) return exact;

  const lower = cleaned.toLowerCase();
  if (lower.includes("run") || lower.includes("jog") || lower.includes("tempo") || lower.includes("track")) {
    return "Run";
  }
  if (lower.includes("bike") || lower.includes("cycl") || lower.includes("spin") || lower.includes("peloton")) {
    return "Bike";
  }
  if (lower.includes("stair") || lower.includes("stepmill") || lower.includes("climber")) {
    return "Stair-Stepper";
  }
  if (lower.includes("hiit") || lower.includes("tabata") || lower.includes("circuit") || lower.includes("metcon")) {
    return "HIIT";
  }
  if (lower.includes("walk") || lower.includes("hike")) {
    return "Walk";
  }
  if (lower.includes("weight") || lower.includes("strength") || lower.includes("lift") || lower.includes("gym") || lower.includes("core")) {
    return "Weights";
  }
  if (lower.includes("ellip")) {
    return "Elliptical";
  }
  if (lower.includes("swim") || lower.includes("pool")) {
    return "Swim";
  }
  if (lower.includes("mobil") || lower.includes("stretch") || lower.includes("yoga") || lower.includes("foam")) {
    return "Mobility";
  }
  if (lower.includes("rest") || lower.includes("off")) {
    return "Rest";
  }
  return "Other";
}

function normalizeOptionalUnit(raw: unknown): DistanceUnit | undefined {
  if (raw == null || raw === "") return undefined;
  if (typeof raw !== "string") return undefined;
  return normalizeUnit(raw);
}

const isoDateField = z
  .string()
  .trim()
  .refine((v) => isValidIsoDate(v), {
    message: "must be a valid calendar date in YYYY-MM-DD format",
  });

export const canonicalPlanItemSchema = z
  .object({
    scheduledDate: isoDateField,
    activityType: z.preprocess(
      normalizePlanActivityType,
      z.enum(PLAN_ACTIVITY_TYPES)
    ),
    subtype: z.string().trim().max(80).optional().nullable(),
    title: z.string().trim().min(1, "title is required").max(160),
    targetMode: z.enum(PLAN_TARGET_MODES).default("open"),
    targetDistance: z.number().positive().max(500000).optional().nullable(),
    targetUnit: z.preprocess(
      normalizeOptionalUnit,
      z.enum(["mi", "km", "yd", "m"]).optional().nullable()
    ),
    targetDurationMin: z.number().positive().max(1440).optional().nullable(),
    targetIntensity: z.string().trim().max(120).optional().nullable(),
    details: z.string().trim().max(2000).optional().nullable(),
  })
  .superRefine((item, ctx) => {
    if (
      (item.targetMode === "distance" || item.targetMode === "distance_and_duration") &&
      (item.targetDistance == null || item.targetDistance <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetDistance"],
        message: `targetDistance is required when targetMode is "${item.targetMode}"`,
      });
    }
    if (
      (item.targetMode === "duration" || item.targetMode === "distance_and_duration") &&
      (item.targetDurationMin == null || item.targetDurationMin <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetDurationMin"],
        message: `targetDurationMin is required when targetMode is "${item.targetMode}"`,
      });
    }
  });

export const canonicalPlanWeekSchema = z.object({
  weekNumber: z.number().int().min(1).max(26),
  phase: z.string().trim().max(60).optional().nullable(),
  focusNote: z.string().trim().max(500).optional().nullable(),
  items: z.array(canonicalPlanItemSchema).max(40).default([]),
});

export const canonicalPlanImportSchema = z
  .object({
    schemaVersion: z.literal(1).default(1),
    title: z.string().trim().min(1, "Plan title is required").max(160),
    goalSummary: z.string().trim().max(1000).optional().nullable(),
    startDate: isoDateField,
    coachRationale: z.string().trim().max(8000).optional().nullable(),
    weeks: z
      .array(canonicalPlanWeekSchema)
      .min(4, "Plan must span at least 4 weeks (1 month)")
      .max(26, "Plan must span at most 26 weeks (6 months)"),
  })
  .superRefine((plan, ctx) => {
    const seenWeeks = new Set<number>();
    plan.weeks.forEach((week, wi) => {
      const expectedWeekNum = wi + 1;
      if (week.weekNumber !== expectedWeekNum) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["weeks", wi, "weekNumber"],
          message: `expected sequential weekNumber ${expectedWeekNum}, got ${week.weekNumber}`,
        });
      }
      if (seenWeeks.has(week.weekNumber)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["weeks", wi, "weekNumber"],
          message: `duplicate weekNumber ${week.weekNumber}`,
        });
      }
      seenWeeks.add(week.weekNumber);

      const weekStart = addDaysIso(plan.startDate, (week.weekNumber - 1) * 7);
      const weekEnd = addDaysIso(weekStart, 6);

      week.items.forEach((item, ii) => {
        if (item.scheduledDate < weekStart || item.scheduledDate > weekEnd) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["weeks", wi, "items", ii, "scheduledDate"],
            message: `date ${item.scheduledDate} falls outside Week ${week.weekNumber} (${weekStart} to ${weekEnd})`,
          });
        }
      });
    });
  });

export type CanonicalPlanItem = z.infer<typeof canonicalPlanItemSchema>;
export type CanonicalPlanWeek = z.infer<typeof canonicalPlanWeekSchema>;
export type CanonicalPlanImport = z.infer<typeof canonicalPlanImportSchema>;

/**
 * Strips markdown code fences and any surrounding prose outside the outermost JSON object.
 */
export function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

export interface PlanImportParseSuccess {
  ok: true;
  plan: CanonicalPlanImport;
  endDate: string;
  totalItems: number;
  totalRunMiles: number;
  totalPlannedHours: number;
}

export interface PlanImportParseFailure {
  ok: false;
  errors: string[];
  fixPrompt: string;
}

export type PlanImportParseResult = PlanImportParseSuccess | PlanImportParseFailure;

export function parsePlanJson(raw: string): PlanImportParseResult {
  const cleaned = stripJsonFences(raw);
  if (!cleaned) {
    return {
      ok: false,
      errors: ["Paste a JSON training plan or upload a .json file."],
      fixPrompt: "",
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid JSON syntax";
    const errors = [`JSON syntax error: ${msg}`];
    return {
      ok: false,
      errors,
      fixPrompt: buildValidationFixPrompt(errors),
    };
  }

  const result = canonicalPlanImportSchema.safeParse(parsedJson);
  if (!result.success) {
    const errors = result.error.issues.slice(0, 20).map((issue) => {
      const pathStr = issue.path.length > 0 ? issue.path.join(".") : "root";
      return `${pathStr}: ${issue.message}`;
    });
    if (result.error.issues.length > 20) {
      errors.push(`…and ${result.error.issues.length - 20} more validation error(s).`);
    }
    return {
      ok: false,
      errors,
      fixPrompt: buildValidationFixPrompt(errors),
    };
  }

  const plan = result.data;
  const endDate = addDaysIso(plan.startDate, plan.weeks.length * 7 - 1);
  let totalItems = 0;
  let totalRunMeters = 0;
  let totalDurationMin = 0;

  for (const w of plan.weeks) {
    for (const item of w.items) {
      if (item.activityType !== "Rest") {
        totalItems += 1;
      }
      if (item.activityType === "Run" && item.targetDistance != null) {
        totalRunMeters += toMeters(item.targetDistance, item.targetUnit ?? "mi");
      }
      if (item.targetDurationMin != null) {
        totalDurationMin += item.targetDurationMin;
      }
    }
  }

  return {
    ok: true,
    plan,
    endDate,
    totalItems,
    totalRunMiles: totalRunMeters / MILE_METERS,
    totalPlannedHours: totalDurationMin / 60,
  };
}

function buildValidationFixPrompt(errors: string[]): string {
  return [
    "The JSON you provided failed StrideLog schema validation with these errors:",
    ...errors.map((e) => `- ${e}`),
    "",
    "Please return the complete corrected JSON object matching schemaVersion 1, with no commentary outside the ```json code block.",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Date Helpers (ISO YYYY-MM-DD, pure UTC math so timezone-safe everywhere)
// ---------------------------------------------------------------------------

/** Returns 1 for Monday ... 7 for Sunday. */
export function getIsoDayOfWeek(isoDate: string): number {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDay();
  return day === 0 ? 7 : day;
}

/** Returns the Monday of the next week (or today if today is Monday). */
export function getNextMondayIso(fromIso: string): string {
  const dow = getIsoDayOfWeek(fromIso);
  if (dow === 1) return fromIso;
  return addDaysIso(fromIso, 8 - dow);
}

const SHORT_DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatPlanDayLabel(isoDate: string): {
  dowShort: string;
  monthDay: string;
} {
  const dow = getIsoDayOfWeek(isoDate);
  const monthIdx = Number(isoDate.slice(5, 7)) - 1;
  const dayNum = Number(isoDate.slice(8, 10));
  return {
    dowShort: SHORT_DAY_NAMES[dow - 1] ?? "",
    monthDay: `${SHORT_MONTH_NAMES[monthIdx] ?? ""} ${dayNum}`,
  };
}

export function formatPlanDateRange(startIso: string, endIso: string): string {
  const s = formatPlanDayLabel(startIso);
  const e = formatPlanDayLabel(endIso);
  const sy = startIso.slice(0, 4);
  const ey = endIso.slice(0, 4);
  if (sy === ey) {
    return `${s.monthDay} – ${e.monthDay}, ${ey}`;
  }
  return `${s.monthDay}, ${sy} – ${e.monthDay}, ${ey}`;
}

export function formatPlanItemTarget(item: {
  targetMode: string;
  targetDistanceM: number | null;
  displayDistance: string | number | null;
  displayUnit: string | null;
  targetDurationSec: number | null;
}): string {
  const parts: string[] = [];
  if (
    (item.targetMode === "distance" || item.targetMode === "distance_and_duration") &&
    (item.targetDistanceM != null || item.displayDistance != null)
  ) {
    parts.push(formatDistance(item.targetDistanceM, item.displayDistance, item.displayUnit));
  }
  if (
    (item.targetMode === "duration" || item.targetMode === "distance_and_duration") &&
    item.targetDurationSec != null &&
    item.targetDurationSec > 0
  ) {
    const mins = Math.round(item.targetDurationSec / 60);
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      parts.push(m > 0 ? `${h}h ${m}m` : `${h}h`);
    } else {
      parts.push(`${mins} min`);
    }
  }
  if (parts.length === 0) {
    if (item.targetDistanceM != null || item.displayDistance != null) {
      parts.push(formatDistance(item.targetDistanceM, item.displayDistance, item.displayUnit));
    } else if (item.targetDurationSec != null && item.targetDurationSec > 0) {
      parts.push(formatDuration(item.targetDurationSec));
    }
  }
  return parts.join(" · ") || "Open target";
}

// ---------------------------------------------------------------------------
// Weekly Rollup Computation (Daily Activities → Weekly Goals)
// ---------------------------------------------------------------------------

export interface RollupItemInput {
  activityType: string;
  targetMode: string;
  targetDistanceM: number | null;
  targetDurationSec: number | null;
  status: string;
  linkedWorkout?: {
    distanceM: number | null;
    durationSec: number | null;
  } | null;
}

export interface ActivityWeekGoal {
  activityType: string;
  plannedSessions: number;
  completedSessions: number;
  partialSessions: number;
  skippedSessions: number;
  plannedDistanceM: number;
  completedDistanceM: number;
  actualLinkedDistanceM: number;
  plannedDurationSec: number;
  completedDurationSec: number;
  actualLinkedDurationSec: number;
  hasDistanceTarget: boolean;
  hasDurationTarget: boolean;
}

export interface WeekRollup {
  plannedSessions: number;
  completedSessions: number;
  partialSessions: number;
  skippedSessions: number;
  completionPct: number;
  plannedRunMiles: number;
  completedRunMiles: number;
  plannedTotalDurationSec: number;
  completedTotalDurationSec: number;
  byActivity: ActivityWeekGoal[];
}

export function computeWeekRollup(items: RollupItemInput[]): WeekRollup {
  const map = new Map<string, ActivityWeekGoal>();
  let plannedSessions = 0;
  let completedSessions = 0;
  let partialSessions = 0;
  let skippedSessions = 0;
  let plannedRunM = 0;
  let completedRunM = 0;
  let plannedTotalDurationSec = 0;
  let completedTotalDurationSec = 0;

  for (const item of items) {
    if (item.activityType === "Rest") continue;

    let entry = map.get(item.activityType);
    if (!entry) {
      entry = {
        activityType: item.activityType,
        plannedSessions: 0,
        completedSessions: 0,
        partialSessions: 0,
        skippedSessions: 0,
        plannedDistanceM: 0,
        completedDistanceM: 0,
        actualLinkedDistanceM: 0,
        plannedDurationSec: 0,
        completedDurationSec: 0,
        actualLinkedDurationSec: 0,
        hasDistanceTarget: false,
        hasDurationTarget: false,
      };
      map.set(item.activityType, entry);
    }

    const distM = item.targetDistanceM ?? 0;
    const durSec = item.targetDurationSec ?? 0;
    const isDone = item.status === "completed";
    const isPartial = item.status === "partial";
    const isSkipped = item.status === "skipped";

    plannedSessions += 1;
    entry.plannedSessions += 1;
    if (isDone) {
      completedSessions += 1;
      entry.completedSessions += 1;
    } else if (isPartial) {
      partialSessions += 1;
      entry.partialSessions += 1;
    } else if (isSkipped) {
      skippedSessions += 1;
      entry.skippedSessions += 1;
    }

    if (distM > 0) {
      entry.hasDistanceTarget = true;
      entry.plannedDistanceM += distM;
      if (item.activityType === "Run") plannedRunM += distM;
    }
    if (durSec > 0) {
      entry.hasDurationTarget = true;
      entry.plannedDurationSec += durSec;
      plannedTotalDurationSec += durSec;
    }

    // Actual credit: prefer linked workout telemetry when present; otherwise fall back to planned target on completed items
    const actualDist =
      item.linkedWorkout?.distanceM != null && item.linkedWorkout.distanceM > 0
        ? item.linkedWorkout.distanceM
        : isDone
          ? distM
          : isPartial
            ? distM * 0.5
            : 0;
    const actualDur =
      item.linkedWorkout?.durationSec != null && item.linkedWorkout.durationSec > 0
        ? item.linkedWorkout.durationSec
        : isDone
          ? durSec
          : isPartial
            ? durSec * 0.5
            : 0;

    if (item.linkedWorkout?.distanceM) {
      entry.actualLinkedDistanceM += item.linkedWorkout.distanceM;
    }
    if (item.linkedWorkout?.durationSec) {
      entry.actualLinkedDurationSec += item.linkedWorkout.durationSec;
    }

    entry.completedDistanceM += actualDist;
    entry.completedDurationSec += actualDur;
    if (item.activityType === "Run") completedRunM += actualDist;
    completedTotalDurationSec += actualDur;
  }

  const orderIndex = new Map<string, number>(
    PLAN_ACTIVITY_TYPES.map((t, i) => [t, i])
  );
  const byActivity = Array.from(map.values()).sort(
    (a, b) =>
      (orderIndex.get(a.activityType) ?? 99) -
      (orderIndex.get(b.activityType) ?? 99)
  );

  const completionPct =
    plannedSessions > 0
      ? Math.round(
          ((completedSessions + partialSessions * 0.5) / plannedSessions) * 100
        )
      : 0;

  return {
    plannedSessions,
    completedSessions,
    partialSessions,
    skippedSessions,
    completionPct,
    plannedRunMiles: metersToMiles(plannedRunM),
    completedRunMiles: metersToMiles(completedRunM),
    plannedTotalDurationSec,
    completedTotalDurationSec,
    byActivity,
  };
}

// ---------------------------------------------------------------------------
// Athlete Dossier Types & Gemini Coaching Prompt Builder
// ---------------------------------------------------------------------------

export interface DossierActivityWindow {
  activityType: string;
  sessions: number;
  weeklyAvgSessions: number;
  totalMiles: number;
  weeklyAvgMiles: number;
  totalHours: number;
  weeklyAvgHours: number;
  longestMiles: number;
  longestMinutes: number;
  avgPaceSecPerMile: number | null;
  avgHr: number | null;
  avgEffort: number | null;
}

export interface DossierRecentWeek {
  weekStart: string;
  totalSessions: number;
  totalHours: number;
  runMiles: number;
  bikeMiles: number;
  otherMinutes: number;
  breakdown: Array<{
    activityType: string;
    sessions: number;
    miles: number;
    minutes: number;
  }>;
}

export interface AthleteDossier {
  generatedAt: string;
  todayIso: string;
  recentWeeks: DossierRecentWeek[];
  window4w: DossierActivityWindow[];
  window12w: DossierActivityWindow[];
  window52w: DossierActivityWindow[];
  personalRecords: Array<{
    label: string;
    allTimeDurationSec: number;
    allTimeDate: string;
    allTimePace: string;
    recent24mDurationSec: number | null;
    recent24mDate: string | null;
  }>;
  peakAnnualRunMiles: { year: number; miles: number } | null;
  bodyWeight: {
    latestLbs: number | null;
    latestDate: string | null;
    avg30dLbs: number | null;
    avg90dLbs: number | null;
    avg365dLbs: number | null;
    delta90dLbs: number | null;
  };
  healthReadiness: {
    latestDate: string | null;
    vo2MaxLatest: number | null;
    vo2Max30dAvg: number | null;
    restingHrLatest: number | null;
    restingHr30dAvg: number | null;
    hrvLatestMs: number | null;
    hrv30dAvgMs: number | null;
    sleep30dAvgHours: number | null;
    hrRecovery30dAvg: number | null;
    steps30dAvg: number | null;
  };
}

export interface PlanIntakeForm {
  primaryGoal: string;
  planWeeks: number;
  startDate: string;
  targetWeightLbs: string;
  targetEvent: string;
  daysPerWeek: number;
  preferredLongDay: string;
  preferredRestDays: string;
  availableEquipment: string[];
  injuriesOrConstraints: string;
  age: string;
  extraNotes: string;
  includeRecentLoad: boolean;
  includeHistoricalPrs: boolean;
  includeBodyWeight: boolean;
  includeHealthMetrics: boolean;
}

function fmtPaceFromSec(secPerMile: number | null): string {
  if (!secPerMile || !Number.isFinite(secPerMile) || secPerMile <= 0) return "—";
  const m = Math.floor(secPerMile / 60);
  const s = Math.round(secPerMile % 60);
  if (s === 60) return `${m + 1}:00/mi`;
  return `${m}:${String(s).padStart(2, "0")}/mi`;
}

export function buildGeminiCoachingPrompt(
  dossier: AthleteDossier,
  intake: PlanIntakeForm
): string {
  const endDate = addDaysIso(intake.startDate, intake.planWeeks * 7 - 1);
  const lines: string[] = [];

  lines.push(
    "You are an experienced, evidence-based endurance & conditioning coach.",
    "I want you to take a holistic look at my current fitness, historical benchmarks, body weight, physiological readiness, and goals below, and collaborate with me to build a realistic, progressive training plan.",
    "",
    "### How I want to work with you",
    "1. **First**, give me an honest holistic assessment of my current baseline (strengths, current load vs. historical capacity, recovery/readiness signals, and realistic progression rate).",
    "2. **Ask any clarifying questions** if needed, and propose a high-level phase & weekly volume blueprint.",
    "3. **Once we agree on the plan** (or right away if everything is clear), output the complete daily training plan as a single valid JSON object matching the **StrideLog Plan JSON Schema v1** at the bottom of this prompt so I can import it directly into StrideLog.",
    "4. **Routine daily habit walks** (e.g., short daily dog walks) should be **excluded** from the plan. Only include a `Walk` session when it is an intentional extended/structured walk.",
    "",
    "---",
    "",
    "## 1. My Goals & Constraints",
    `- **Primary Goal:** ${intake.primaryGoal.trim() || "(Discuss with me)"}`,
    `- **Plan Duration:** ${intake.planWeeks} weeks (${intake.startDate} through ${endDate})`,
    `- **Target Training Days / Week:** ${intake.daysPerWeek} days/week`,
    intake.targetEvent.trim() ? `- **Target Event / Milestone:** ${intake.targetEvent.trim()}` : "",
    intake.targetWeightLbs.trim() ? `- **Target Weight:** ${intake.targetWeightLbs.trim()} lbs` : "",
    intake.age.trim() ? `- **Age:** ${intake.age.trim()}` : "",
    intake.preferredLongDay.trim() ? `- **Preferred Long Session Day:** ${intake.preferredLongDay.trim()}` : "",
    intake.preferredRestDays.trim() ? `- **Preferred Rest Day(s):** ${intake.preferredRestDays.trim()}` : "",
    intake.availableEquipment.length > 0
      ? `- **Available Activities / Equipment:** ${intake.availableEquipment.join(", ")}`
      : "",
    intake.injuriesOrConstraints.trim()
      ? `- **Physical Condition / Injuries / Constraints:** ${intake.injuriesOrConstraints.trim()}`
      : "",
    intake.extraNotes.trim() ? `- **Additional Notes:** ${intake.extraNotes.trim()}` : "",
  );

  lines.push("", "---", "", `## 2. StrideLog Holistic Athlete Dossier (as of ${dossier.todayIso})`);

  if (intake.includeRecentLoad) {
    lines.push("", "### Recent Training Load (Last 6 Calendar Weeks, Mon–Sun)");
    if (dossier.recentWeeks.length === 0) {
      lines.push("- No workouts logged in the last 6 weeks.");
    } else {
      for (const wk of dossier.recentWeeks) {
        const parts = wk.breakdown.map((b) => {
          const metric =
            b.miles > 0.1
              ? `${b.miles.toFixed(1)} mi / ${Math.round(b.minutes)}m`
              : `${Math.round(b.minutes)}m`;
          return `${b.activityType} (${b.sessions}x: ${metric})`;
        });
        lines.push(
          `- Week of ${wk.weekStart}: ${wk.totalSessions} sessions, ${wk.totalHours.toFixed(1)} hrs total — ${parts.join(", ") || "Rest"}`
        );
      }
    }

    const formatWindow = (label: string, rows: DossierActivityWindow[]) => {
      lines.push("", `### ${label} Activity Summary`);
      if (rows.length === 0) {
        lines.push("- No workouts logged in this window.");
        return;
      }
      for (const r of rows) {
        const pacePart =
          r.activityType === "Run" && r.avgPaceSecPerMile
            ? `, avg pace ${fmtPaceFromSec(r.avgPaceSecPerMile)}`
            : "";
        const hrPart = r.avgHr ? `, avg HR ${Math.round(r.avgHr)} bpm` : "";
        const effortPart = r.avgEffort ? `, avg effort ${r.avgEffort.toFixed(1)}/10` : "";
        const distPart =
          r.totalMiles > 0.1
            ? `${r.weeklyAvgMiles.toFixed(1)} mi/wk (longest ${r.longestMiles.toFixed(1)} mi)`
            : `longest ${Math.round(r.longestMinutes)} min`;
        lines.push(
          `- **${r.activityType}:** ${r.sessions} sessions (${r.weeklyAvgSessions.toFixed(1)}/wk), ${r.weeklyAvgHours.toFixed(1)} hrs/wk, ${distPart}${pacePart}${hrPart}${effortPart}`
        );
      }
    };

    formatWindow("Last 4 Weeks", dossier.window4w);
    formatWindow("Last 12 Weeks", dossier.window12w);
    formatWindow("Last 52 Weeks", dossier.window52w);
  }

  if (intake.includeHistoricalPrs) {
    lines.push("", "### Historical Performance Benchmarks");
    if (dossier.peakAnnualRunMiles) {
      lines.push(
        `- **Peak Historical Annual Run Volume:** ${dossier.peakAnnualRunMiles.miles.toFixed(0)} miles (${dossier.peakAnnualRunMiles.year})`
      );
    }
    if (dossier.personalRecords.length === 0) {
      lines.push("- No standard running PRs recorded.");
    } else {
      for (const pr of dossier.personalRecords) {
        const recentNote =
          pr.recent24mDurationSec && pr.recent24mDate
            ? ` | Last 24m best: ${formatDuration(pr.recent24mDurationSec)} (${pr.recent24mDate})`
            : "";
        lines.push(
          `- **${pr.label}:** All-time ${formatDuration(pr.allTimeDurationSec)} (${pr.allTimePace}, ${pr.allTimeDate})${recentNote}`
        );
      }
    }
  }

  if (intake.includeBodyWeight) {
    lines.push("", "### Body Weight Trend");
    const bw = dossier.bodyWeight;
    if (bw.latestLbs == null) {
      lines.push("- No body weight entries recorded.");
    } else {
      lines.push(`- **Latest:** ${bw.latestLbs.toFixed(1)} lbs (${bw.latestDate})`);
      const trendParts: string[] = [];
      if (bw.avg30dLbs != null) trendParts.push(`30d avg: ${bw.avg30dLbs.toFixed(1)} lbs`);
      if (bw.avg90dLbs != null) trendParts.push(`90d avg: ${bw.avg90dLbs.toFixed(1)} lbs`);
      if (bw.avg365dLbs != null) trendParts.push(`365d avg: ${bw.avg365dLbs.toFixed(1)} lbs`);
      if (bw.delta90dLbs != null) {
        const sign = bw.delta90dLbs > 0 ? "+" : "";
        trendParts.push(`90d change: ${sign}${bw.delta90dLbs.toFixed(1)} lbs`);
      }
      if (trendParts.length > 0) {
        lines.push(`- **Trends:** ${trendParts.join(" · ")}`);
      }
    }
  }

  if (intake.includeHealthMetrics) {
    lines.push("", "### Apple Health Readiness Telemetry");
    const h = dossier.healthReadiness;
    if (!h.latestDate) {
      lines.push("- No Apple Health readiness metrics recorded.");
    } else {
      lines.push(`- **Most recent health record:** ${h.latestDate}`);
      if (h.vo2MaxLatest != null || h.vo2Max30dAvg != null) {
        lines.push(
          `- **VO2 Max:** latest ${h.vo2MaxLatest?.toFixed(1) ?? "—"} (30d avg: ${h.vo2Max30dAvg?.toFixed(1) ?? "—"})`
        );
      }
      if (h.restingHrLatest != null || h.restingHr30dAvg != null) {
        lines.push(
          `- **Resting HR:** latest ${h.restingHrLatest ?? "—"} bpm (30d avg: ${h.restingHr30dAvg?.toFixed(0) ?? "—"} bpm)`
        );
      }
      if (h.hrvLatestMs != null || h.hrv30dAvgMs != null) {
        lines.push(
          `- **HRV (SDNN):** latest ${h.hrvLatestMs?.toFixed(0) ?? "—"} ms (30d avg: ${h.hrv30dAvgMs?.toFixed(0) ?? "—"} ms)`
        );
      }
      if (h.sleep30dAvgHours != null) {
        lines.push(`- **Sleep (30d avg):** ${h.sleep30dAvgHours.toFixed(1)} hrs/night`);
      }
      if (h.hrRecovery30dAvg != null) {
        lines.push(`- **1-Min HR Recovery (30d avg):** ${h.hrRecovery30dAvg.toFixed(0)} bpm drop`);
      }
      if (h.steps30dAvg != null) {
        lines.push(`- **Daily Steps (30d avg):** ${Math.round(h.steps30dAvg).toLocaleString()} steps/day`);
      }
    }
  }

  const exampleJson = {
    schemaVersion: 1,
    title: `${intake.planWeeks}-Week Training Plan`,
    goalSummary: intake.primaryGoal.trim() || "Progressive aerobic base and conditioning",
    startDate: intake.startDate,
    coachRationale:
      "Brief explanation of starting load, weekly ramp rate, cross-training mix, and recovery cadence.",
    weeks: [
      {
        weekNumber: 1,
        phase: "Base",
        focusNote: "Build consistency with conversational aerobic efforts.",
        items: [
          {
            scheduledDate: intake.startDate,
            activityType: "Run",
            subtype: "Easy",
            title: "Easy Aerobic Run",
            targetMode: "distance",
            targetDistance: 4,
            targetUnit: "mi",
            targetIntensity: "Zone 2 / Easy",
            details: "Relaxed cadence, conversational pace.",
          },
          {
            scheduledDate: addDaysIso(intake.startDate, 1),
            activityType: "Bike",
            subtype: "Easy",
            title: "Stationary Bike — Zone 2",
            targetMode: "duration",
            targetDurationMin: 45,
            targetIntensity: "HR 125–140 bpm",
            details: "Steady 85–90 RPM spin.",
          },
          {
            scheduledDate: addDaysIso(intake.startDate, 2),
            activityType: "HIIT",
            subtype: "Intervals",
            title: "HIIT Conditioning Session",
            targetMode: "duration",
            targetDurationMin: 25,
            targetIntensity: "RPE 8/10",
            details: "5m warmup, 15m 40s work / 20s rest, 5m cooldown.",
          },
          {
            scheduledDate: addDaysIso(intake.startDate, 4),
            activityType: "Stair-Stepper",
            subtype: "Tempo",
            title: "Stair Climber Steady Climb",
            targetMode: "duration",
            targetDurationMin: 30,
            targetIntensity: "Moderate / Zone 3",
            details: "Steady climb without leaning on rails.",
          },
        ],
      },
    ],
  };

  lines.push(
    "",
    "---",
    "",
    "## 3. StrideLog Plan JSON Schema v1 (Output Contract)",
    "When we are ready to finalize the plan, output **one valid JSON object** inside a ````json` fenced code block following these exact rules:",
    `- \`schemaVersion\`: must be \`1\`.`,
    `- \`startDate\`: \`"${intake.startDate}"\` (YYYY-MM-DD, Monday of Week 1).`,
    `- \`weeks\`: array of **${intake.planWeeks}** weeks (allowed range: 4–26) with sequential \`weekNumber\` starting at \`1\`.`,
    `- Each item's \`scheduledDate\` MUST be a valid YYYY-MM-DD date inside that week's 7-day range (Week 1 = ${intake.startDate} to ${addDaysIso(intake.startDate, 6)}, etc.). Multiple items on the same date are supported.`,
    `- \`activityType\` MUST be one of: ${PLAN_ACTIVITY_TYPES.map((t) => `\`"${t}"\``).join(", ")}.`,
    `- \`targetMode\` MUST be one of: \`"distance"\` (requires \`targetDistance\` + \`targetUnit\`), \`"duration"\` (requires \`targetDurationMin\`), \`"distance_and_duration"\` (requires both), or \`"open"\` (for Mobility/Rest/checklist sessions).`,
    `- \`targetUnit\`: \`"mi"\`, \`"km"\`, \`"yd"\`, or \`"m"\`.`,
    "- Put specific modality names in `title` (e.g., `\"Stationary Bike — Zone 2\"`, `\"Stair Climber Intervals\"`, `\"Extended Recovery Walk\"`).",
    "",
    "### Schema Example",
    "```json",
    JSON.stringify(exampleJson, null, 2),
    "```"
  );

  return lines.filter((line, idx, arr) => {
    if (line !== "") return true;
    return arr[idx - 1] !== "";
  }).join("\n");
}
