import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { db, ensureLocalSchema } from "@/db";
import {
  bodyWeights,
  courses,
  dailyHealthMetrics,
  equipment,
  invitedUsers,
  people,
  raceResults,
  trainingPlanItems,
  trainingPlans,
  trainingPlanWeeks,
  workoutExercises,
  workoutIntervals,
  workoutPeople,
  workoutRoutes,
  workouts,
} from "@/db/schema";
import { requireOwner, requireViewer } from "@/lib/require-owner";
import {
  addDaysIso,
  formatShortDate,
  getLocalTodayIso,
  getLocalYearMonth,
  isValidUuid,
} from "@/lib/dates";
import { formatPace, MILE_METERS, YARD_METERS } from "@/lib/units";

function normalizePersonName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().toLowerCase();
}

export interface PersonRef {
  id: string;
  name: string;
}

export interface PersonSummary {
  id: string;
  name: string;
  notes: string | null;
  createdAt: string;
  workoutCount: number;
  totalMiles: number;
  totalDurationSec: number;
  firstWorkoutDate: string | null;
  lastWorkoutDate: string | null;
  activityTypes: string[];
}

export interface CourseSummary {
  id: string;
  name: string;
  surface: string | null;
  defaultDistanceM: number | null;
  hasGps: boolean;
  workoutCount: number;
  lastUsed: string | null;
  avgDistM: number | null;
  bestDurationSec: number | null;
}

export interface DashboardSummary {
  selectedYear: number;
  availableYears: number[];
  yearStats: {
    totalWorkouts: number;
    runMiles: number;
    runCount: number;
    runAvgPace: string;
    bikeMiles: number;
    bikeCount: number;
    swimYards: number;
    swimCount: number;
    weightsCount: number;
    walkMiles: number;
    totalDurationSec: number;
  };
  allTimeStats: {
    totalWorkouts: number;
    runMiles: number;
    runAvgPace: string;
    bikeMiles: number;
    firstDate: string | null;
    lastDate: string | null;
  };
  monthlyMiles: Array<{
    month: number;
    label: string;
    runMiles: number;
    avgPace: string;
    prevRunMiles: number;
    prevAvgPace: string;
    bikeMiles: number;
    workouts: number;
  }>;
  yearlyHistory: Array<{
    year: number;
    runMiles: number;
    avgPace: string;
    bikeMiles: number;
    workouts: number;
  }>;
  activityBreakdown: Array<{
    activityType: string;
    count: number;
    hours: number;
  }>;
  weightTrend: Array<{
    date: string;
    weightLbs: number;
  }>;
  activeGear: Array<{
    id: string;
    name: string;
    activityType: string;
    miles: number;
    avgPace: string | null;
    workoutCount: number;
    purchaseDate: string | null;
  }>;
  recentWorkouts: Array<{
    id: string;
    workoutDate: string;
    activityType: string;
    subtype: string | null;
    distanceM: number | null;
    displayDistance: string | null;
    displayUnit: string | null;
    durationSec: number | null;
    avgHr: number | null;
    courseName: string | null;
    equipmentName: string | null;
    notes: string | null;
  }>;
  personalRecords: Array<{
    label: string;
    workoutId: string;
    workoutDate: string;
    distanceM: number;
    durationSec: number;
    courseName: string | null;
  }>;
  rollingRunTotals: Array<{
    label: string;
    days: number;
    runCount: number;
    miles: number;
    durationSec: number;
    avgPace: string;
  }>;
  weeklyRunStats: Array<{
    weekStart: string;
    weekEnd: string;
    label: string;
    runCount: number;
    miles: number;
    durationSec: number;
    avgPace: string;
    isCurrentWeek: boolean;
  }>;
}

