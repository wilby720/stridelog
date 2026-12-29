import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db, ensureLocalSchema } from "@/db";
import {
  trainingPlanItems,
  trainingPlans,
  trainingPlanWeeks,
  workouts,
} from "@/db/schema";
import { addDaysIso, getLocalTodayIso, isValidUuid } from "@/lib/dates";
import { requireOwner } from "@/lib/require-owner";
import {
  computeWeekRollup,
  getIsoDayOfWeek,
  type AthleteDossier,
  type CanonicalPlanImport,
  type DossierActivityWindow,
  type DossierRecentWeek,
  type PlanActivityType,
  type PlanItemStatus,
  type PlanStatus,
  type PlanTargetMode,
  type WeekRollup,
} from "@/lib/plan-schema";
import {
  MILE_METERS,
  formatPace,
  metersToMiles,
  metersToUnit,
  normalizeUnit,
  type DistanceUnit,
} from "@/lib/units";

// ---------------------------------------------------------------------------
// Holistic Athlete Dossier Query (Owner-Only)
// ---------------------------------------------------------------------------

export async function getAthleteDossier(): Promise<AthleteDossier> {
  await requireOwner();
  await ensureLocalSchema();

  const todayIso = getLocalTodayIso();
  const todayDow = getIsoDayOfWeek(todayIso);
  const currentWeekMonday = addDaysIso(todayIso, -(todayDow - 1));
  const sixWeeksStart = addDaysIso(currentWeekMonday, -5 * 7);
  const start4w = addDaysIso(todayIso, -27);
  const start12w = addDaysIso(todayIso, -83);
  const start52w = addDaysIso(todayIso, -364);
  const start24m = addDaysIso(todayIso, -730);
  const start30d = addDaysIso(todayIso, -29);
  const start90d = addDaysIso(todayIso, -89);
  const start365d = addDaysIso(todayIso, -364);

  const [
    recentWeeksRes,
    window4wRes,
    window12wRes,
    window52wRes,
    prRes,
    peakYearRes,
    weightRes,
    healthRes,
  ] = await Promise.all([
    // 1. Last 6 Mon-Sun weeks breakdown
    db.execute<{
      week_start: string;
      activity_type: string;
      sessions: number;
      total_dist_m: number;
      total_dur_sec: number;
    }>(sql`
      SELECT
        date_trunc('week', workout_date::timestamp)::date::text AS week_start,
        activity_type,
        COUNT(*)::int AS sessions,
        COALESCE(SUM(distance_m), 0) AS total_dist_m,
        COALESCE(SUM(duration_sec), 0) AS total_dur_sec
      FROM workouts
      WHERE workout_date >= ${sixWeeksStart}::date
        AND workout_date <= ${todayIso}::date
        AND activity_type <> 'Health'
      GROUP BY 1, 2
      ORDER BY 1 DESC, 5 DESC
    `),

    // 2. 4-week window by activity
    queryActivityWindow(start4w, todayIso, 4),
    // 3. 12-week window by activity
    queryActivityWindow(start12w, todayIso, 12),
    // 4. 52-week window by activity
    queryActivityWindow(start52w, todayIso, 52),

    // 5. Running PRs (all-time + last 24 months)
    db.execute<{
      ord: number;
      label: string;
      all_time_dur: number | null;
      all_time_dist: number | null;
      all_time_date: string | null;
      recent_dur: number | null;
      recent_date: string | null;
    }>(sql`
      WITH targets(ord, label, min_m, max_m) AS (
        VALUES
          (1, '5K', 4950::double precision, 5150::double precision),
          (2, '10K', 9900::double precision, 10200::double precision),
          (3, '10 Mile', 15900::double precision, 16300::double precision),
          (4, 'Half Marathon', 21000::double precision, 21350::double precision),
          (5, 'Marathon', 42000::double precision, 42600::double precision)
      )
      SELECT
        t.ord,
        t.label,
        at_best.duration_sec AS all_time_dur,
        at_best.distance_m AS all_time_dist,
        at_best.workout_date::text AS all_time_date,
        r_best.duration_sec AS recent_dur,
        r_best.workout_date::text AS recent_date
      FROM targets t
      LEFT JOIN LATERAL (
        SELECT w.duration_sec, w.distance_m, w.workout_date
        FROM workouts w
        WHERE w.activity_type = 'Run'
          AND w.exclude_from_pr = false
          AND w.distance_m BETWEEN t.min_m AND t.max_m
          AND w.duration_sec > 0
        ORDER BY w.duration_sec ASC
        LIMIT 1
      ) at_best ON TRUE
      LEFT JOIN LATERAL (
        SELECT w.duration_sec, w.workout_date
        FROM workouts w
        WHERE w.activity_type = 'Run'
          AND w.exclude_from_pr = false
          AND w.workout_date >= ${start24m}::date
          AND w.distance_m BETWEEN t.min_m AND t.max_m
          AND w.duration_sec > 0
        ORDER BY w.duration_sec ASC
        LIMIT 1
      ) r_best ON TRUE
      WHERE at_best.duration_sec IS NOT NULL
      ORDER BY t.ord ASC
    `),

    // 6. Peak annual running volume
    db.execute<{ yr: number; total_m: number }>(sql`
      SELECT
        EXTRACT(YEAR FROM workout_date)::int AS yr,
        COALESCE(SUM(distance_m), 0) AS total_m
      FROM workouts
      WHERE activity_type = 'Run'
      GROUP BY 1
      ORDER BY 2 DESC
      LIMIT 1
    `),

    // 7. Body weight latest & averages
    db.execute<{
      latest_lbs: number | null;
      latest_date: string | null;
      avg_30d: number | null;
      avg_90d: number | null;
      avg_365d: number | null;
      earliest_90d_lbs: number | null;
    }>(sql`
      WITH latest AS (
        SELECT weight_lbs::double precision AS lbs, measured_date::text AS d
        FROM body_weights
        ORDER BY measured_date DESC, created_at DESC
        LIMIT 1
      ),
      earliest90 AS (
        SELECT weight_lbs::double precision AS lbs
        FROM body_weights
        WHERE measured_date >= ${start90d}::date
        ORDER BY measured_date ASC, created_at ASC
        LIMIT 1
      ),
      avgs AS (
        SELECT
          AVG(weight_lbs::double precision) FILTER (WHERE measured_date >= ${start30d}::date) AS avg_30d,
          AVG(weight_lbs::double precision) FILTER (WHERE measured_date >= ${start90d}::date) AS avg_90d,
          AVG(weight_lbs::double precision) FILTER (WHERE measured_date >= ${start365d}::date) AS avg_365d
        FROM body_weights
      )
      SELECT
        (SELECT lbs FROM latest) AS latest_lbs,
        (SELECT d FROM latest) AS latest_date,
        avgs.avg_30d,
        avgs.avg_90d,
        avgs.avg_365d,
        (SELECT lbs FROM earliest90) AS earliest_90d_lbs
      FROM avgs
    `),

    // 8. Apple Health readiness latest & 30d averages
    db.execute<{
      latest_date: string | null;
      vo2_latest: number | null;
      vo2_30d: number | null;
      rhr_latest: number | null;
      rhr_30d: number | null;
      hrv_latest: number | null;
      hrv_30d: number | null;
      sleep_30d: number | null;
      hrr_30d: number | null;
      steps_30d: number | null;
    }>(sql`
      SELECT
        (SELECT MAX(metric_date)::text FROM daily_health_metrics) AS latest_date,
        (SELECT vo2_max FROM daily_health_metrics WHERE vo2_max IS NOT NULL ORDER BY metric_date DESC LIMIT 1) AS vo2_latest,
        (SELECT AVG(vo2_max) FROM daily_health_metrics WHERE vo2_max IS NOT NULL AND metric_date >= ${start30d}::date) AS vo2_30d,
        (SELECT resting_hr FROM daily_health_metrics WHERE resting_hr IS NOT NULL ORDER BY metric_date DESC LIMIT 1) AS rhr_latest,
        (SELECT AVG(resting_hr::double precision) FROM daily_health_metrics WHERE resting_hr IS NOT NULL AND metric_date >= ${start30d}::date) AS rhr_30d,
        (SELECT hrv_sdnn_ms FROM daily_health_metrics WHERE hrv_sdnn_ms IS NOT NULL ORDER BY metric_date DESC LIMIT 1) AS hrv_latest,
        (SELECT AVG(hrv_sdnn_ms) FROM daily_health_metrics WHERE hrv_sdnn_ms IS NOT NULL AND metric_date >= ${start30d}::date) AS hrv_30d,
        (SELECT AVG(sleep_hours) FROM daily_health_metrics WHERE sleep_hours IS NOT NULL AND metric_date >= ${start30d}::date) AS sleep_30d,
        (SELECT AVG(hr_recovery_1min::double precision) FROM daily_health_metrics WHERE hr_recovery_1min IS NOT NULL AND metric_date >= ${start30d}::date) AS hrr_30d,
        (SELECT AVG(steps::double precision) FROM daily_health_metrics WHERE steps IS NOT NULL AND metric_date >= ${start30d}::date) AS steps_30d
    `),
  ]);

  // Build continuous 6-week list (most recent first)
  const weekBucketMap = new Map<string, DossierRecentWeek>();
  for (let i = 0; i < 6; i++) {
    const ws = addDaysIso(currentWeekMonday, -i * 7);
    weekBucketMap.set(ws, {
      weekStart: ws,
      totalSessions: 0,
      totalHours: 0,
      runMiles: 0,
      bikeMiles: 0,
      otherMinutes: 0,
      breakdown: [],
    });
  }
  for (const row of recentWeeksRes.rows) {
    const wk = weekBucketMap.get(row.week_start);
    if (!wk) continue;
    const sessions = Number(row.sessions);
    const miles = metersToMiles(Number(row.total_dist_m));
    const minutes = Number(row.total_dur_sec) / 60;
    wk.totalSessions += sessions;
    wk.totalHours += minutes / 60;
    if (row.activity_type === "Run") wk.runMiles += miles;
    else if (row.activity_type === "Bike") wk.bikeMiles += miles;
    else wk.otherMinutes += minutes;
    wk.breakdown.push({
      activityType: row.activity_type,
      sessions,
      miles,
      minutes,
    });
  }

  const bwRow = weightRes.rows[0];
  const latestLbs = bwRow?.latest_lbs != null ? Number(bwRow.latest_lbs) : null;
  const earliest90Lbs =
    bwRow?.earliest_90d_lbs != null ? Number(bwRow.earliest_90d_lbs) : null;
  const hRow = healthRes.rows[0];
  const peakRow = peakYearRes.rows[0];

  return {
    generatedAt: new Date().toISOString(),
    todayIso,
    recentWeeks: Array.from(weekBucketMap.values()),
    window4w: window4wRes,
    window12w: window12wRes,
    window52w: window52wRes,
    personalRecords: prRes.rows
      .filter((r) => r.all_time_dur != null && r.all_time_date != null)
      .map((r) => ({
        label: r.label,
        allTimeDurationSec: Number(r.all_time_dur),
        allTimeDate: r.all_time_date!,
        allTimePace: formatPace("Run", Number(r.all_time_dist), Number(r.all_time_dur)),
        recent24mDurationSec: r.recent_dur != null ? Number(r.recent_dur) : null,
        recent24mDate: r.recent_date,
      })),
    peakAnnualRunMiles:
      peakRow && Number(peakRow.total_m) > 0
        ? { year: Number(peakRow.yr), miles: metersToMiles(Number(peakRow.total_m)) }
        : null,
    bodyWeight: {
      latestLbs,
      latestDate: bwRow?.latest_date ?? null,
      avg30dLbs: bwRow?.avg_30d != null ? Number(bwRow.avg_30d) : null,
      avg90dLbs: bwRow?.avg_90d != null ? Number(bwRow.avg_90d) : null,
      avg365dLbs: bwRow?.avg_365d != null ? Number(bwRow.avg_365d) : null,
      delta90dLbs:
        latestLbs != null && earliest90Lbs != null
          ? latestLbs - earliest90Lbs
          : null,
    },
    healthReadiness: {
      latestDate: hRow?.latest_date ?? null,
      vo2MaxLatest: hRow?.vo2_latest != null ? Number(hRow.vo2_latest) : null,
      vo2Max30dAvg: hRow?.vo2_30d != null ? Number(hRow.vo2_30d) : null,
      restingHrLatest: hRow?.rhr_latest != null ? Number(hRow.rhr_latest) : null,
      restingHr30dAvg: hRow?.rhr_30d != null ? Number(hRow.rhr_30d) : null,
      hrvLatestMs: hRow?.hrv_latest != null ? Number(hRow.hrv_latest) : null,
      hrv30dAvgMs: hRow?.hrv_30d != null ? Number(hRow.hrv_30d) : null,
      sleep30dAvgHours: hRow?.sleep_30d != null ? Number(hRow.sleep_30d) : null,
      hrRecovery30dAvg: hRow?.hrr_30d != null ? Number(hRow.hrr_30d) : null,
      steps30dAvg: hRow?.steps_30d != null ? Number(hRow.steps_30d) : null,
    },
  };
}

