import { sql, type SQL } from "drizzle-orm";
import { db, ensureLocalSchema } from "@/db";
import {
  addDaysIso,
  formatShortDate,
  getLocalTodayIso,
  isValidIsoDate,
  isValidUuid,
} from "@/lib/dates";
import { requireOwner, requireViewer } from "@/lib/require-owner";
import { formatPace, MILE_METERS, YARD_METERS } from "@/lib/units";

export type DatePreset =
  | "30d"
  | "90d"
  | "ytd"
  | "12m"
  | "last_year"
  | "all"
  | "custom";

export type GroupByOption =
  | "week"
  | "month"
  | "year"
  | "dow"
  | "activity"
  | "subtype"
  | "course"
  | "equipment"
  | "person";

export type MetricOption = "miles" | "hours" | "workouts" | "pace" | "hr";

export type TrendsWindow = "12m" | "24m" | "all";
export type HealthWindow = "90d" | "12m" | "24m" | "all";

export interface HealthTrendBucket {
  key: string;
  label: string;
  vo2Max: number | null;
  restingHr: number | null;
  hrvSdnnMs: number | null;
  sleepHours: number | null;
  hrRecovery1Min: number | null;
  wristTempF: number | null;
  steps: number | null;
  activeEnergyKcal: number | null;
  runMiles: number;
}

export interface HealthTrendsResult {
  window: HealthWindow;
  granularity: "week" | "month";
  totalDays: number;
  dateRange: [string | null, string | null];
  latest: {
    vo2Max: { value: number; date: string } | null;
    restingHr: { value: number; date: string } | null;
    hrvSdnnMs: { value: number; date: string } | null;
    sleepHours: { value: number; date: string } | null;
    hrRecovery1Min: { value: number; date: string } | null;
    steps: { value: number; date: string } | null;
  };
  recent30d: {
    vo2Max: number | null;
    restingHr: number | null;
    hrvSdnnMs: number | null;
    sleepHours: number | null;
    hrRecovery1Min: number | null;
    steps: number | null;
    activeEnergyKcal: number | null;
  };
  peakVo2Max: { value: number; date: string } | null;
  buckets: HealthTrendBucket[];
}

export interface ReportFilterInput {
  preset?: string;
  from?: string;
  to?: string;
  activity?: string;
  subtype?: string;
  courseId?: string;
  equipmentId?: string;
  personId?: string;
  groupBy?: string;
  metric?: string;
}

export interface ResolvedReportFilters {
  preset: DatePreset;
  from: string | null;
  to: string | null;
  dateRangeLabel: string;
  activity: string; // "All" or specific activityType
  subtype: string; // "All" or specific subtype
  courseId: string;
  equipmentId: string;
  personId: string;
  groupBy: GroupByOption;
  metric: MetricOption;
}

export interface ReportSummary {
  workoutCount: number;
  totalMiles: number;
  totalDurationSec: number;
  avgMilesPerWorkout: number;
  avgPaceValue: number | null;
  avgPaceLabel: string;
  paceUnitLabel: string;
  avgHr: number | null;
  hrCount: number;
  longestMiles: number;
  longestDurationSec: number;
  firstDate: string | null;
  lastDate: string | null;
}

export interface ReportGroupRow {
  key: string;
  label: string;
  workoutCount: number;
  totalMiles: number;
  totalDurationSec: number;
  avgMilesPerWorkout: number;
  avgPaceValue: number | null; // sec/mi for Run/Walk/All, mph for Bike, sec/100yd for Swim
  avgPaceLabel: string;
  avgHr: number | null;
  pctDistance: number;
  pctWorkouts: number;
  drilldownHref: string | null;
}

export interface ReportBuilderResult {
  filters: ResolvedReportFilters;
  summary: ReportSummary;
  rows: ReportGroupRow[];
}

export interface YtdSeriesMeta {
  year: number;
  color: string;
  isSelected: boolean;
  isPeak: boolean;
  ytdMiles: number;
  fullYearMiles: number;
  workoutCount: number;
}

export interface YtdComparisonPoint {
  doy: number;
  dateLabel: string;
  values: Record<number, number | null>;
}

export interface PaceHrPoint {
  ym: string;
  label: string;
  workoutCount: number;
  miles: number;
  durationSec: number;
  paceSecPerMi: number | null;
  paceLabel: string;
  avgHr: number | null;
  hrCount: number;
  efficiencyMetersPerBeat: number | null;
}

export interface HeatmapDay {
  date: string;
  miles: number;
  durationSec: number;
  count: number;
  inTargetYear: boolean;
}

export interface HeatmapSummary {
  startDate: string;
  endDate: string;
  isTrailing52Weeks: boolean;
  days: HeatmapDay[];
  activeDays: number;
  totalDays: number;
  avgDaysPerWeek: number;
  activeWeeks: number;
  totalWeeks: number;
  currentStreak: number;
  longestStreak: number;
  maxDailyMiles: number;
}

export interface DowStat {
  isodow: number; // 1=Mon .. 7=Sun
  label: string;
  workoutCount: number;
  totalMiles: number;
  totalDurationSec: number;
  avgMiles: number;
  pctMiles: number;
}

export interface SubtypeStat {
  subtype: string;
  workoutCount: number;
  totalMiles: number;
  totalDurationSec: number;
  pctMiles: number;
  pctWorkouts: number;
  avgPaceLabel: string;
  avgHr: number | null;
}

export interface TrainingTrendsResult {
  activity: string;
  selectedYear: number;
  currentYear: number;
  window: TrendsWindow;
  availableYears: number[];
  ytdCutoffLabel: string;
  ytdSeries: YtdSeriesMeta[];
  ytdPoints: YtdComparisonPoint[];
  paceHrTrend: PaceHrPoint[];
  heatmap: HeatmapSummary;
  dayOfWeek: DowStat[];
  subtypes: SubtypeStat[];
}

const VALID_PRESETS = new Set<DatePreset>([
  "30d",
  "90d",
  "ytd",
  "12m",
  "last_year",
  "all",
  "custom",
]);

const VALID_GROUP_BY = new Set<GroupByOption>([
  "week",
  "month",
  "year",
  "dow",
  "activity",
  "subtype",
  "course",
  "equipment",
  "person",
]);

const VALID_METRICS = new Set<MetricOption>([
  "miles",
  "hours",
  "workouts",
  "pace",
  "hr",
]);