const MONTH_LABELS = [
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

export async function getAvailableYears(): Promise<number[]> {
  await requireViewer();
  await ensureLocalSchema();
  const res = await db.execute<{ yr: number }>(sql`
    SELECT DISTINCT EXTRACT(YEAR FROM workout_date)::int AS yr
    FROM workouts
    ORDER BY yr DESC
  `);
  const years = res.rows.map((r) => Number(r.yr)).filter((n) => Number.isFinite(n));
  const curYear = getLocalYearMonth().year;
  if (!years.includes(curYear)) years.unshift(curYear);
  return years;
}

export async function getDashboardData(requestedYear?: number): Promise<DashboardSummary> {
  const user = await requireViewer();
  await ensureLocalSchema();

  const { today, year: curYear } = getLocalYearMonth();

  // Step 1: Single yearly rollup query gives availableYears, yearlyHistory, and allTimeStats
  const yearlyRes = await db.execute<{
    yr: number;
    run_m: number;
    paced_run_m: number;
    paced_run_sec: number;
    bike_m: number;
    cnt: number;
    first_date: string | null;
    last_date: string | null;
  }>(sql`
    SELECT
      EXTRACT(YEAR FROM workout_date)::int AS yr,
      COALESCE(SUM(CASE WHEN activity_type = 'Run' THEN distance_m ELSE 0 END), 0) AS run_m,
      COALESCE(SUM(CASE WHEN activity_type = 'Run' AND distance_m > 0 AND duration_sec > 0 THEN distance_m ELSE 0 END), 0) AS paced_run_m,
      COALESCE(SUM(CASE WHEN activity_type = 'Run' AND distance_m > 0 AND duration_sec > 0 THEN duration_sec ELSE 0 END), 0) AS paced_run_sec,
      COALESCE(SUM(CASE WHEN activity_type = 'Bike' THEN distance_m ELSE 0 END), 0) AS bike_m,
      COUNT(*)::int AS cnt,
      MIN(workout_date)::text AS first_date,
      MAX(workout_date)::text AS last_date
    FROM workouts
    WHERE activity_type <> 'Health'
    GROUP BY yr
    ORDER BY yr ASC
  `);

  const availableYears = yearlyRes.rows
    .map((r) => Number(r.yr))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => b - a);
  if (!availableYears.includes(curYear)) availableYears.unshift(curYear);

  const selectedYear =
    requestedYear && availableYears.includes(requestedYear)
      ? requestedYear
      : availableYears[0] ?? curYear;
  const prevYear = selectedYear - 1;

  let totalWorkoutsAll = 0;
  let totalRunM = 0;
  let totalPacedRunM = 0;
  let totalPacedRunSec = 0;
  let totalBikeM = 0;
  let firstDateAll: string | null = null;
  let lastDateAll: string | null = null;

  const yearlyHistory = yearlyRes.rows.map((r) => {
    const cnt = Number(r.cnt);
    const runM = Number(r.run_m);
    const pacedM = Number(r.paced_run_m);
    const pacedS = Number(r.paced_run_sec);
    const bikeM = Number(r.bike_m);

    totalWorkoutsAll += cnt;
    totalRunM += runM;
    totalPacedRunM += pacedM;
    totalPacedRunSec += pacedS;
    totalBikeM += bikeM;
    if (r.first_date && (!firstDateAll || r.first_date < firstDateAll)) {
      firstDateAll = r.first_date;
    }
    if (r.last_date && (!lastDateAll || r.last_date > lastDateAll)) {
      lastDateAll = r.last_date;
    }

    return {
      year: Number(r.yr),
      runMiles: Math.round(runM / MILE_METERS),
      avgPace: formatPace("Run", pacedM, pacedS),
      bikeMiles: Math.round(bikeM / MILE_METERS),
      workouts: cnt,
    };
  });

  // Sargable date bounds for index-backed scans
  const yearStart = `${selectedYear}-01-01`;
  const yearEnd = `${selectedYear}-12-31`;
  const prevYearStart = `${prevYear}-01-01`;
  const weightCutoff = addDaysIso(today, -365);
  const rolling7Start = addDaysIso(today, -6);
  const rolling30Start = addDaysIso(today, -29);

  // Step 2: Execute all remaining independent dashboard queries concurrently
  const [
    yearRes,
    monthlyRes,
    activeGearRes,
    weightRes,
    recentRows,
    prRes,
    rollingRes,
    weeklyRunRes,
  ] = await Promise.all([
    db.execute<{
      activity_type: string;
      cnt: number;
      dist_m: number;
      dur_s: number;
      paced_dist_m: number;
      paced_dur_s: number;
    }>(sql`
      SELECT
        activity_type,
        COUNT(*)::int AS cnt,
        COALESCE(SUM(distance_m), 0) AS dist_m,
        COALESCE(SUM(duration_sec), 0) AS dur_s,
        COALESCE(SUM(CASE WHEN distance_m > 0 AND duration_sec > 0 THEN distance_m ELSE 0 END), 0) AS paced_dist_m,
        COALESCE(SUM(CASE WHEN distance_m > 0 AND duration_sec > 0 THEN duration_sec ELSE 0 END), 0) AS paced_dur_s
      FROM workouts
      WHERE workout_date >= ${yearStart}::date
        AND workout_date <= ${yearEnd}::date
        AND activity_type <> 'Health'
      GROUP BY activity_type
    `),
    db.execute<{
      yr: number;
      mo: number;
      run_m: number;
      paced_run_m: number;
      paced_run_sec: number;
      bike_m: number;
      cnt: number;
    }>(sql`
      SELECT
        EXTRACT(YEAR FROM workout_date)::int AS yr,
        EXTRACT(MONTH FROM workout_date)::int AS mo,
        COALESCE(SUM(CASE WHEN activity_type = 'Run' THEN distance_m ELSE 0 END), 0) AS run_m,
        COALESCE(SUM(CASE WHEN activity_type = 'Run' AND distance_m > 0 AND duration_sec > 0 THEN distance_m ELSE 0 END), 0) AS paced_run_m,
        COALESCE(SUM(CASE WHEN activity_type = 'Run' AND distance_m > 0 AND duration_sec > 0 THEN duration_sec ELSE 0 END), 0) AS paced_run_sec,
        COALESCE(SUM(CASE WHEN activity_type = 'Bike' THEN distance_m ELSE 0 END), 0) AS bike_m,
        COUNT(*)::int AS cnt
      FROM workouts
      WHERE workout_date >= ${prevYearStart}::date
        AND workout_date <= ${yearEnd}::date
        AND activity_type <> 'Health'
      GROUP BY yr, mo
    `),
    db.execute<{
      id: string;
      name: string;
      activity_type: string;
      purchase_date: string | null;
      total_m: number;
      paced_m: number;
      paced_sec: number;
      workout_cnt: number;
    }>(sql`
      SELECT
        e.id,
        e.name,
        e.activity_type,
        e.purchase_date::text AS purchase_date,
        e.initial_distance_m + COALESCE(SUM(w.distance_m), 0) AS total_m,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.distance_m ELSE 0 END), 0) AS paced_m,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END), 0) AS paced_sec,
        COUNT(w.id)::int AS workout_cnt
      FROM equipment e
      LEFT JOIN workouts w ON w.equipment_id = e.id
      WHERE e.retired = FALSE
      GROUP BY e.id
      ORDER BY e.activity_type ASC, total_m DESC
    `),
    user.isOwner
      ? db.execute<{
          measured_date: string;
          weight_lbs: string;
        }>(sql`
          SELECT measured_date::text AS measured_date, AVG(weight_lbs)::numeric(6,1)::text AS weight_lbs
          FROM body_weights
          WHERE measured_date >= ${weightCutoff}::date
          GROUP BY measured_date
          ORDER BY measured_date ASC
        `)
      : Promise.resolve({ rows: [] as Array<{ measured_date: string; weight_lbs: string }> }),
    db
      .select({
        id: workouts.id,
        workoutDate: workouts.workoutDate,
        activityType: workouts.activityType,
        subtype: workouts.subtype,
        distanceM: workouts.distanceM,
        displayDistance: workouts.displayDistance,
        displayUnit: workouts.displayUnit,
        durationSec: workouts.durationSec,
        avgHr: workouts.avgHr,
        courseName: courses.name,
        equipmentName: equipment.name,
        notes: workouts.notes,
      })
      .from(workouts)
      .leftJoin(courses, eq(workouts.courseId, courses.id))
      .leftJoin(equipment, eq(workouts.equipmentId, equipment.id))
      .orderBy(desc(workouts.workoutDate), desc(workouts.startedAt), desc(workouts.createdAt))
      .limit(10),
    db.execute<{
      ord: number;
      label: string;
      id: string;
      workout_date: string;
      distance_m: number;
      duration_sec: number;
      course_name: string | null;
    }>(sql`
      WITH buckets(ord, label, min_m, max_m) AS (
        VALUES
          (1, '5K', 4950::double precision, 5150::double precision),
          (2, '10K', 9900::double precision, 10250::double precision),
          (3, '10 Mile', 15950::double precision, 16250::double precision),
          (4, 'Half Marathon', 21000::double precision, 21350::double precision),
          (5, 'Marathon', 42050::double precision, 42650::double precision)
      )
      SELECT
        b.ord,
        b.label,
        best.id,
        best.workout_date,
        best.distance_m,
        best.duration_sec,
        best.course_name
      FROM buckets b
      CROSS JOIN LATERAL (
        SELECT
          w.id,
          w.workout_date::text AS workout_date,
          w.distance_m,
          w.duration_sec,
          c.name AS course_name
        FROM workouts w
        LEFT JOIN courses c ON c.id = w.course_id
        WHERE w.activity_type = 'Run'
          AND w.exclude_from_pr = FALSE
          AND w.distance_m BETWEEN b.min_m AND b.max_m
          AND w.duration_sec IS NOT NULL
          AND w.duration_sec > 0
        ORDER BY w.duration_sec ASC
        LIMIT 1
      ) best
      ORDER BY b.ord ASC
    `),
    db.execute<{
      cnt_7: number;
      dist_7: number;
      dur_7: number;
      paced_m_7: number;
      paced_s_7: number;
      cnt_30: number;
      dist_30: number;
      dur_30: number;
      paced_m_30: number;
      paced_s_30: number;
    }>(sql`
      SELECT
        COUNT(*) FILTER (WHERE workout_date >= ${rolling7Start}::date)::int AS cnt_7,
        COALESCE(SUM(distance_m) FILTER (WHERE workout_date >= ${rolling7Start}::date), 0) AS dist_7,
        COALESCE(SUM(duration_sec) FILTER (WHERE workout_date >= ${rolling7Start}::date), 0) AS dur_7,
        COALESCE(SUM(distance_m) FILTER (WHERE workout_date >= ${rolling7Start}::date AND distance_m > 0 AND duration_sec > 0), 0) AS paced_m_7,
        COALESCE(SUM(duration_sec) FILTER (WHERE workout_date >= ${rolling7Start}::date AND distance_m > 0 AND duration_sec > 0), 0) AS paced_s_7,
        COUNT(*)::int AS cnt_30,
        COALESCE(SUM(distance_m), 0) AS dist_30,
        COALESCE(SUM(duration_sec), 0) AS dur_30,
        COALESCE(SUM(CASE WHEN distance_m > 0 AND duration_sec > 0 THEN distance_m ELSE 0 END), 0) AS paced_m_30,
        COALESCE(SUM(CASE WHEN distance_m > 0 AND duration_sec > 0 THEN duration_sec ELSE 0 END), 0) AS paced_s_30
      FROM workouts
      WHERE activity_type = 'Run'
        AND workout_date >= ${rolling30Start}::date
        AND workout_date <= ${today}::date
    `),
    db.execute<{
      wk_start: string;
      wk_end: string;
      cnt: number;
      dist_m: number;
      dur_s: number;
      paced_m: number;
      paced_s: number;
    }>(sql`
      WITH cur_mon AS (
        SELECT (
          ${today}::date - (EXTRACT(ISODOW FROM ${today}::date)::int - 1)
        )::date AS mon_start
      ),
      wk_series AS (
        SELECT generate_series(
          (SELECT mon_start FROM cur_mon) - INTERVAL '5 weeks',
          (SELECT mon_start FROM cur_mon),
          INTERVAL '1 week'
        )::date AS wk_start
      )
      SELECT
        ws.wk_start::text AS wk_start,
        (ws.wk_start + 6)::text AS wk_end,
        COUNT(w.id)::int AS cnt,
        COALESCE(SUM(w.distance_m), 0) AS dist_m,
        COALESCE(SUM(w.duration_sec), 0) AS dur_s,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.distance_m ELSE 0 END), 0) AS paced_m,
        COALESCE(SUM(CASE WHEN w.distance_m > 0 AND w.duration_sec > 0 THEN w.duration_sec ELSE 0 END), 0) AS paced_s
      FROM wk_series ws
      LEFT JOIN workouts w
        ON w.activity_type = 'Run'
       AND w.workout_date >= ws.wk_start
       AND w.workout_date <= ws.wk_start + 6
      GROUP BY ws.wk_start
      ORDER BY ws.wk_start DESC
    `),
  ]);

  const yearStats = {
    totalWorkouts: 0,
    runMiles: 0,
    runCount: 0,
    runAvgPace: "—",
    bikeMiles: 0,
    bikeCount: 0,
    swimYards: 0,
    swimCount: 0,
    weightsCount: 0,
    walkMiles: 0,
    totalDurationSec: 0,
  };
  const activityBreakdown: DashboardSummary["activityBreakdown"] = [];

  for (const row of yearRes.rows) {
    const cnt = Number(row.cnt);
    const distM = Number(row.dist_m);
    const durS = Number(row.dur_s);
    yearStats.totalWorkouts += cnt;
    yearStats.totalDurationSec += durS;
    activityBreakdown.push({
      activityType: row.activity_type,
      count: cnt,
      hours: Math.round((durS / 3600) * 10) / 10,
    });
    if (row.activity_type === "Run") {
      yearStats.runMiles = distM / MILE_METERS;
      yearStats.runCount = cnt;
      yearStats.runAvgPace = formatPace(
        "Run",
        Number(row.paced_dist_m),
        Number(row.paced_dur_s)
      );
    } else if (row.activity_type === "Bike") {
      yearStats.bikeMiles = distM / MILE_METERS;
      yearStats.bikeCount = cnt;
    } else if (row.activity_type === "Swim") {
      yearStats.swimYards = distM / YARD_METERS;
      yearStats.swimCount = cnt;
    } else if (row.activity_type === "Weights") {
      yearStats.weightsCount = cnt;
    } else if (row.activity_type === "Walk") {
      yearStats.walkMiles = distM / MILE_METERS;
    }
  }
  activityBreakdown.sort((a, b) => b.count - a.count);

  const monthlyMiles = MONTH_LABELS.map((label, idx) => ({
    month: idx + 1,
    label,
    runMiles: 0,
    avgPace: "—",
    prevRunMiles: 0,
    prevAvgPace: "—",
    bikeMiles: 0,
    workouts: 0,
  }));

  for (const row of monthlyRes.rows) {
    const mIdx = Number(row.mo) - 1;
    if (mIdx < 0 || mIdx > 11) continue;
    const paceStr = formatPace(
      "Run",
      Number(row.paced_run_m),
      Number(row.paced_run_sec)
    );
    if (Number(row.yr) === selectedYear) {
      monthlyMiles[mIdx].runMiles = Math.round((Number(row.run_m) / MILE_METERS) * 10) / 10;
      monthlyMiles[mIdx].avgPace = paceStr;
      monthlyMiles[mIdx].bikeMiles = Math.round((Number(row.bike_m) / MILE_METERS) * 10) / 10;
      monthlyMiles[mIdx].workouts = Number(row.cnt);
    } else if (Number(row.yr) === prevYear) {
      monthlyMiles[mIdx].prevRunMiles = Math.round((Number(row.run_m) / MILE_METERS) * 10) / 10;
      monthlyMiles[mIdx].prevAvgPace = paceStr;
    }
  }

  const activeGear = activeGearRes.rows.map((r) => ({
    id: r.id,
    name: r.name,
    activityType: r.activity_type,
    miles: Math.round((Number(r.total_m) / MILE_METERS) * 10) / 10,
    avgPace:
      r.activity_type === "Run"
        ? formatPace("Run", Number(r.paced_m), Number(r.paced_sec))
        : null,
    workoutCount: Number(r.workout_cnt),
    purchaseDate: r.purchase_date,
  }));

  const weightTrend = weightRes.rows.map((r) => ({
    date: r.measured_date,
    weightLbs: Number(r.weight_lbs),
  }));

  const personalRecords: DashboardSummary["personalRecords"] = prRes.rows.map((best) => ({
    label: best.label,
    workoutId: best.id,
    workoutDate: best.workout_date,
    distanceM: Number(best.distance_m),
    durationSec: Number(best.duration_sec),
    courseName: best.course_name,
  }));

  const rr = rollingRes.rows[0];
  const rollingRunTotals: DashboardSummary["rollingRunTotals"] = [
    {
      label: "Last 7 days",
      days: 7,
      runCount: Number(rr?.cnt_7 ?? 0),
      miles: Number(rr?.dist_7 ?? 0) / MILE_METERS,
      durationSec: Number(rr?.dur_7 ?? 0),
      avgPace: formatPace("Run", Number(rr?.paced_m_7 ?? 0), Number(rr?.paced_s_7 ?? 0)),
    },
    {
      label: "Last 30 days",
      days: 30,
      runCount: Number(rr?.cnt_30 ?? 0),
      miles: Number(rr?.dist_30 ?? 0) / MILE_METERS,
      durationSec: Number(rr?.dur_30 ?? 0),
      avgPace: formatPace("Run", Number(rr?.paced_m_30 ?? 0), Number(rr?.paced_s_30 ?? 0)),
    },
  ];

  const weeklyRunStats: DashboardSummary["weeklyRunStats"] = weeklyRunRes.rows.map(
    (row, idx) => ({
      weekStart: row.wk_start,
      weekEnd: row.wk_end,
      label: `${formatShortDate(row.wk_start)} – ${formatShortDate(row.wk_end)}`,
      runCount: Number(row.cnt),
      miles: Number(row.dist_m) / MILE_METERS,
      durationSec: Number(row.dur_s),
      avgPace: formatPace("Run", Number(row.paced_m), Number(row.paced_s)),
      isCurrentWeek: idx === 0,
    })
  );

  return {
    selectedYear,
    availableYears,
    yearStats,
    allTimeStats: {
      totalWorkouts: totalWorkoutsAll,
      runMiles: totalRunM / MILE_METERS,
      runAvgPace: formatPace("Run", totalPacedRunM, totalPacedRunSec),
      bikeMiles: totalBikeM / MILE_METERS,
      firstDate: firstDateAll,
      lastDate: lastDateAll,
    },
    monthlyMiles,
    yearlyHistory,
    activityBreakdown,
    weightTrend,
    activeGear,
    recentWorkouts: recentRows,
    personalRecords,
    rollingRunTotals,
    weeklyRunStats,
  };
}