async function queryActivityWindow(
  startIso: string,
  endIso: string,
  weeksCount: number
): Promise<DossierActivityWindow[]> {
  const res = await db.execute<{
    activity_type: string;
    sessions: number;
    total_dist_m: number;
    total_dur_sec: number;
    max_dist_m: number;
    max_dur_sec: number;
    pace_dist_m: number;
    pace_dur_sec: number;
    avg_hr: number | null;
    avg_effort: number | null;
  }>(sql`
    SELECT
      activity_type,
      COUNT(*)::int AS sessions,
      COALESCE(SUM(distance_m), 0) AS total_dist_m,
      COALESCE(SUM(duration_sec), 0) AS total_dur_sec,
      COALESCE(MAX(distance_m), 0) AS max_dist_m,
      COALESCE(MAX(duration_sec), 0) AS max_dur_sec,
      COALESCE(SUM(distance_m) FILTER (WHERE distance_m > 0 AND duration_sec > 0), 0) AS pace_dist_m,
      COALESCE(SUM(duration_sec) FILTER (WHERE distance_m > 0 AND duration_sec > 0), 0) AS pace_dur_sec,
      AVG(avg_hr::double precision) FILTER (WHERE avg_hr IS NOT NULL) AS avg_hr,
      AVG(effort::double precision) FILTER (WHERE effort IS NOT NULL) AS avg_effort
    FROM workouts
    WHERE workout_date >= ${startIso}::date
      AND workout_date <= ${endIso}::date
      AND activity_type <> 'Health'
    GROUP BY activity_type
    ORDER BY total_dur_sec DESC, sessions DESC
  `);

  return res.rows.map((r) => {
    const sessions = Number(r.sessions);
    const totalMiles = metersToMiles(Number(r.total_dist_m));
    const totalHours = Number(r.total_dur_sec) / 3600;
    const paceDistM = Number(r.pace_dist_m);
    const paceDurSec = Number(r.pace_dur_sec);
    const avgPaceSecPerMile =
      r.activity_type === "Run" && paceDistM > 0 && paceDurSec > 0
        ? paceDurSec / (paceDistM / MILE_METERS)
        : null;
    return {
      activityType: r.activity_type,
      sessions,
      weeklyAvgSessions: sessions / weeksCount,
      totalMiles,
      weeklyAvgMiles: totalMiles / weeksCount,
      totalHours,
      weeklyAvgHours: totalHours / weeksCount,
      longestMiles: metersToMiles(Number(r.max_dist_m)),
      longestMinutes: Number(r.max_dur_sec) / 60,
      avgPaceSecPerMile,
      avgHr: r.avg_hr != null ? Number(r.avg_hr) : null,
      avgEffort: r.avg_effort != null ? Number(r.avg_effort) : null,
    };
  });
}

