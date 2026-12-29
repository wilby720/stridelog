import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  date,
  timestamp,
  doublePrecision,
  numeric,
  integer,
  smallint,
  boolean,
  jsonb,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";

export interface CourseRouteGeoJson {
  waypoints: Array<{ lat: number; lng: number }>;
  elevations: Array<{ offset: number; alt: number }>;
}

export interface ElevationSample {
  /** Cumulative distance in miles */
  d: number;
  /** Elevation in feet */
  e: number;
}

export const courses = pgTable(
  "courses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    name: text("name").notNull(),
    surface: text("surface"),
    defaultDistanceM: doublePrecision("default_distance_m"),
    routeGeojson: jsonb("route_geojson").$type<CourseRouteGeoJson | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("courses_name_idx").on(t.name)]
);

export const equipment = pgTable(
  "equipment",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    activityType: text("activity_type").notNull(), // Run, Bike, etc.
    name: text("name").notNull(),
    make: text("make"),
    model: text("model"),
    serial: text("serial"),
    purchaseDate: date("purchase_date"),
    priceUsd: numeric("price_usd", { precision: 10, scale: 2 }),
    size: text("size"),
    initialDistanceM: doublePrecision("initial_distance_m").default(0).notNull(),
    retired: boolean("retired").default(false).notNull(),
    stravaGearId: text("strava_gear_id").unique(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("equipment_retired_idx").on(t.retired, t.activityType)]
);

export const workouts = pgTable(
  "workouts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    workoutDate: date("workout_date").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    activityType: text("activity_type").notNull(), // Run, Bike, Swim, Walk, Weights, Other, Health
    subtype: text("subtype"),
    distanceM: doublePrecision("distance_m"),
    displayDistance: numeric("display_distance", { precision: 12, scale: 4 }),
    displayUnit: text("display_unit"), // mi, km, yd, m
    durationSec: doublePrecision("duration_sec"),
    avgHr: integer("avg_hr"),
    maxHr: integer("max_hr"),
    restHr: integer("rest_hr"),
    effort: smallint("effort"),
    quality: smallint("quality"),
    excludeFromPr: boolean("exclude_from_pr").default(false).notNull(),
    tempF: numeric("temp_f", { precision: 6, scale: 2 }),
    weatherConditions: text("weather_conditions").array(),
    intervalGroupName: text("interval_group_name"),
    courseId: uuid("course_id").references(() => courses.id, { onDelete: "set null" }),
    equipmentId: uuid("equipment_id").references(() => equipment.id, { onDelete: "set null" }),
    notes: text("notes"),
    externalUrl: text("external_url"),
    sourceChannel: text("source_channel"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("workouts_date_idx").on(t.workoutDate),
    index("workouts_activity_date_idx").on(t.activityType, t.workoutDate),
    index("workouts_equipment_idx").on(t.equipmentId),
    index("workouts_course_idx").on(t.courseId),
  ]
);

export const workoutIntervals = pgTable(
  "workout_intervals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    seqOrder: integer("seq_order").notNull(),
    intervalType: text("interval_type").notNull(), // Interval, Recovery, Rest
    distanceM: doublePrecision("distance_m"),
    displayDistance: numeric("display_distance", { precision: 12, scale: 4 }),
    displayUnit: text("display_unit"),
    durationSec: doublePrecision("duration_sec"),
    avgHr: integer("avg_hr"),
    maxHr: integer("max_hr"),
    notes: text("notes"),
  },
  (t) => [index("workout_intervals_workout_idx").on(t.workoutId, t.seqOrder)]
);

export const workoutExercises = pgTable(
  "workout_exercises",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    seqOrder: integer("seq_order").notNull(),
    name: text("name").notNull(),
    sets: integer("sets"),
    reps: integer("reps"),
    weightLbs: numeric("weight_lbs", { precision: 8, scale: 2 }),
    notes: text("notes"),
  },
  (t) => [index("workout_exercises_workout_idx").on(t.workoutId, t.seqOrder)]
);

export const raceResults = pgTable("race_results", {
  workoutId: uuid("workout_id")
    .primaryKey()
    .references(() => workouts.id, { onDelete: "cascade" }),
  fieldPlacement: integer("field_placement"),
  fieldSize: integer("field_size"),
  genderPlacement: integer("gender_placement"),
  genderSize: integer("gender_size"),
  groupPlacement: integer("group_placement"),
  groupSize: integer("group_size"),
  groupMinAge: integer("group_min_age"),
  groupMaxAge: integer("group_max_age"),
});

export const bodyWeights = pgTable(
  "body_weights",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    measuredDate: date("measured_date").notNull(),
    weightLbs: numeric("weight_lbs", { precision: 6, scale: 2 }).notNull(),
    workoutId: uuid("workout_id")
      .unique()
      .references(() => workouts.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("body_weights_date_idx").on(t.measuredDate)]
);

export const people = pgTable(
  "people",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull().unique(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("people_name_idx").on(t.name)]
);

export const workoutPeople = pgTable(
  "workout_people",
  {
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workoutId, t.personId] }),
    index("workout_people_person_idx").on(t.personId, t.workoutId),
  ]
);