export async function getCalendarMonth(year: number, month: number) {
  await requireViewer();
  await ensureLocalSchema();

  // Month is 1-12; fetch full padded grid from Monday of first week to Sunday of last week
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const lastOfMonth = new Date(Date.UTC(year, month, 0));

  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7; // 0=Mon .. 6=Sun
  const endOffset = (lastOfMonth.getUTCDay() + 6) % 7;

  const gridStart = new Date(firstOfMonth);
  gridStart.setUTCDate(firstOfMonth.getUTCDate() - startOffset);

  const gridEnd = new Date(lastOfMonth);
  gridEnd.setUTCDate(lastOfMonth.getUTCDate() + (6 - endOffset));

  const startStr = gridStart.toISOString().slice(0, 10);
  const endStr = gridEnd.toISOString().slice(0, 10);

  const rows = await db
    .select({
      id: workouts.id,
      workoutDate: workouts.workoutDate,
      activityType: workouts.activityType,
      subtype: workouts.subtype,
      distanceM: workouts.distanceM,
      displayDistance: workouts.displayDistance,
      displayUnit: workouts.displayUnit,
      durationSec: workouts.durationSec,
      avgHr: workouts.avgHr,
      courseName: courses.name,
      equipmentName: equipment.name,
      notes: workouts.notes,
    })
    .from(workouts)
    .leftJoin(courses, eq(workouts.courseId, courses.id))
    .leftJoin(equipment, eq(workouts.equipmentId, equipment.id))
    .where(and(gte(workouts.workoutDate, startStr), lte(workouts.workoutDate, endStr)))
    .orderBy(workouts.workoutDate, workouts.startedAt);

  return {
    year,
    month,
    gridStart: startStr,
    gridEnd: endStr,
    workouts: rows,
  };
}