// ---------------------------------------------------------------------------
// Training Plans List & Detail Queries (Owner-Only)
// ---------------------------------------------------------------------------

export interface PlanSummaryRow {
  id: string;
  title: string;
  goalSummary: string | null;
  startDate: string;
  endDate: string;
  status: PlanStatus;
  weekCount: number;
  totalItems: number;
  completedItems: number;
  partialItems: number;
  skippedItems: number;
  completionPct: number;
  currentWeekNumber: number | null;
  currentWeekPhase: string | null;
  currentWeekRollup: WeekRollup | null;
  todayItems: Array<{
    id: string;
    activityType: string;
    title: string;
    targetMode: string;
    targetDistanceM: number | null;
    displayDistance: string | null;
    displayUnit: string | null;
    targetDurationSec: number | null;
    targetIntensity: string | null;
    status: PlanItemStatus;
  }>;
  createdAt: string;
}

export async function getPlansList(): Promise<{
  todayIso: string;
  plans: PlanSummaryRow[];
}> {
  await requireOwner();
  await ensureLocalSchema();

  const todayIso = getLocalTodayIso();

  const [plansRows, weekRows, itemRows] = await Promise.all([
    db
      .select()
      .from(trainingPlans)
      .orderBy(
        sql`CASE status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END`,
        desc(trainingPlans.startDate),
        desc(trainingPlans.createdAt)
      ),
    db
      .select()
      .from(trainingPlanWeeks)
      .orderBy(asc(trainingPlanWeeks.weekNumber)),
    db
      .select({
        id: trainingPlanItems.id,
        planId: trainingPlanItems.planId,
        weekId: trainingPlanItems.weekId,
        scheduledDate: trainingPlanItems.scheduledDate,
        sortOrder: trainingPlanItems.sortOrder,
        activityType: trainingPlanItems.activityType,
        title: trainingPlanItems.title,
        targetMode: trainingPlanItems.targetMode,
        targetDistanceM: trainingPlanItems.targetDistanceM,
        displayDistance: trainingPlanItems.displayDistance,
        displayUnit: trainingPlanItems.displayUnit,
        targetDurationSec: trainingPlanItems.targetDurationSec,
        targetIntensity: trainingPlanItems.targetIntensity,
        status: trainingPlanItems.status,
        linkedDistanceM: workouts.distanceM,
        linkedDurationSec: workouts.durationSec,
      })
      .from(trainingPlanItems)
      .leftJoin(workouts, eq(trainingPlanItems.linkedWorkoutId, workouts.id))
      .orderBy(asc(trainingPlanItems.scheduledDate), asc(trainingPlanItems.sortOrder)),
  ]);

  const weeksByPlan = new Map<string, typeof weekRows>();
  for (const w of weekRows) {
    const arr = weeksByPlan.get(w.planId) ?? [];
    arr.push(w);
    weeksByPlan.set(w.planId, arr);
  }

  const itemsByPlan = new Map<string, typeof itemRows>();
  for (const it of itemRows) {
    const arr = itemsByPlan.get(it.planId) ?? [];
    arr.push(it);
    itemsByPlan.set(it.planId, arr);
  }

  const plans: PlanSummaryRow[] = plansRows.map((p) => {
    const pWeeks = weeksByPlan.get(p.id) ?? [];
    const pItems = itemsByPlan.get(p.id) ?? [];
    const nonRest = pItems.filter((i) => i.activityType !== "Rest");
    const completedItems = nonRest.filter((i) => i.status === "completed").length;
    const partialItems = nonRest.filter((i) => i.status === "partial").length;
    const skippedItems = nonRest.filter((i) => i.status === "skipped").length;
    const completionPct =
      nonRest.length > 0
        ? Math.round(((completedItems + partialItems * 0.5) / nonRest.length) * 100)
        : 0;

    // Identify current week (if today falls inside any week)
    let currentWeek = pWeeks.find(
      (w) =>
        todayIso >= w.weekStartDate &&
        todayIso <= addDaysIso(w.weekStartDate, 6)
    );
    if (!currentWeek && p.status === "active" && pWeeks.length > 0) {
      if (todayIso < p.startDate) currentWeek = pWeeks[0];
      else if (todayIso > p.endDate) currentWeek = pWeeks[pWeeks.length - 1];
    }

    const currentWeekItems = currentWeek
      ? pItems.filter((i) => i.weekId === currentWeek!.id)
      : [];

    const currentWeekRollup = currentWeek
      ? computeWeekRollup(
          currentWeekItems.map((i) => ({
            activityType: i.activityType,
            targetMode: i.targetMode,
            targetDistanceM: i.targetDistanceM,
            targetDurationSec: i.targetDurationSec,
            status: i.status,
            linkedWorkout:
              i.linkedDistanceM != null || i.linkedDurationSec != null
                ? {
                    distanceM: i.linkedDistanceM,
                    durationSec: i.linkedDurationSec,
                  }
                : null,
          }))
        )
      : null;

    const todayItems = pItems
      .filter((i) => i.scheduledDate === todayIso)
      .map((i) => ({
        id: i.id,
        activityType: i.activityType,
        title: i.title,
        targetMode: i.targetMode,
        targetDistanceM: i.targetDistanceM,
        displayDistance: i.displayDistance,
        displayUnit: i.displayUnit,
        targetDurationSec: i.targetDurationSec,
        targetIntensity: i.targetIntensity,
        status: i.status as PlanItemStatus,
      }));

    return {
      id: p.id,
      title: p.title,
      goalSummary: p.goalSummary,
      startDate: p.startDate,
      endDate: p.endDate,
      status: p.status as PlanStatus,
      weekCount: pWeeks.length,
      totalItems: nonRest.length,
      completedItems,
      partialItems,
      skippedItems,
      completionPct,
      currentWeekNumber: currentWeek?.weekNumber ?? null,
      currentWeekPhase: currentWeek?.phase ?? null,
      currentWeekRollup,
      todayItems,
      createdAt: p.createdAt.toISOString(),
    };
  });

  return { todayIso, plans };
}