export const workoutRoutes = pgTable(
  "workout_routes",
  {
    workoutId: uuid("workout_id")
      .primaryKey()
      .references(() => workouts.id, { onDelete: "cascade" }),
    polyline: text("polyline").notNull(),
    elevations: jsonb("elevations").$type<ElevationSample[] | null>(),
    elevationGainFt: doublePrecision("elevation_gain_ft"),
    minLat: doublePrecision("min_lat").notNull(),
    maxLat: doublePrecision("max_lat").notNull(),
    minLng: doublePrecision("min_lng").notNull(),
    maxLng: doublePrecision("max_lng").notNull(),
    startLat: doublePrecision("start_lat").notNull(),
    startLng: doublePrecision("start_lng").notNull(),
    pointCount: integer("point_count").notNull(),
    source: text("source"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  }
);

export const dailyHealthMetrics = pgTable("daily_health_metrics", {
  metricDate: date("metric_date").primaryKey(),
  vo2Max: doublePrecision("vo2_max"),
  restingHr: integer("resting_hr"),
  hrvSdnnMs: doublePrecision("hrv_sdnn_ms"),
  sleepHours: doublePrecision("sleep_hours"),
  hrRecovery1Min: integer("hr_recovery_1min"),
  wristTempF: doublePrecision("wrist_temp_f"),
  steps: integer("steps"),
  activeEnergyKcal: integer("active_energy_kcal"),
  exerciseMinutes: integer("exercise_minutes"),
  sourceChannel: text("source_channel").default("apple_health"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const stravaConnections = pgTable("strava_connections", {
  athleteId: text("athlete_id").primaryKey(),
  athleteName: text("athlete_name"),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  scope: text("scope"),
  syncAfterDate: date("sync_after_date").default(sql`CURRENT_DATE`).notNull(),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  webhookSubscriptionId: text("webhook_subscription_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const invitedUsers = pgTable(
  "invited_users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull().unique(),
    name: text("name"),
    role: text("role").default("viewer").notNull(),
    googleSub: text("google_sub"),
    status: text("status").default("invited").notNull(), // invited | active | revoked
    invitedAt: timestamp("invited_at", { withTimezone: true }).defaultNow().notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("invited_users_status_idx").on(t.status)]
);

export const trainingPlans = pgTable(
  "training_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    goalSummary: text("goal_summary"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    status: text("status").default("draft").notNull(), // draft | active | completed | archived
    coachRationale: text("coach_rationale"),
    athleteContextJson: jsonb("athlete_context_json").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("training_plans_status_idx").on(t.status),
    index("training_plans_start_date_idx").on(t.startDate),
  ]
);

export const trainingPlanWeeks = pgTable(
  "training_plan_weeks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => trainingPlans.id, { onDelete: "cascade" }),
    weekNumber: integer("week_number").notNull(),
    weekStartDate: date("week_start_date").notNull(),
    phase: text("phase"),
    focusNote: text("focus_note"),
  },
  (t) => [
    uniqueIndex("training_plan_weeks_plan_week_uidx").on(t.planId, t.weekNumber),
    index("training_plan_weeks_plan_idx").on(t.planId, t.weekStartDate),
  ]
);

export const trainingPlanItems = pgTable(
  "training_plan_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => trainingPlans.id, { onDelete: "cascade" }),
    weekId: uuid("week_id")
      .notNull()
      .references(() => trainingPlanWeeks.id, { onDelete: "cascade" }),
    scheduledDate: date("scheduled_date").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    activityType: text("activity_type").notNull(),
    subtype: text("subtype"),
    title: text("title").notNull(),
    targetMode: text("target_mode").default("open").notNull(), // distance | duration | distance_and_duration | open
    targetDistanceM: doublePrecision("target_distance_m"),
    displayDistance: numeric("display_distance", { precision: 10, scale: 3 }),
    displayUnit: text("display_unit"), // mi | km | yd | m
    targetDurationSec: doublePrecision("target_duration_sec"),
    targetIntensity: text("target_intensity"),
    details: text("details"),
    status: text("status").default("planned").notNull(), // planned | completed | partial | skipped
    completedAt: timestamp("completed_at", { withTimezone: true }),
    actualNotes: text("actual_notes"),
    linkedWorkoutId: uuid("linked_workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("training_plan_items_plan_date_idx").on(t.planId, t.scheduledDate),
    index("training_plan_items_week_idx").on(t.weekId, t.scheduledDate, t.sortOrder),
    index("training_plan_items_workout_idx").on(t.linkedWorkoutId),
  ]
);

export type Course = typeof courses.$inferSelect;
export type Equipment = typeof equipment.$inferSelect;
export type Workout = typeof workouts.$inferSelect;
export type WorkoutInterval = typeof workoutIntervals.$inferSelect;
export type WorkoutExercise = typeof workoutExercises.$inferSelect;
export type RaceResult = typeof raceResults.$inferSelect;
export type BodyWeight = typeof bodyWeights.$inferSelect;
export type Person = typeof people.$inferSelect;
export type WorkoutPerson = typeof workoutPeople.$inferSelect;
export type WorkoutRoute = typeof workoutRoutes.$inferSelect;
export type DailyHealthMetric = typeof dailyHealthMetrics.$inferSelect;
export type StravaConnection = typeof stravaConnections.$inferSelect;
export type InvitedUser = typeof invitedUsers.$inferSelect;
export type TrainingPlan = typeof trainingPlans.$inferSelect;
export type TrainingPlanWeek = typeof trainingPlanWeeks.$inferSelect;
export type TrainingPlanItem = typeof trainingPlanItems.$inferSelect;