export async function getWorkoutsList(filters: {
  activity?: string;
  year?: number;
  search?: string;
  equipmentId?: string;
  courseId?: string;
  personId?: string;
  companion?: string;
  page?: number;
  pageSize?: number;
}) {
  const user = await requireViewer();
  await ensureLocalSchema();

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize ?? 30));
  const offset = (page - 1) * pageSize;

  const conditions = [];
  if (filters.activity && filters.activity !== "All") {
    conditions.push(eq(workouts.activityType, filters.activity));
  }
  if (filters.year) {
    conditions.push(
      and(
        gte(workouts.workoutDate, `${filters.year}-01-01`),
        lte(workouts.workoutDate, `${filters.year}-12-31`)
      )
    );
  }
  if (filters.equipmentId?.trim()) {
    const eid = filters.equipmentId.trim();
    if (isValidUuid(eid)) {
      conditions.push(eq(workouts.equipmentId, eid));
    } else {
      conditions.push(sql`FALSE`);
    }
  }
  if (filters.courseId?.trim()) {
    const cid = filters.courseId.trim();
    if (isValidUuid(cid)) {
      conditions.push(eq(workouts.courseId, cid));
    } else {
      conditions.push(sql`FALSE`);
    }
  }
  if (filters.personId?.trim()) {
    const pid = filters.personId.trim();
    if (isValidUuid(pid)) {
      conditions.push(
        sql`EXISTS (SELECT 1 FROM workout_people wp WHERE wp.workout_id = ${workouts.id} AND wp.person_id = ${pid}::uuid)`
      );
    } else {
      conditions.push(sql`FALSE`);
    }
  } else if (filters.companion?.trim()) {
    const norm = normalizePersonName(filters.companion);
    conditions.push(
      sql`EXISTS (SELECT 1 FROM workout_people wp JOIN people p ON p.id = wp.person_id WHERE wp.workout_id = ${workouts.id} AND p.normalized_name = ${norm})`
    );
  }
  if (filters.search?.trim()) {
    const pattern = `%${filters.search.trim()}%`;
    conditions.push(
      or(
        ilike(workouts.notes, pattern),
        ilike(workouts.subtype, pattern),
        ilike(courses.name, pattern),
        ilike(equipment.name, pattern),
        ilike(workouts.intervalGroupName, pattern),
        sql`EXISTS (SELECT 1 FROM workout_people wp JOIN people p ON p.id = wp.person_id WHERE wp.workout_id = ${workouts.id} AND p.name ILIKE ${pattern})`
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(workouts)
    .leftJoin(courses, eq(workouts.courseId, courses.id))
    .leftJoin(equipment, eq(workouts.equipmentId, equipment.id))
    .where(whereClause);

  const rawItems = await db
    .select({
      id: workouts.id,
      workoutDate: workouts.workoutDate,
      activityType: workouts.activityType,
      subtype: workouts.subtype,
      distanceM: workouts.distanceM,
      displayDistance: workouts.displayDistance,
      displayUnit: workouts.displayUnit,
      durationSec: workouts.durationSec,
      avgHr: workouts.avgHr,
      maxHr: workouts.maxHr,
      courseId: workouts.courseId,
      courseName: courses.name,
      equipmentId: workouts.equipmentId,
      equipmentName: equipment.name,
      notes: workouts.notes,
      intervalGroupName: workouts.intervalGroupName,
      weightLbs: bodyWeights.weightLbs,
    })
    .from(workouts)
    .leftJoin(courses, eq(workouts.courseId, courses.id))
    .leftJoin(equipment, eq(workouts.equipmentId, equipment.id))
    .leftJoin(bodyWeights, eq(bodyWeights.workoutId, workouts.id))
    .where(whereClause)
    .orderBy(desc(workouts.workoutDate), desc(workouts.startedAt), desc(workouts.createdAt))
    .limit(pageSize)
    .offset(offset);

  const peopleByWorkout = new Map<string, PersonRef[]>();
  if (rawItems.length > 0) {
    const workoutIds = rawItems.map((w) => w.id);
    const linkedPeople = await db
      .select({
        workoutId: workoutPeople.workoutId,
        id: people.id,
        name: people.name,
      })
      .from(workoutPeople)
      .innerJoin(people, eq(workoutPeople.personId, people.id))
      .where(inArray(workoutPeople.workoutId, workoutIds))
      .orderBy(asc(people.name));

    for (const lp of linkedPeople) {
      const list = peopleByWorkout.get(lp.workoutId) ?? [];
      list.push({ id: lp.id, name: lp.name });
      peopleByWorkout.set(lp.workoutId, list);
    }
  }

  const items = rawItems.map((w) => ({
    ...w,
    weightLbs: user.isOwner ? w.weightLbs : null,
    companions: peopleByWorkout.get(w.id) ?? [],
  }));

  return {
    items,
    total: Number(countRow?.count ?? 0),
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(Number(countRow?.count ?? 0) / pageSize)),
  };
}

export async function getWorkoutDetail(id: string) {
  const user = await requireViewer();
  await ensureLocalSchema();

  if (!isValidUuid(id)) return null;

  const [row] = await db
    .select({
      workout: workouts,
      course: courses,
      equipment: equipment,
      race: raceResults,
      weight: bodyWeights,
    })
    .from(workouts)
    .leftJoin(courses, eq(workouts.courseId, courses.id))
    .leftJoin(equipment, eq(workouts.equipmentId, equipment.id))
    .leftJoin(raceResults, eq(raceResults.workoutId, workouts.id))
    .leftJoin(bodyWeights, eq(bodyWeights.workoutId, workouts.id))
    .where(eq(workouts.id, id))
    .limit(1);

  if (!row) return null;

  const [intervals, exercises, companions, routeRows] = await Promise.all([
    db
      .select()
      .from(workoutIntervals)
      .where(eq(workoutIntervals.workoutId, id))
      .orderBy(workoutIntervals.seqOrder),
    db
      .select()
      .from(workoutExercises)
      .where(eq(workoutExercises.workoutId, id))
      .orderBy(workoutExercises.seqOrder),
    db
      .select({
        id: people.id,
        name: people.name,
      })
      .from(workoutPeople)
      .innerJoin(people, eq(workoutPeople.personId, people.id))
      .where(eq(workoutPeople.workoutId, id))
      .orderBy(asc(people.name)),
    db
      .select()
      .from(workoutRoutes)
      .where(eq(workoutRoutes.workoutId, id))
      .limit(1),
  ]);

  return {
    ...row,
    weight: user.isOwner ? row.weight : null,
    intervals,
    exercises,
    companions,
    route: routeRows[0] ?? null,
  };
}

export interface HeatmapRouteItem {
  workoutId: string;
  workoutDate: string;
  activityType: string;
  distanceM: number | null;
  durationSec: number | null;
  courseName: string | null;
  polyline: string;
  elevationGainFt: number | null;
  startLat: number;
  startLng: number;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export async function getHeatmapRoutes(): Promise<HeatmapRouteItem[]> {
  await requireViewer();
  await ensureLocalSchema();

  const rows = await db
    .select({
      workoutId: workoutRoutes.workoutId,
      workoutDate: workouts.workoutDate,
      activityType: workouts.activityType,
      distanceM: workouts.distanceM,
      durationSec: workouts.durationSec,
      courseName: courses.name,
      polyline: workoutRoutes.polyline,
      elevationGainFt: workoutRoutes.elevationGainFt,
      startLat: workoutRoutes.startLat,
      startLng: workoutRoutes.startLng,
      minLat: workoutRoutes.minLat,
      maxLat: workoutRoutes.maxLat,
      minLng: workoutRoutes.minLng,
      maxLng: workoutRoutes.maxLng,
    })
    .from(workoutRoutes)
    .innerJoin(workouts, eq(workouts.id, workoutRoutes.workoutId))
    .leftJoin(courses, eq(courses.id, workouts.courseId))
    .orderBy(desc(workouts.workoutDate));

  return rows;
}

export async function getEquipmentList() {
  await requireViewer();
  await ensureLocalSchema();

  const res = await db.execute<{
    id: string;
    activity_type: string;
    name: string;
    make: string | null;
    model: string | null;
    serial: string | null;
    purchase_date: string | null;
    price_usd: string | null;
    size: string | null;
    initial_distance_m: number;
    retired: boolean;
    notes: string | null;
    logged_m: number;
    workout_count: number;
    last_used: string | null;
  }>(sql`
    SELECT
      e.id,
      e.activity_type,
      e.name,
      e.make,
      e.model,
      e.serial,
      e.purchase_date::text AS purchase_date,
      e.price_usd::text AS price_usd,
      e.size,
      e.initial_distance_m,
      e.retired,
      e.notes,
      COALESCE(SUM(w.distance_m), 0) AS logged_m,
      COUNT(w.id)::int AS workout_count,
      MAX(w.workout_date)::text AS last_used
    FROM equipment e
    LEFT JOIN workouts w ON w.equipment_id = e.id
    GROUP BY e.id
    ORDER BY e.retired ASC, last_used DESC NULLS LAST, e.purchase_date DESC NULLS LAST
  `);

  return res.rows.map((r) => {
    const totalM = Number(r.initial_distance_m) + Number(r.logged_m);
    const totalMiles = totalM / MILE_METERS;
    const price = r.price_usd ? Number(r.price_usd) : null;
    return {
      id: r.id,
      activityType: r.activity_type,
      name: r.name,
      make: r.make,
      model: r.model,
      serial: r.serial,
      purchaseDate: r.purchase_date,
      priceUsd: price,
      size: r.size,
      initialMiles: Number(r.initial_distance_m) / MILE_METERS,
      totalMiles,
      costPerMile: price && totalMiles > 0 ? price / totalMiles : null,
      retired: Boolean(r.retired),
      notes: r.notes,
      workoutCount: Number(r.workout_count),
      lastUsed: r.last_used,
    };
  });
}

export async function getCoursesList(search?: string): Promise<CourseSummary[]> {
  await requireViewer();
  await ensureLocalSchema();

  const pattern = search?.trim() ? `%${search.trim()}%` : null;
  const res = await db.execute<{
    id: string;
    name: string;
    surface: string | null;
    default_distance_m: number | null;
    has_gps: boolean;
    workout_count: number;
    last_used: string | null;
    avg_dist_m: number | null;
    best_duration_sec: number | null;
  }>(sql`
    SELECT
      c.id,
      c.name,
      c.surface,
      c.default_distance_m,
      (c.route_geojson IS NOT NULL) AS has_gps,
      COUNT(w.id)::int AS workout_count,
      MAX(w.workout_date)::text AS last_used,
      AVG(w.distance_m) AS avg_dist_m,
      MIN(w.duration_sec) FILTER (WHERE w.duration_sec > 0) AS best_duration_sec
    FROM courses c
    LEFT JOIN workouts w ON w.course_id = c.id
    WHERE (${pattern}::text IS NULL OR c.name ILIKE ${pattern})
    GROUP BY c.id
    ORDER BY workout_count DESC, lower(c.name) ASC
  `);

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    surface: r.surface,
    defaultDistanceM: r.default_distance_m ? Number(r.default_distance_m) : null,
    hasGps: Boolean(r.has_gps),
    workoutCount: Number(r.workout_count),
    lastUsed: r.last_used,
    avgDistM: r.avg_dist_m ? Number(r.avg_dist_m) : null,
    bestDurationSec: r.best_duration_sec ? Number(r.best_duration_sec) : null,
  }));
}