export interface LinkedWorkoutBrief {
  id: string;
  workoutDate: string;
  activityType: string;
  subtype: string | null;
  distanceM: number | null;
  displayDistance: string | null;
  displayUnit: string | null;
  durationSec: number | null;
  avgHr: number | null;
  effort: number | null;
  notes: string | null;
}

export interface PlanItemDetail {
  id: string;
  planId: string;
  weekId: string;
  scheduledDate: string;
  sortOrder: number;
  activityType: PlanActivityType;
  subtype: string | null;
  title: string;
  targetMode: PlanTargetMode;
  targetDistanceM: number | null;
  displayDistance: string | null;
  displayUnit: string | null;
  targetDurationSec: number | null;
  targetIntensity: string | null;
  details: string | null;
  status: PlanItemStatus;
  completedAt: string | null;
  actualNotes: string | null;
  linkedWorkoutId: string | null;
  linkedWorkout: LinkedWorkoutBrief | null;
}

export interface PlanWeekDetail {
  id: string;
  weekNumber: number;
  weekStartDate: string;
  weekEndDate: string;
  phase: string | null;
  focusNote: string | null;
  items: PlanItemDetail[];
  rollup: WeekRollup;
}

export interface PlanDetailData {
  todayIso: string;
  plan: {
    id: string;
    title: string;
    goalSummary: string | null;
    startDate: string;
    endDate: string;
    status: PlanStatus;
    coachRationale: string | null;
    athleteContextJson: Record<string, unknown> | null;
    createdAt: string;
    updatedAt: string;
  };
  weeks: PlanWeekDetail[];
  linkableWorkouts: LinkedWorkoutBrief[];
  canonicalJson: CanonicalPlanImport;
}