const DOW_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_SHORT = [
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

export function getLocalTodayChicago(): string {
  return getLocalTodayIso();
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const idx = Number(m) - 1;
  return `${MONTH_SHORT[idx] ?? m} '${y.slice(2)}`;
}

function formatWeekLabel(isoMonday: string): string {
  const [y, m, d] = isoMonday.split("-");
  const idx = Number(m) - 1;
  return `${MONTH_SHORT[idx] ?? m} ${Number(d)} '${y.slice(2)}`;
}

function computePaceValue(
  activity: string,
  distanceM: number,
  durationSec: number
): number | null {
  if (!distanceM || !durationSec || distanceM <= 0 || durationSec <= 0) return null;
  if (activity === "Bike") {
    const miles = distanceM / MILE_METERS;
    const hours = durationSec / 3600;
    return Math.round((miles / hours) * 10) / 10;
  }
  if (activity === "Swim") {
    const yards = distanceM / YARD_METERS;
    return Math.round(durationSec / (yards / 100));
  }
  const miles = distanceM / MILE_METERS;
  return Math.round(durationSec / miles);
}

export function resolveReportFilters(raw: ReportFilterInput): ResolvedReportFilters {
  const today = getLocalTodayChicago();
  const curYear = Number(today.slice(0, 4));

  const rawPreset = raw.preset as DatePreset | undefined;
  let preset: DatePreset =
    rawPreset && VALID_PRESETS.has(rawPreset) ? rawPreset : "ytd";

  let from: string | null = null;
  let to: string | null = null;
  let dateRangeLabel = "";

  const validFrom = isValidIsoDate(raw.from) ? raw.from.trim() : null;
  const validTo = isValidIsoDate(raw.to) ? raw.to.trim() : null;

  if (preset === "custom" || (!rawPreset && (validFrom || validTo))) {
    preset = "custom";
    from = validFrom;
    to = validTo;
    if (from && to && from > to) {
      const tmp = from;
      from = to;
      to = tmp;
    }
    dateRangeLabel =
      from && to
        ? `${formatShortDate(from)} – ${formatShortDate(to)}`
        : from
          ? `Since ${formatShortDate(from)}`
          : to
            ? `Through ${formatShortDate(to)}`
            : "All Time";
  } else {
    switch (preset) {
      case "30d":
        from = addDaysIso(today, -29);
        to = today;
        dateRangeLabel = "Last 30 Days";
        break;
      case "90d":
        from = addDaysIso(today, -89);
        to = today;
        dateRangeLabel = "Last 90 Days";
        break;
      case "ytd":
        from = `${curYear}-01-01`;
        to = today;
        dateRangeLabel = `${curYear} YTD`;
        break;
      case "12m":
        from = addDaysIso(today, -364);
        to = today;
        dateRangeLabel = "Last 12 Months";
        break;
      case "last_year":
        from = `${curYear - 1}-01-01`;
        to = `${curYear - 1}-12-31`;
        dateRangeLabel = `${curYear - 1}`;
        break;
      case "all":
        from = null;
        to = null;
        dateRangeLabel = "All Time";
        break;
    }
  }

  const activity = raw.activity?.trim() || "Run";
  const subtype = raw.subtype?.trim() || "All";
  const courseId = isValidUuid(raw.courseId) ? raw.courseId.trim() : "";
  const equipmentId = isValidUuid(raw.equipmentId) ? raw.equipmentId.trim() : "";
  const personId = isValidUuid(raw.personId) ? raw.personId.trim() : "";

  const groupBy: GroupByOption =
    raw.groupBy && VALID_GROUP_BY.has(raw.groupBy as GroupByOption)
      ? (raw.groupBy as GroupByOption)
      : "week";

  const metric: MetricOption =
    raw.metric && VALID_METRICS.has(raw.metric as MetricOption)
      ? (raw.metric as MetricOption)
      : "miles";

  return {
    preset,
    from,
    to,
    dateRangeLabel,
    activity,
    subtype,
    courseId,
    equipmentId,
    personId,
    groupBy,
    metric,
  };
}

function buildWhereConditions(f: ResolvedReportFilters): SQL {
  const parts: SQL[] = [];

  if (f.from) {
    parts.push(sql`w.workout_date >= ${f.from}::date`);
  }
  if (f.to) {
    parts.push(sql`w.workout_date <= ${f.to}::date`);
  }
  if (f.activity && f.activity !== "All") {
    parts.push(sql`w.activity_type = ${f.activity}`);
  } else {
    parts.push(sql`w.activity_type <> 'Health'`);
  }
  if (f.subtype && f.subtype !== "All") {
    parts.push(sql`COALESCE(NULLIF(btrim(w.subtype), ''), 'Default') = ${f.subtype}`);
  }
  if (f.courseId) {
    parts.push(sql`w.course_id = ${f.courseId}::uuid`);
  }
  if (f.equipmentId) {
    parts.push(sql`w.equipment_id = ${f.equipmentId}::uuid`);
  }
  if (f.personId) {
    parts.push(
      sql`EXISTS (SELECT 1 FROM workout_people wp_f WHERE wp_f.workout_id = w.id AND wp_f.person_id = ${f.personId}::uuid)`
    );
  }

  if (parts.length === 0) return sql`TRUE`;
  return sql.join(parts, sql` AND `);
}

export async function getReportBuilderData(
  raw: ReportFilterInput
): Promise<ReportBuilderResult> {
  await requireViewer();
  await ensureLocalSchema();

  const filters = resolveReportFilters(raw);
  const whereSql = buildWhereConditions(filters);
  const paceActivity =
    filters.activity === "Bike" || filters.activity === "Swim"
      ? filters.activity
      : "Run";
  const paceUnitLabel =
    paceActivity === "Bike"
      ? "mph"
      : paceActivity === "Swim"
        ? "/100yd"
        : "/mi";

  // 1. Overall deduplicated KPI summary
  const summaryRes = await db.execute<{
    cnt: number;
    dist_m: number;
    dur_s: number;
    paced_m: number;
    paced_s: number;
    avg_hr: number | null;
    hr_cnt: number;
    max_dist_m: number;
    max_dur_s: number;
    first_date: string | null;
    last_date: string | null;
  }>(sql`
    SELECT
      COUNT(*)::int AS cnt,
      COALESCE(SUM(w.distance_m), 0) AS dist_m,
      COALESCE(SUM(w.duration_sec), 0) AS dur_s,
      COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.distance_m ELSE 0 END), 0) AS paced_m,
      COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END), 0) AS paced_s,
      CASE
        WHEN SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END) > 0
        THEN SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.avg_hr * w.duration_sec ELSE 0 END)
             / SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END)
        ELSE AVG(w.avg_hr) FILTER (WHERE w.avg_hr > 0)
      END AS avg_hr,
      COUNT(w.avg_hr) FILTER (WHERE w.avg_hr > 0)::int AS hr_cnt,
      COALESCE(MAX(w.distance_m), 0) AS max_dist_m,
      COALESCE(MAX(w.duration_sec), 0) AS max_dur_s,
      MIN(w.workout_date)::text AS first_date,
      MAX(w.workout_date)::text AS last_date
    FROM workouts w
    WHERE ${whereSql}
  `);

  const s = summaryRes.rows[0];
  const workoutCount = Number(s?.cnt ?? 0);
  const totalMiles = Number(s?.dist_m ?? 0) / MILE_METERS;
  const totalDurationSec = Number(s?.dur_s ?? 0);
  const pacedM = Number(s?.paced_m ?? 0);
  const pacedS = Number(s?.paced_s ?? 0);

  const summary: ReportSummary = {
    workoutCount,
    totalMiles,
    totalDurationSec,
    avgMilesPerWorkout: workoutCount > 0 ? totalMiles / workoutCount : 0,
    avgPaceValue: computePaceValue(paceActivity, pacedM, pacedS),
    avgPaceLabel: formatPace(paceActivity, pacedM, pacedS),
    paceUnitLabel,
    avgHr: s?.avg_hr != null ? Math.round(Number(s.avg_hr)) : null,
    hrCount: Number(s?.hr_cnt ?? 0),
    longestMiles: Number(s?.max_dist_m ?? 0) / MILE_METERS,
    longestDurationSec: Number(s?.max_dur_s ?? 0),
    firstDate: s?.first_date ?? null,
    lastDate: s?.last_date ?? null,
  };

  // 2. Grouped breakdown query
  type RawGroupRow = {
    grp_key: string;
    grp_label: string;
    cnt: number;
    dist_m: number;
    dur_s: number;
    paced_m: number;
    paced_s: number;
    avg_hr: number | null;
  };

  let rawRows: RawGroupRow[] = [];

  const aggSelect = sql`
    COUNT(w.id)::int AS cnt,
    COALESCE(SUM(w.distance_m), 0) AS dist_m,
    COALESCE(SUM(w.duration_sec), 0) AS dur_s,
    COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.distance_m ELSE 0 END), 0) AS paced_m,
    COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END), 0) AS paced_s,
    CASE
      WHEN SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END) > 0
      THEN SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.avg_hr * w.duration_sec ELSE 0 END)
           / SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END)
      ELSE AVG(w.avg_hr) FILTER (WHERE w.avg_hr > 0)
    END AS avg_hr
  `;

  if (filters.groupBy === "week") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        (w.workout_date - (EXTRACT(ISODOW FROM w.workout_date)::int - 1))::date::text AS grp_key,
        (w.workout_date - (EXTRACT(ISODOW FROM w.workout_date)::int - 1))::date::text AS grp_label,
        ${aggSelect}
      FROM workouts w
      WHERE ${whereSql}
      GROUP BY 1
      ORDER BY 1 ASC
    `);
    rawRows = res.rows;
  } else if (filters.groupBy === "month") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        to_char(w.workout_date, 'YYYY-MM') AS grp_key,
        to_char(w.workout_date, 'YYYY-MM') AS grp_label,
        ${aggSelect}
      FROM workouts w
      WHERE ${whereSql}
      GROUP BY 1
      ORDER BY 1 ASC
    `);
    rawRows = res.rows;
  } else if (filters.groupBy === "year") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        EXTRACT(YEAR FROM w.workout_date)::int::text AS grp_key,
        EXTRACT(YEAR FROM w.workout_date)::int::text AS grp_label,
        ${aggSelect}
      FROM workouts w
      WHERE ${whereSql}
      GROUP BY 1
      ORDER BY 1 ASC
    `);
    rawRows = res.rows;
  } else if (filters.groupBy === "dow") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        EXTRACT(ISODOW FROM w.workout_date)::int::text AS grp_key,
        EXTRACT(ISODOW FROM w.workout_date)::int::text AS grp_label,
        ${aggSelect}
      FROM workouts w
      WHERE ${whereSql}
      GROUP BY 1
      ORDER BY 1 ASC
    `);
    const byDow = new Map(res.rows.map((r) => [Number(r.grp_key), r]));
    rawRows = [1, 2, 3, 4, 5, 6, 7].map((d) => {
      const hit = byDow.get(d);
      return (
        hit ?? {
          grp_key: String(d),
          grp_label: String(d),
          cnt: 0,
          dist_m: 0,
          dur_s: 0,
          paced_m: 0,
          paced_s: 0,
          avg_hr: null,
        }
      );
    });
  } else if (filters.groupBy === "activity") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        w.activity_type AS grp_key,
        w.activity_type AS grp_label,
        ${aggSelect}
      FROM workouts w
      WHERE ${whereSql}
      GROUP BY w.activity_type
      ORDER BY dist_m DESC, cnt DESC
    `);
    rawRows = res.rows;
  } else if (filters.groupBy === "subtype") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        COALESCE(NULLIF(btrim(w.subtype), ''), 'Default') AS grp_key,
        COALESCE(NULLIF(btrim(w.subtype), ''), 'Default') AS grp_label,
        ${aggSelect}
      FROM workouts w
      WHERE ${whereSql}
      GROUP BY 1
      ORDER BY dist_m DESC, cnt DESC
    `);
    rawRows = res.rows;
  } else if (filters.groupBy === "course") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        COALESCE(c.id::text, '__none__') AS grp_key,
        COALESCE(c.name, 'No Course') AS grp_label,
        ${aggSelect}
      FROM workouts w
      LEFT JOIN courses c ON c.id = w.course_id
      WHERE ${whereSql}
      GROUP BY c.id, c.name
      ORDER BY dist_m DESC, cnt DESC
    `);
    rawRows = res.rows;
  } else if (filters.groupBy === "equipment") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        COALESCE(e.id::text, '__none__') AS grp_key,
        COALESCE(e.name, 'No Gear') AS grp_label,
        ${aggSelect}
      FROM workouts w
      LEFT JOIN equipment e ON e.id = w.equipment_id
      WHERE ${whereSql}
      GROUP BY e.id, e.name
      ORDER BY dist_m DESC, cnt DESC
    `);
    rawRows = res.rows;
  } else if (filters.groupBy === "person") {
    const res = await db.execute<RawGroupRow>(sql`
      SELECT
        p.id::text AS grp_key,
        p.name AS grp_label,
        ${aggSelect}
      FROM workouts w
      INNER JOIN workout_people wp ON wp.workout_id = w.id
      INNER JOIN people p ON p.id = wp.person_id
      WHERE ${whereSql}
      GROUP BY p.id, p.name
      ORDER BY dist_m DESC, cnt DESC
    `);
    rawRows = res.rows;
  }

  // Build drilldown links to /log or /calendar where meaningful
  function buildDrilldown(groupKey: string): string | null {
    const base = new URLSearchParams();
    if (filters.activity !== "All") base.set("activity", filters.activity);
    if (filters.courseId) base.set("courseId", filters.courseId);
    if (filters.equipmentId) base.set("equipmentId", filters.equipmentId);
    if (filters.personId) base.set("personId", filters.personId);

    if (filters.groupBy === "week") {
      const [y, m] = groupKey.split("-");
      return `/calendar?year=${Number(y)}&month=${Number(m)}`;
    }
    if (filters.groupBy === "month") {
      const [y, m] = groupKey.split("-");
      return `/calendar?year=${Number(y)}&month=${Number(m)}`;
    }
    if (filters.groupBy === "year") {
      base.set("year", groupKey);
      return `/log?${base.toString()}`;
    }
    if (filters.groupBy === "activity") {
      base.set("activity", groupKey);
      return `/log?${base.toString()}`;
    }
    if (filters.groupBy === "course" && groupKey !== "__none__") {
      base.set("courseId", groupKey);
      return `/log?${base.toString()}`;
    }
    if (filters.groupBy === "equipment" && groupKey !== "__none__") {
      base.set("equipmentId", groupKey);
      return `/log?${base.toString()}`;
    }
    if (filters.groupBy === "person") {
      base.set("personId", groupKey);
      return `/log?${base.toString()}`;
    }
    return null;
  }

  const totalDistForPct =
    filters.groupBy === "person"
      ? rawRows.reduce((acc, r) => acc + Number(r.dist_m) / MILE_METERS, 0)
      : totalMiles;
  const totalCntForPct =
    filters.groupBy === "person"
      ? rawRows.reduce((acc, r) => acc + Number(r.cnt), 0)
      : workoutCount;

  const rows: ReportGroupRow[] = rawRows.map((r) => {
    const cnt = Number(r.cnt);
    const miles = Number(r.dist_m) / MILE_METERS;
    const durSec = Number(r.dur_s);
    const pM = Number(r.paced_m);
    const pS = Number(r.paced_s);
    const rowActivity =
      filters.groupBy === "activity" ? r.grp_key : paceActivity;

    let label = r.grp_label;
    if (filters.groupBy === "week") {
      const endIso = addDaysIso(r.grp_key, 6);
      label = `${formatShortDate(r.grp_key)} – ${formatShortDate(endIso)}`;
    } else if (filters.groupBy === "month") {
      label = formatMonthLabel(r.grp_key);
    } else if (filters.groupBy === "dow") {
      label = DOW_LABELS[Number(r.grp_key) - 1] ?? r.grp_key;
    }

    return {
      key: r.grp_key,
      label,
      workoutCount: cnt,
      totalMiles: miles,
      totalDurationSec: durSec,
      avgMilesPerWorkout: cnt > 0 ? miles / cnt : 0,
      avgPaceValue: computePaceValue(rowActivity, pM, pS),
      avgPaceLabel: formatPace(rowActivity, pM, pS),
      avgHr: r.avg_hr != null ? Math.round(Number(r.avg_hr)) : null,
      pctDistance: totalDistForPct > 0 ? (miles / totalDistForPct) * 100 : 0,
      pctWorkouts: totalCntForPct > 0 ? (cnt / totalCntForPct) * 100 : 0,
      drilldownHref: buildDrilldown(r.grp_key),
    };
  });

  return {
    filters,
    summary,
    rows,
  };
}