export async function getFormOptions() {
  await requireViewer();
  await ensureLocalSchema();

  const [gearList, courseList, peopleList] = await Promise.all([
    db
      .select({
        id: equipment.id,
        name: equipment.name,
        activityType: equipment.activityType,
        retired: equipment.retired,
      })
      .from(equipment)
      .orderBy(equipment.retired, equipment.name),
    db.execute<{
      id: string;
      name: string;
      cnt: number;
    }>(sql`
      SELECT c.id, c.name, COUNT(w.id)::int AS cnt
      FROM courses c
      LEFT JOIN workouts w ON w.course_id = c.id
      GROUP BY c.id
      ORDER BY cnt DESC, c.name ASC
    `),
    db.execute<{ id: string; name: string; cnt: number }>(sql`
      SELECT p.id, p.name, COUNT(wp.workout_id)::int AS cnt
      FROM people p
      LEFT JOIN workout_people wp ON wp.person_id = p.id
      GROUP BY p.id
      ORDER BY cnt DESC, lower(p.name) ASC
    `),
  ]);

  return {
    equipment: gearList,
    courses: courseList.rows.map((r) => ({
      id: r.id,
      name: r.name,
      count: Number(r.cnt),
    })),
    companions: peopleList.rows.map((r) => ({
      id: r.id,
      name: r.name,
      count: Number(r.cnt),
    })),
  };
}