export async function getPlanDetail(planId: string): Promise<PlanDetailData | null> {
  await requireOwner();
  await ensureLocalSchema();

  if (!isValidUuid(planId)) return null;

  const [planRow] = await db
    .select()
    .from(trainingPlans)
    .where(eq(trainingPlans.id, planId))
    .limit(1);

  if (!planRow) return null;

  const todayIso = getLocalTodayIso();
  const windowStart = addDaysIso(planRow.startDate, -7);
  const windowEnd = addDaysIso(planRow.endDate, 7);

  const [weekRows, itemRows, nearbyWorkouts] = await Promise.all([
    db
      .select()
      .from(trainingPlanWeeks)
      .where(eq(trainingPlanWeeks.planId, planId))
      .orderBy(asc(trainingPlanWeeks.weekNumber)),
    db
      .select({
        item: trainingPlanItems,
        workout: {
          id: workouts.id,
          workoutDate: workouts.workoutDate,
          activityType: workouts.activityType,
          subtype: workouts.subtype,
          distanceM: workouts.distanceM,
          displayDistance: workouts.displayDistance,
          displayUnit: workouts.displayUnit,
          durationSec: workouts.durationSec,
          avgHr: workouts.avgHr,
          effort: workouts.effort,
          notes: workouts.notes,
        },
      })
      .from(trainingPlanItems)
      .leftJoin(workouts, eq(trainingPlanItems.linkedWorkoutId, workouts.id))
      .where(eq(trainingPlanItems.planId, planId))
      .orderBy(asc(trainingPlanItems.scheduledDate), asc(trainingPlanItems.sortOrder)),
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
        effort: workouts.effort,
        notes: workouts.notes,
      })
      .from(workouts)
      .where(
        and(
          gte(workouts.workoutDate, windowStart),
          lte(workouts.workoutDate, windowEnd)
        )
      )
      .orderBy(desc(workouts.workoutDate), desc(workouts.createdAt)),
  ]);

  const itemsByWeek = new Map<string, PlanItemDetail[]>();
  for (const row of itemRows) {
    const it = row.item;
    const detail: PlanItemDetail = {
      id: it.id,
      planId: it.planId,
      weekId: it.weekId,
      scheduledDate: it.scheduledDate,
      sortOrder: it.sortOrder,
      activityType: it.activityType as PlanActivityType,
      subtype: it.subtype,
      title: it.title,
      targetMode: it.targetMode as PlanTargetMode,
      targetDistanceM: it.targetDistanceM,
      displayDistance: it.displayDistance,
      displayUnit: it.displayUnit,
      targetDurationSec: it.targetDurationSec,
      targetIntensity: it.targetIntensity,
      details: it.details,
      status: it.status as PlanItemStatus,
      completedAt: it.completedAt?.toISOString() ?? null,
      actualNotes: it.actualNotes,
      linkedWorkoutId: it.linkedWorkoutId,
      linkedWorkout: row.workout?.id ? row.workout : null,
    };
    const arr = itemsByWeek.get(it.weekId) ?? [];
    arr.push(detail);
    itemsByWeek.set(it.weekId, arr);
  }

  const weeks: PlanWeekDetail[] = weekRows.map((w) => {
    const wItems = itemsByWeek.get(w.id) ?? [];
    return {
      id: w.id,
      weekNumber: w.weekNumber,
      weekStartDate: w.weekStartDate,
      weekEndDate: addDaysIso(w.weekStartDate, 6),
      phase: w.phase,
      focusNote: w.focusNote,
      items: wItems,
      rollup: computeWeekRollup(wItems),
    };
  });

  const canonicalJson: CanonicalPlanImport = {
    schemaVersion: 1,
    title: planRow.title,
    goalSummary: planRow.goalSummary,
    startDate: planRow.startDate,
    coachRationale: planRow.coachRationale,
    weeks: weeks.map((w) => ({
      weekNumber: w.weekNumber,
      phase: w.phase,
      focusNote: w.focusNote,
      items: w.items.map((it) => {
        const unit: DistanceUnit | null = it.displayUnit
          ? normalizeUnit(it.displayUnit)
          : it.targetDistanceM != null
            ? "mi"
            : null;
        const targetDistance =
          it.displayDistance != null
            ? Number(it.displayDistance)
            : it.targetDistanceM != null && unit
              ? Number(metersToUnit(it.targetDistanceM, unit).toFixed(3))
              : null;
        return {
          scheduledDate: it.scheduledDate,
          activityType: it.activityType,
          subtype: it.subtype,
          title: it.title,
          targetMode: it.targetMode,
          ...(targetDistance != null ? { targetDistance, targetUnit: unit ?? "mi" } : {}),
          ...(it.targetDurationSec != null
            ? { targetDurationMin: Math.round((it.targetDurationSec / 60) * 10) / 10 }
            : {}),
          ...(it.targetIntensity ? { targetIntensity: it.targetIntensity } : {}),
          ...(it.details ? { details: it.details } : {}),
        };
      }),
    })),
  };

  return {
    todayIso,
    plan: {
      id: planRow.id,
      title: planRow.title,
      goalSummary: planRow.goalSummary,
      startDate: planRow.startDate,
      endDate: planRow.endDate,
      status: planRow.status as PlanStatus,
      coachRationale: planRow.coachRationale,
      athleteContextJson: planRow.athleteContextJson,
      createdAt: planRow.createdAt.toISOString(),
      updatedAt: planRow.updatedAt.toISOString(),
    },
    weeks,
    linkableWorkouts: nearbyWorkouts,
    canonicalJson,
  };
}