export async function getFilteredWorkoutsForExport(raw: ReportFilterInput) {
  await requireOwner();
  await ensureLocalSchema();

  const filters = resolveReportFilters(raw);
  const whereSql = buildWhereConditions(filters);

  const res = await db.execute<{
    id: string;
    workout_date: string;
    activity_type: string;
    subtype: string | null;
    distance_m: number | null;
    display_distance: string | null;
    display_unit: string | null;
    duration_sec: number | null;
    avg_hr: number | null;
    max_hr: number | null;
    effort: number | null;
    quality: number | null;
    temp_f: string | null;
    course_name: string | null;
    equipment_name: string | null;
    people_names: string | null;
    notes: string | null;
  }>(sql`
    WITH filtered AS (
      SELECT w.*
      FROM workouts w
      WHERE ${whereSql}
    ),
    people_by_workout AS (
      SELECT
        wp.workout_id,
        string_agg(p.name, '; ' ORDER BY p.name) AS people_names
      FROM workout_people wp
      JOIN filtered f ON f.id = wp.workout_id
      JOIN people p ON p.id = wp.person_id
      GROUP BY wp.workout_id
    )
    SELECT
      w.id,
      w.workout_date::text AS workout_date,
      w.activity_type,
      w.subtype,
      w.distance_m,
      w.display_distance::text AS display_distance,
      w.display_unit,
      w.duration_sec,
      w.avg_hr,
      w.max_hr,
      w.effort,
      w.quality,
      w.temp_f::text AS temp_f,
      c.name AS course_name,
      e.name AS equipment_name,
      pbw.people_names,
      w.notes
    FROM filtered w
    LEFT JOIN courses c ON c.id = w.course_id
    LEFT JOIN equipment e ON e.id = w.equipment_id
    LEFT JOIN people_by_workout pbw ON pbw.workout_id = w.id
    ORDER BY w.workout_date DESC, w.started_at DESC NULLS LAST, w.created_at DESC
  `);

  return {
    filters,
    rows: res.rows,
  };
}