export async function getCompanionsList(): Promise<
  Array<{ id: string; name: string; count: number }>
> {
  await requireViewer();
  await ensureLocalSchema();

  const res = await db.execute<{ id: string; name: string; cnt: number }>(sql`
    SELECT p.id, p.name, COUNT(wp.workout_id)::int AS cnt
    FROM people p
    LEFT JOIN workout_people wp ON wp.person_id = p.id
    GROUP BY p.id
    ORDER BY cnt DESC, lower(p.name) ASC
  `);

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    count: Number(r.cnt),
  }));
}

export async function getPeopleList(): Promise<PersonSummary[]> {
  await requireViewer();
  await ensureLocalSchema();

  const res = await db.execute<{
    id: string;
    name: string;
    notes: string | null;
    created_at: string;
    workout_count: number;
    total_distance_m: number;
    total_duration_sec: number;
    first_workout_date: string | null;
    last_workout_date: string | null;
    activity_types: string | null;
  }>(sql`
    SELECT
      p.id,
      p.name,
      p.notes,
      p.created_at::text AS created_at,
      COUNT(w.id)::int AS workout_count,
      COALESCE(SUM(w.distance_m), 0) AS total_distance_m,
      COALESCE(SUM(w.duration_sec), 0) AS total_duration_sec,
      MIN(w.workout_date)::text AS first_workout_date,
      MAX(w.workout_date)::text AS last_workout_date,
      string_agg(DISTINCT w.activity_type, ',' ORDER BY w.activity_type) AS activity_types
    FROM people p
    LEFT JOIN workout_people wp ON wp.person_id = p.id
    LEFT JOIN workouts w ON w.id = wp.workout_id
    GROUP BY p.id
    ORDER BY workout_count DESC, last_workout_date DESC NULLS LAST, lower(p.name) ASC
  `);

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    notes: r.notes,
    createdAt: r.created_at,
    workoutCount: Number(r.workout_count),
    totalMiles: Number(r.total_distance_m) / MILE_METERS,
    totalDurationSec: Number(r.total_duration_sec),
    firstWorkoutDate: r.first_workout_date,
    lastWorkoutDate: r.last_workout_date,
    activityTypes: r.activity_types ? r.activity_types.split(",").filter(Boolean) : [],
  }));
}

export async function getRacesList() {
  await requireViewer();
  await ensureLocalSchema();

  const res = await db
    .select({
      id: workouts.id,
      workoutDate: workouts.workoutDate,
      activityType: workouts.activityType,
      distanceM: workouts.distanceM,
      displayDistance: workouts.displayDistance,
      displayUnit: workouts.displayUnit,
      durationSec: workouts.durationSec,
      avgHr: workouts.avgHr,
      courseName: courses.name,
      notes: workouts.notes,
      fieldPlacement: raceResults.fieldPlacement,
      fieldSize: raceResults.fieldSize,
      genderPlacement: raceResults.genderPlacement,
      genderSize: raceResults.genderSize,
      groupPlacement: raceResults.groupPlacement,
      groupSize: raceResults.groupSize,
    })
    .from(workouts)
    .leftJoin(courses, eq(workouts.courseId, courses.id))
    .leftJoin(raceResults, eq(raceResults.workoutId, workouts.id))
    .where(or(eq(workouts.subtype, "Race"), sql`${raceResults.workoutId} IS NOT NULL`))
    .orderBy(desc(workouts.workoutDate));

  return res;
}

export async function getInvitedUsersList() {
  await requireOwner();
  await ensureLocalSchema();

  const rows = await db
    .select()
    .from(invitedUsers)
    .orderBy(desc(invitedUsers.invitedAt));

  return rows.map((u) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    googleSubPinned: Boolean(u.googleSub),
    invitedAt: u.invitedAt.toISOString(),
    acceptedAt: u.acceptedAt?.toISOString() ?? null,
    lastSeenAt: u.lastSeenAt?.toISOString() ?? null,
    revokedAt: u.revokedAt?.toISOString() ?? null,
  }));
}