const YTD_PALETTE = [
  "#10b981", // Selected year (emerald)
  "#0f172a", // Prev year (slate-900)
  "#38bdf8", // 2 years ago (sky)
  "#f59e0b", // Peak year (amber)
  "#a78bfa", // Extra (violet)
];

function doyToShortLabel(doy: number): string {
  // Use a non-leap reference year (2025) for consistent Month/Day labels, handle 366 as Dec 31
  const safeDoy = Math.min(365, Math.max(1, doy));
  const d = new Date(Date.UTC(2025, 0, safeDoy));
  return `${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/**
 * Maps any (month, day) onto a non-leap 1..365 calendar day index (Feb 29 -> Feb 28 / day 59)
 * so Mar 1 through Dec 31 align identically across leap and non-leap years.
 */
function monthDayToNonLeapDoy(month: number, day: number): number {
  const safeDay = month === 2 && day === 29 ? 28 : day;
  const cur = Date.UTC(2025, month - 1, safeDay);
  const start = Date.UTC(2025, 0, 1);
  return Math.min(365, Math.max(1, Math.floor((cur - start) / 86400000) + 1));
}

function getDoyForIso(isoDate: string): number {
  const m = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));
  return monthDayToNonLeapDoy(m, day);
}

export async function getTrainingTrendsData(params: {
  activity?: string;
  year?: number;
  window?: string;
}): Promise<TrainingTrendsResult> {
  await requireViewer();
  await ensureLocalSchema();

  const today = getLocalTodayChicago();
  const currentYear = Number(today.slice(0, 4));
  const todayDoy = getDoyForIso(today);

  const activity = params.activity?.trim() || "Run";
  const window: TrendsWindow =
    params.window === "24m" || params.window === "all" ? params.window : "12m";

  const actCondition =
    activity === "All"
      ? sql`w.activity_type <> 'Health'`
      : sql`w.activity_type = ${activity}`;

  // Available years for this activity
  const yearsRes = await db.execute<{ yr: number; dist_m: number; cnt: number }>(sql`
    SELECT
      EXTRACT(YEAR FROM w.workout_date)::int AS yr,
      COALESCE(SUM(w.distance_m), 0) AS dist_m,
      COUNT(*)::int AS cnt
    FROM workouts w
    WHERE ${actCondition}
    GROUP BY 1
    ORDER BY 1 DESC
  `);

  const availableYears = yearsRes.rows.map((r) => Number(r.yr));
  if (!availableYears.includes(currentYear)) {
    availableYears.unshift(currentYear);
  }
  const selectedYear =
    params.year && availableYears.includes(params.year)
      ? params.year
      : currentYear;

  // Determine comparison years: selectedYear, selectedYear-1, selectedYear-2, + all-time peak year
  let peakYear: number | null = null;
  let peakDist = -1;
  for (const r of yearsRes.rows) {
    const dist = Number(r.dist_m);
    if (dist > peakDist) {
      peakDist = dist;
      peakYear = Number(r.yr);
    }
  }

  const compareYears: number[] = [selectedYear];
  for (const candidate of [selectedYear - 1, selectedYear - 2, peakYear]) {
    if (
      candidate != null &&
      !compareYears.includes(candidate) &&
      availableYears.includes(candidate)
    ) {
      compareYears.push(candidate);
    }
  }

  // Prepare date windows so all 5 trends queries execute concurrently
  const trendStartDate =
    window === "12m"
      ? addDaysIso(today, -365)
      : window === "24m"
        ? addDaysIso(today, -730)
        : null;

  const paceHrWhere = trendStartDate
    ? sql`${actCondition} AND w.workout_date >= ${trendStartDate}::date`
    : actCondition;

  const isTrailing52Weeks = selectedYear === currentYear;
  let heatmapStart: string;
  let heatmapEnd: string;

  if (isTrailing52Weeks) {
    const todayDate = new Date(`${today}T00:00:00Z`);
    const todayMonOffset = (todayDate.getUTCDay() + 6) % 7; // 0=Mon .. 6=Sun
    const endSunday = addDaysIso(today, 6 - todayMonOffset);
    heatmapEnd = endSunday;
    heatmapStart = addDaysIso(endSunday, -(52 * 7 - 1)); // exactly 52 Mon-Sun weeks
  } else {
    const jan1 = new Date(Date.UTC(selectedYear, 0, 1));
    const dec31 = new Date(Date.UTC(selectedYear, 11, 31));
    const startOff = (jan1.getUTCDay() + 6) % 7;
    const endOff = (dec31.getUTCDay() + 6) % 7;
    heatmapStart = addDaysIso(`${selectedYear}-01-01`, -startOff);
    heatmapEnd = addDaysIso(`${selectedYear}-12-31`, 6 - endOff);
  }

  const yearStart = `${selectedYear}-01-01`;
  const yearEnd = `${selectedYear}-12-31`;

  // Sargable year range predicate for YTD comparison
  const ytdDatePredicate = sql`(${sql.join(
    compareYears.map(
      (y) =>
        sql`(w.workout_date >= ${`${y}-01-01`}::date AND w.workout_date <= ${`${y}-12-31`}::date)`
    ),
    sql` OR `
  )})`;

  const [ytdRes, paceHrRes, heatRes, dowRes, subtypeRes] = await Promise.all([
    db.execute<{
      yr: number;
      mo: number;
      dy: number;
      dist_m: number;
      cnt: number;
    }>(sql`
      SELECT
        EXTRACT(YEAR FROM w.workout_date)::int AS yr,
        EXTRACT(MONTH FROM w.workout_date)::int AS mo,
        EXTRACT(DAY FROM w.workout_date)::int AS dy,
        COALESCE(SUM(w.distance_m), 0) AS dist_m,
        COUNT(*)::int AS cnt
      FROM workouts w
      WHERE ${actCondition}
        AND ${ytdDatePredicate}
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, 3
    `),
    db.execute<{
      ym: string;
      cnt: number;
      dist_m: number;
      dur_s: number;
      paced_m: number;
      paced_s: number;
      hr_cnt: number;
      avg_hr: number | null;
      ef_m: number;
      ef_beats: number;
    }>(sql`
      SELECT
        to_char(w.workout_date, 'YYYY-MM') AS ym,
        COUNT(*)::int AS cnt,
        COALESCE(SUM(w.distance_m), 0) AS dist_m,
        COALESCE(SUM(w.duration_sec), 0) AS dur_s,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.distance_m ELSE 0 END), 0) AS paced_m,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END), 0) AS paced_s,
        COUNT(w.avg_hr) FILTER (WHERE w.avg_hr > 0)::int AS hr_cnt,
        CASE
          WHEN SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END) > 0
          THEN SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.avg_hr * w.duration_sec ELSE 0 END)
               / SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END)
          ELSE AVG(w.avg_hr) FILTER (WHERE w.avg_hr > 0)
        END AS avg_hr,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 AND w.avg_hr > 0 THEN w.distance_m ELSE 0 END), 0) AS ef_m,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 AND w.avg_hr > 0 THEN (w.duration_sec / 60.0) * w.avg_hr ELSE 0 END), 0) AS ef_beats
      FROM workouts w
      WHERE ${paceHrWhere}
      GROUP BY 1
      ORDER BY 1 ASC
    `),
    db.execute<{
      d: string;
      cnt: number;
      dist_m: number;
      dur_s: number;
    }>(sql`
      SELECT
        w.workout_date::text AS d,
        COUNT(*)::int AS cnt,
        COALESCE(SUM(w.distance_m), 0) AS dist_m,
        COALESCE(SUM(w.duration_sec), 0) AS dur_s
      FROM workouts w
      WHERE ${actCondition}
        AND w.workout_date >= ${heatmapStart}::date
        AND w.workout_date <= ${heatmapEnd}::date
      GROUP BY 1
      ORDER BY 1 ASC
    `),
    db.execute<{
      isodow: number;
      cnt: number;
      dist_m: number;
      dur_s: number;
    }>(sql`
      SELECT
        EXTRACT(ISODOW FROM w.workout_date)::int AS isodow,
        COUNT(*)::int AS cnt,
        COALESCE(SUM(w.distance_m), 0) AS dist_m,
        COALESCE(SUM(w.duration_sec), 0) AS dur_s
      FROM workouts w
      WHERE ${actCondition}
        AND w.workout_date >= ${yearStart}::date
        AND w.workout_date <= ${yearEnd}::date
      GROUP BY 1
      ORDER BY 1 ASC
    `),
    db.execute<{
      subtype: string;
      cnt: number;
      dist_m: number;
      dur_s: number;
      paced_m: number;
      paced_s: number;
      avg_hr: number | null;
    }>(sql`
      SELECT
        COALESCE(NULLIF(btrim(w.subtype), ''), 'Default') AS subtype,
        COUNT(*)::int AS cnt,
        COALESCE(SUM(w.distance_m), 0) AS dist_m,
        COALESCE(SUM(w.duration_sec), 0) AS dur_s,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.distance_m ELSE 0 END), 0) AS paced_m,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END), 0) AS paced_s,
        CASE
          WHEN SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END) > 0
          THEN SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.avg_hr * w.duration_sec ELSE 0 END)
               / SUM(CASE WHEN w.avg_hr > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END)
          ELSE AVG(w.avg_hr) FILTER (WHERE w.avg_hr > 0)
        END AS avg_hr
      FROM workouts w
      WHERE ${actCondition}
        AND w.workout_date >= ${yearStart}::date
        AND w.workout_date <= ${yearEnd}::date
      GROUP BY 1
      ORDER BY dist_m DESC, cnt DESC
    `),
  ]);

  const dailyByYear = new Map<number, Map<number, number>>();
  const countByYear = new Map<number, number>();
  for (const y of compareYears) {
    dailyByYear.set(y, new Map());
    countByYear.set(y, 0);
  }
  for (const r of ytdRes.rows) {
    const yr = Number(r.yr);
    const doy = monthDayToNonLeapDoy(Number(r.mo), Number(r.dy));
    const map = dailyByYear.get(yr);
    if (map) {
      map.set(doy, (map.get(doy) ?? 0) + Number(r.dist_m) / MILE_METERS);
    }
    countByYear.set(yr, (countByYear.get(yr) ?? 0) + Number(r.cnt));
  }

  const cutoffDoy = selectedYear === currentYear ? Math.min(365, todayDoy) : 365;
  const ytdCutoffLabel =
    selectedYear === currentYear ? `Through ${doyToShortLabel(cutoffDoy)}` : "Full Year";

  // Build cumulative series (sample every 5 days + cutoffDoy + day 365 for crisp, fast Recharts rendering)
  const runningTotals = new Map<number, number>(compareYears.map((y) => [y, 0]));
  const ytdAtCutoff = new Map<number, number>(compareYears.map((y) => [y, 0]));
  const ytdPoints: YtdComparisonPoint[] = [];

  for (let doy = 1; doy <= 365; doy++) {
    for (const yr of compareYears) {
      const add = dailyByYear.get(yr)?.get(doy) ?? 0;
      const next = (runningTotals.get(yr) ?? 0) + add;
      runningTotals.set(yr, next);
      if (doy === cutoffDoy) {
        ytdAtCutoff.set(yr, next);
      }
    }

    const shouldSample =
      doy === 1 || doy % 5 === 0 || doy === cutoffDoy || doy === 365;
    if (shouldSample) {
      const values: Record<number, number | null> = {};
      for (const yr of compareYears) {
        if (yr === currentYear && doy > todayDoy) {
          values[yr] = null;
        } else {
          values[yr] = Math.round((runningTotals.get(yr) ?? 0) * 10) / 10;
        }
      }
      ytdPoints.push({
        doy,
        dateLabel: doyToShortLabel(doy),
        values,
      });
    }
  }

  const ytdSeries: YtdSeriesMeta[] = compareYears.map((yr, idx) => ({
    year: yr,
    color:
      yr === peakYear && idx > 0
        ? "#f59e0b"
        : YTD_PALETTE[idx % YTD_PALETTE.length],
    isSelected: yr === selectedYear,
    isPeak: yr === peakYear,
    ytdMiles: Math.round((ytdAtCutoff.get(yr) ?? 0) * 10) / 10,
    fullYearMiles: Math.round((runningTotals.get(yr) ?? 0) * 10) / 10,
    workoutCount: countByYear.get(yr) ?? 0,
  }));

  const paceActivity =
    activity === "Bike" || activity === "Swim" ? activity : "Run";

  const paceHrTrend: PaceHrPoint[] = paceHrRes.rows.map((r) => {
    const pM = Number(r.paced_m);
    const pS = Number(r.paced_s);
    const efM = Number(r.ef_m);
    const efBeats = Number(r.ef_beats);
    return {
      ym: r.ym,
      label: formatMonthLabel(r.ym),
      workoutCount: Number(r.cnt),
      miles: Math.round((Number(r.dist_m) / MILE_METERS) * 10) / 10,
      durationSec: Number(r.dur_s),
      paceSecPerMi: computePaceValue(paceActivity, pM, pS),
      paceLabel: formatPace(paceActivity, pM, pS),
      avgHr: r.avg_hr != null ? Math.round(Number(r.avg_hr)) : null,
      hrCount: Number(r.hr_cnt),
      efficiencyMetersPerBeat:
        efM > 0 && efBeats > 0 ? Math.round((efM / efBeats) * 100) / 100 : null,
    };
  });

  const heatMap = new Map(heatRes.rows.map((r) => [r.d, r]));
  const days: HeatmapDay[] = [];
  let maxDailyMiles = 0;
  let activeDays = 0;
  let totalEvalDays = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  let curIso = heatmapStart;
  while (curIso <= heatmapEnd) {
    const hit = heatMap.get(curIso);
    const miles = hit ? Number(hit.dist_m) / MILE_METERS : 0;
    const durationSec = hit ? Number(hit.dur_s) : 0;
    const count = hit ? Number(hit.cnt) : 0;
    const inTargetYear = isTrailing52Weeks
      ? curIso <= today
      : curIso.startsWith(`${selectedYear}-`);

    if (inTargetYear) {
      totalEvalDays++;
      if (count > 0) {
        activeDays++;
        runningStreak++;
        if (runningStreak > longestStreak) longestStreak = runningStreak;
      } else {
        runningStreak = 0;
      }
      if (miles > maxDailyMiles) maxDailyMiles = miles;
    }

    days.push({
      date: curIso,
      miles: Math.round(miles * 100) / 100,
      durationSec,
      count,
      inTargetYear,
    });
    curIso = addDaysIso(curIso, 1);
  }

  // Current streak ending today (or yesterday if no workout logged yet today)
  let currentStreak = 0;
  if (isTrailing52Weeks) {
    let checkIso = (heatMap.get(today)?.cnt ?? 0) > 0 ? today : addDaysIso(today, -1);
    while (checkIso >= heatmapStart && (heatMap.get(checkIso)?.cnt ?? 0) > 0) {
      currentStreak++;
      checkIso = addDaysIso(checkIso, -1);
    }
  }

  // Active weeks count
  const totalWeeks = Math.floor(days.length / 7);
  let activeWeeks = 0;
  for (let w = 0; w < totalWeeks; w++) {
    const slice = days.slice(w * 7, w * 7 + 7);
    if (slice.some((d) => d.inTargetYear && d.count > 0)) {
      activeWeeks++;
    }
  }

  const heatmap: HeatmapSummary = {
    startDate: heatmapStart,
    endDate: heatmapEnd,
    isTrailing52Weeks,
    days,
    activeDays,
    totalDays: totalEvalDays,
    avgDaysPerWeek:
      totalEvalDays > 0 ? Math.round((activeDays / (totalEvalDays / 7)) * 10) / 10 : 0,
    activeWeeks,
    totalWeeks,
    currentStreak,
    longestStreak,
    maxDailyMiles,
  };

  const dowByNum = new Map(dowRes.rows.map((r) => [Number(r.isodow), r]));
  const totalDowMiles = dowRes.rows.reduce(
    (acc, r) => acc + Number(r.dist_m) / MILE_METERS,
    0
  );

  const dayOfWeek: DowStat[] = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    const r = dowByNum.get(d);
    const cnt = Number(r?.cnt ?? 0);
    const miles = Number(r?.dist_m ?? 0) / MILE_METERS;
    return {
      isodow: d,
      label: DOW_LABELS[d - 1],
      workoutCount: cnt,
      totalMiles: Math.round(miles * 10) / 10,
      totalDurationSec: Number(r?.dur_s ?? 0),
      avgMiles: cnt > 0 ? Math.round((miles / cnt) * 100) / 100 : 0,
      pctMiles: totalDowMiles > 0 ? (miles / totalDowMiles) * 100 : 0,
    };
  });

  const totalSubMiles = subtypeRes.rows.reduce(
    (acc, r) => acc + Number(r.dist_m) / MILE_METERS,
    0
  );
  const totalSubCnt = subtypeRes.rows.reduce((acc, r) => acc + Number(r.cnt), 0);

  const subtypes: SubtypeStat[] = subtypeRes.rows.map((r) => {
    const cnt = Number(r.cnt);
    const miles = Number(r.dist_m) / MILE_METERS;
    return {
      subtype: r.subtype,
      workoutCount: cnt,
      totalMiles: Math.round(miles * 10) / 10,
      totalDurationSec: Number(r.dur_s),
      pctMiles: totalSubMiles > 0 ? (miles / totalSubMiles) * 100 : 0,
      pctWorkouts: totalSubCnt > 0 ? (cnt / totalSubCnt) * 100 : 0,
      avgPaceLabel: formatPace(paceActivity, Number(r.paced_m), Number(r.paced_s)),
      avgHr: r.avg_hr != null ? Math.round(Number(r.avg_hr)) : null,
    };
  });

  return {
    activity,
    selectedYear,
    currentYear,
    window,
    availableYears,
    ytdCutoffLabel,
    ytdSeries,
    ytdPoints,
    paceHrTrend,
    heatmap,
    dayOfWeek,
    subtypes,
  };
}

export async function getHealthTrendsData(
  rawWindow?: string
): Promise<HealthTrendsResult> {
  await requireOwner();
  await ensureLocalSchema();

  const window: HealthWindow =
    rawWindow === "90d" || rawWindow === "24m" || rawWindow === "all"
      ? rawWindow
      : "12m";
  const granularity: "week" | "month" =
    window === "90d" || window === "12m" ? "week" : "month";

  const today = getLocalTodayChicago();
  const startDate =
    window === "90d"
      ? addDaysIso(today, -89)
      : window === "12m"
        ? addDaysIso(today, -365)
        : window === "24m"
          ? addDaysIso(today, -730)
          : null;
  const recent30Start = addDaysIso(today, -29);

  const bucketExprHealth =
    granularity === "week"
      ? sql`(metric_date - (EXTRACT(ISODOW FROM metric_date)::int - 1))::date::text`
      : sql`to_char(metric_date, 'YYYY-MM')`;

  const bucketExprWorkouts =
    granularity === "week"
      ? sql`(workout_date - (EXTRACT(ISODOW FROM workout_date)::int - 1))::date::text`
      : sql`to_char(workout_date, 'YYYY-MM')`;

  const healthWhere = startDate ? sql`metric_date >= ${startDate}::date` : sql`TRUE`;
  const runWhere = startDate
    ? sql`activity_type = 'Run' AND workout_date >= ${startDate}::date`
    : sql`activity_type = 'Run'`;

  const [summaryAndLatestRes, healthBucketsRes, runBucketsRes] = await Promise.all([
    // Single-pass rollup for meta, 30d averages, latest non-null values/dates, and peak VO2
    db.execute<{
      cnt: number;
      min_d: string | null;
      max_d: string | null;
      r30_vo2: number | null;
      r30_rhr: number | null;
      r30_hrv: number | null;
      r30_slp: number | null;
      r30_hrr: number | null;
      r30_stp: number | null;
      r30_ae: number | null;
      vo2_val: number | null;
      vo2_dt: string | null;
      rhr_val: number | null;
      rhr_dt: string | null;
      hrv_val: number | null;
      hrv_dt: string | null;
      slp_val: number | null;
      slp_dt: string | null;
      hrr_val: number | null;
      hrr_dt: string | null;
      stp_val: number | null;
      stp_dt: string | null;
      pk_vo2: number | null;
      pk_dt: string | null;
    }>(sql`
      SELECT
        COUNT(*)::int AS cnt,
        MIN(metric_date)::text AS min_d,
        MAX(metric_date)::text AS max_d,
        AVG(vo2_max) FILTER (WHERE metric_date >= ${recent30Start}::date) AS r30_vo2,
        AVG(resting_hr) FILTER (WHERE metric_date >= ${recent30Start}::date) AS r30_rhr,
        AVG(hrv_sdnn_ms) FILTER (WHERE metric_date >= ${recent30Start}::date) AS r30_hrv,
        AVG(sleep_hours) FILTER (WHERE metric_date >= ${recent30Start}::date) AS r30_slp,
        AVG(hr_recovery_1min) FILTER (WHERE metric_date >= ${recent30Start}::date) AS r30_hrr,
        AVG(steps) FILTER (WHERE metric_date >= ${recent30Start}::date) AS r30_stp,
        AVG(active_energy_kcal) FILTER (WHERE metric_date >= ${recent30Start}::date) AS r30_ae,
        (ARRAY_AGG(vo2_max ORDER BY metric_date DESC) FILTER (WHERE vo2_max IS NOT NULL))[1] AS vo2_val,
        (ARRAY_AGG(metric_date::text ORDER BY metric_date DESC) FILTER (WHERE vo2_max IS NOT NULL))[1] AS vo2_dt,
        (ARRAY_AGG(resting_hr ORDER BY metric_date DESC) FILTER (WHERE resting_hr IS NOT NULL))[1] AS rhr_val,
        (ARRAY_AGG(metric_date::text ORDER BY metric_date DESC) FILTER (WHERE resting_hr IS NOT NULL))[1] AS rhr_dt,
        (ARRAY_AGG(hrv_sdnn_ms ORDER BY metric_date DESC) FILTER (WHERE hrv_sdnn_ms IS NOT NULL))[1] AS hrv_val,
        (ARRAY_AGG(metric_date::text ORDER BY metric_date DESC) FILTER (WHERE hrv_sdnn_ms IS NOT NULL))[1] AS hrv_dt,
        (ARRAY_AGG(sleep_hours ORDER BY metric_date DESC) FILTER (WHERE sleep_hours IS NOT NULL))[1] AS slp_val,
        (ARRAY_AGG(metric_date::text ORDER BY metric_date DESC) FILTER (WHERE sleep_hours IS NOT NULL))[1] AS slp_dt,
        (ARRAY_AGG(hr_recovery_1min ORDER BY metric_date DESC) FILTER (WHERE hr_recovery_1min IS NOT NULL))[1] AS hrr_val,
        (ARRAY_AGG(metric_date::text ORDER BY metric_date DESC) FILTER (WHERE hr_recovery_1min IS NOT NULL))[1] AS hrr_dt,
        (ARRAY_AGG(steps ORDER BY metric_date DESC) FILTER (WHERE steps IS NOT NULL))[1] AS stp_val,
        (ARRAY_AGG(metric_date::text ORDER BY metric_date DESC) FILTER (WHERE steps IS NOT NULL))[1] AS stp_dt,
        (ARRAY_AGG(vo2_max ORDER BY vo2_max DESC, metric_date DESC) FILTER (WHERE vo2_max IS NOT NULL))[1] AS pk_vo2,
        (ARRAY_AGG(metric_date::text ORDER BY vo2_max DESC, metric_date DESC) FILTER (WHERE vo2_max IS NOT NULL))[1] AS pk_dt
      FROM daily_health_metrics
    `),
    db.execute<{
      bkey: string;
      vo2: number | null;
      rhr: number | null;
      hrv: number | null;
      slp: number | null;
      hrr: number | null;
      wt: number | null;
      stp: number | null;
      ae: number | null;
    }>(sql`
      SELECT
        ${bucketExprHealth} AS bkey,
        AVG(vo2_max) AS vo2,
        AVG(resting_hr) AS rhr,
        AVG(hrv_sdnn_ms) AS hrv,
        AVG(sleep_hours) AS slp,
        AVG(hr_recovery_1min) AS hrr,
        AVG(wrist_temp_f) AS wt,
        AVG(steps) AS stp,
        AVG(active_energy_kcal) AS ae
      FROM daily_health_metrics
      WHERE ${healthWhere}
      GROUP BY 1
      ORDER BY 1 ASC
    `),
    db.execute<{ bkey: string; dist_m: number }>(sql`
      SELECT
        ${bucketExprWorkouts} AS bkey,
        COALESCE(SUM(distance_m), 0) AS dist_m
      FROM workouts
      WHERE ${runWhere}
      GROUP BY 1
    `),
  ]);

  const healthByKey = new Map(healthBucketsRes.rows.map((r) => [r.bkey, r]));
  const runByKey = new Map(
    runBucketsRes.rows.map((r) => [
      r.bkey,
      Math.round((Number(r.dist_m) / MILE_METERS) * 10) / 10,
    ])
  );

  // Union of health and run bucket keys within the health telemetry span so run-only weeks aren't dropped
  const allBucketKeys = new Set<string>(healthByKey.keys());
  const firstHealthKey = healthBucketsRes.rows[0]?.bkey;
  if (firstHealthKey) {
    for (const k of runByKey.keys()) {
      if (k >= firstHealthKey) {
        allBucketKeys.add(k);
      }
    }
  }
  const sortedKeys = Array.from(allBucketKeys).sort((a, b) => a.localeCompare(b));

  const buckets: HealthTrendBucket[] = sortedKeys.map((bkey) => {
    const r = healthByKey.get(bkey);
    return {
      key: bkey,
      label: granularity === "week" ? formatWeekLabel(bkey) : formatMonthLabel(bkey),
      vo2Max: r?.vo2 != null ? Math.round(Number(r.vo2) * 10) / 10 : null,
      restingHr: r?.rhr != null ? Math.round(Number(r.rhr) * 10) / 10 : null,
      hrvSdnnMs: r?.hrv != null ? Math.round(Number(r.hrv) * 10) / 10 : null,
      sleepHours: r?.slp != null ? Math.round(Number(r.slp) * 100) / 100 : null,
      hrRecovery1Min: r?.hrr != null ? Math.round(Number(r.hrr) * 10) / 10 : null,
      wristTempF: r?.wt != null ? Math.round(Number(r.wt) * 100) / 100 : null,
      steps: r?.stp != null ? Math.round(Number(r.stp)) : null,
      activeEnergyKcal: r?.ae != null ? Math.round(Number(r.ae)) : null,
      runMiles: runByKey.get(bkey) ?? 0,
    };
  });

  const s = summaryAndLatestRes.rows[0];

  return {
    window,
    granularity,
    totalDays: Number(s?.cnt ?? 0),
    dateRange: [s?.min_d ?? null, s?.max_d ?? null],
    latest: {
      vo2Max:
        s?.vo2_val != null && s?.vo2_dt
          ? { value: Math.round(Number(s.vo2_val) * 10) / 10, date: s.vo2_dt }
          : null,
      restingHr:
        s?.rhr_val != null && s?.rhr_dt
          ? { value: Math.round(Number(s.rhr_val)), date: s.rhr_dt }
          : null,
      hrvSdnnMs:
        s?.hrv_val != null && s?.hrv_dt
          ? { value: Math.round(Number(s.hrv_val) * 10) / 10, date: s.hrv_dt }
          : null,
      sleepHours:
        s?.slp_val != null && s?.slp_dt
          ? { value: Math.round(Number(s.slp_val) * 100) / 100, date: s.slp_dt }
          : null,
      hrRecovery1Min:
        s?.hrr_val != null && s?.hrr_dt
          ? { value: Math.round(Number(s.hrr_val)), date: s.hrr_dt }
          : null,
      steps:
        s?.stp_val != null && s?.stp_dt
          ? { value: Math.round(Number(s.stp_val)), date: s.stp_dt }
          : null,
    },
    recent30d: {
      vo2Max: s?.r30_vo2 != null ? Math.round(Number(s.r30_vo2) * 10) / 10 : null,
      restingHr: s?.r30_rhr != null ? Math.round(Number(s.r30_rhr) * 10) / 10 : null,
      hrvSdnnMs: s?.r30_hrv != null ? Math.round(Number(s.r30_hrv) * 10) / 10 : null,
      sleepHours: s?.r30_slp != null ? Math.round(Number(s.r30_slp) * 100) / 100 : null,
      hrRecovery1Min: s?.r30_hrr != null ? Math.round(Number(s.r30_hrr) * 10) / 10 : null,
      steps: s?.r30_stp != null ? Math.round(Number(s.r30_stp)) : null,
      activeEnergyKcal: s?.r30_ae != null ? Math.round(Number(s.r30_ae)) : null,
    },
    peakVo2Max:
      s?.pk_vo2 != null && s?.pk_dt
        ? { value: Math.round(Number(s.pk_vo2) * 10) / 10, date: s.pk_dt }
        : null,
    buckets,
  };
}