export async function getAllExportData() {
  await requireOwner();
  await ensureLocalSchema();

  const [
    allCourses,
    allEquipment,
    allPeople,
    allWorkoutPeople,
    allWorkouts,
    allIntervals,
    allExercises,
    allRaces,
    allWeights,
    allRoutes,
    allHealthMetrics,
    allTrainingPlans,
    allTrainingPlanWeeks,
    allTrainingPlanItems,
  ] = await Promise.all([
    db.select().from(courses),
    db.select().from(equipment),
    db.select().from(people).orderBy(asc(people.name)),
    db.select().from(workoutPeople),
    db.select().from(workouts).orderBy(desc(workouts.workoutDate)),
    db.select().from(workoutIntervals),
    db.select().from(workoutExercises),
    db.select().from(raceResults),
    db.select().from(bodyWeights).orderBy(desc(bodyWeights.measuredDate)),
    db.select().from(workoutRoutes),
    db.select().from(dailyHealthMetrics).orderBy(desc(dailyHealthMetrics.metricDate)),
    db.select().from(trainingPlans).orderBy(desc(trainingPlans.startDate)),
    db.select().from(trainingPlanWeeks).orderBy(asc(trainingPlanWeeks.weekNumber)),
    db.select().from(trainingPlanItems).orderBy(asc(trainingPlanItems.scheduledDate), asc(trainingPlanItems.sortOrder)),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    exportedDateLocal: getLocalTodayIso(),
    counts: {
      courses: allCourses.length,
      equipment: allEquipment.length,
      people: allPeople.length,
      workoutPeople: allWorkoutPeople.length,
      workouts: allWorkouts.length,
      intervals: allIntervals.length,
      exercises: allExercises.length,
      raceResults: allRaces.length,
      bodyWeights: allWeights.length,
      workoutRoutes: allRoutes.length,
      dailyHealthMetrics: allHealthMetrics.length,
      trainingPlans: allTrainingPlans.length,
      trainingPlanWeeks: allTrainingPlanWeeks.length,
      trainingPlanItems: allTrainingPlanItems.length,
    },
    courses: allCourses,
    equipment: allEquipment,
    people: allPeople,
    workoutPeople: allWorkoutPeople,
    workouts: allWorkouts,
    workoutIntervals: allIntervals,
    workoutExercises: allExercises,
    raceResults: allRaces,
    bodyWeights: allWeights,
    workoutRoutes: allRoutes,
    dailyHealthMetrics: allHealthMetrics,
    trainingPlans: allTrainingPlans,
    trainingPlanWeeks: allTrainingPlanWeeks,
    trainingPlanItems: allTrainingPlanItems,
  };
}
