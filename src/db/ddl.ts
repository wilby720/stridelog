export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_id TEXT UNIQUE,
  name TEXT NOT NULL,
  surface TEXT,
  default_distance_m DOUBLE PRECISION,
  route_geojson JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS courses_name_idx ON courses (name);

CREATE TABLE IF NOT EXISTS equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_id TEXT UNIQUE,
  activity_type TEXT NOT NULL,
  name TEXT NOT NULL,
  make TEXT,
  model TEXT,
  serial TEXT,
  purchase_date DATE,
  price_usd NUMERIC(10, 2),
  size TEXT,
  initial_distance_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  retired BOOLEAN NOT NULL DEFAULT FALSE,
  strava_gear_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE equipment ADD COLUMN IF NOT EXISTS strava_gear_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS equipment_strava_gear_id_uidx ON equipment (strava_gear_id) WHERE strava_gear_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS equipment_retired_idx ON equipment (retired, activity_type);

CREATE TABLE IF NOT EXISTS workouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_id TEXT UNIQUE,
  workout_date DATE NOT NULL,
  started_at TIMESTAMPTZ,
  activity_type TEXT NOT NULL,
  subtype TEXT,
  distance_m DOUBLE PRECISION,
  display_distance NUMERIC(12, 4),
  display_unit TEXT,
  duration_sec DOUBLE PRECISION,
  avg_hr INTEGER,
  max_hr INTEGER,
  rest_hr INTEGER,
  effort SMALLINT,
  quality SMALLINT,
  exclude_from_pr BOOLEAN NOT NULL DEFAULT FALSE,
  temp_f NUMERIC(6, 2),
  weather_conditions TEXT[],
  interval_group_name TEXT,
  course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
  equipment_id UUID REFERENCES equipment(id) ON DELETE SET NULL,
  notes TEXT,
  external_url TEXT,
  source_channel TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS workouts_date_idx ON workouts (workout_date);
CREATE INDEX IF NOT EXISTS workouts_activity_date_idx ON workouts (activity_type, workout_date);
CREATE INDEX IF NOT EXISTS workouts_equipment_idx ON workouts (equipment_id);
CREATE INDEX IF NOT EXISTS workouts_course_idx ON workouts (course_id);

CREATE TABLE IF NOT EXISTS people (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS people_name_idx ON people (name);

CREATE TABLE IF NOT EXISTS workout_people (
  workout_id UUID NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workout_id, person_id)
);
CREATE INDEX IF NOT EXISTS workout_people_person_idx ON workout_people (person_id, workout_id);

CREATE TABLE IF NOT EXISTS workout_intervals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id UUID NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  seq_order INTEGER NOT NULL,
  interval_type TEXT NOT NULL,
  distance_m DOUBLE PRECISION,
  display_distance NUMERIC(12, 4),
  display_unit TEXT,
  duration_sec DOUBLE PRECISION,
  avg_hr INTEGER,
  max_hr INTEGER,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS workout_intervals_workout_idx ON workout_intervals (workout_id, seq_order);

CREATE TABLE IF NOT EXISTS workout_exercises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id UUID NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  seq_order INTEGER NOT NULL,
  name TEXT NOT NULL,
  sets INTEGER,
  reps INTEGER,
  weight_lbs NUMERIC(8, 2),
  notes TEXT
);
CREATE INDEX IF NOT EXISTS workout_exercises_workout_idx ON workout_exercises (workout_id, seq_order);

CREATE TABLE IF NOT EXISTS race_results (
  workout_id UUID PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE,
  field_placement INTEGER,
  field_size INTEGER,
  gender_placement INTEGER,
  gender_size INTEGER,
  group_placement INTEGER,
  group_size INTEGER,
  group_min_age INTEGER,
  group_max_age INTEGER
);

CREATE TABLE IF NOT EXISTS body_weights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  measured_date DATE NOT NULL,
  weight_lbs NUMERIC(6, 2) NOT NULL,
  workout_id UUID UNIQUE REFERENCES workouts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS body_weights_date_idx ON body_weights (measured_date);

CREATE TABLE IF NOT EXISTS workout_routes (
  workout_id UUID PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE,
  polyline TEXT NOT NULL,
  elevations JSONB,
  elevation_gain_ft DOUBLE PRECISION,
  min_lat DOUBLE PRECISION NOT NULL,
  max_lat DOUBLE PRECISION NOT NULL,
  min_lng DOUBLE PRECISION NOT NULL,
  max_lng DOUBLE PRECISION NOT NULL,
  start_lat DOUBLE PRECISION NOT NULL,
  start_lng DOUBLE PRECISION NOT NULL,
  point_count INTEGER NOT NULL,
  source TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_health_metrics (
  metric_date DATE PRIMARY KEY,
  vo2_max DOUBLE PRECISION,
  resting_hr INTEGER,
  hrv_sdnn_ms DOUBLE PRECISION,
  sleep_hours DOUBLE PRECISION,
  hr_recovery_1min INTEGER,
  wrist_temp_f DOUBLE PRECISION,
  steps INTEGER,
  active_energy_kcal INTEGER,
  exercise_minutes INTEGER,
  source_channel TEXT DEFAULT 'apple_health',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS strava_connections (
  athlete_id TEXT PRIMARY KEY,
  athlete_name TEXT,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  scope TEXT,
  sync_after_date DATE NOT NULL DEFAULT CURRENT_DATE,
  last_synced_at TIMESTAMPTZ,
  webhook_subscription_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invited_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  role TEXT NOT NULL DEFAULT 'viewer',
  google_sub TEXT,
  status TEXT NOT NULL DEFAULT 'invited',
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS invited_users_status_idx ON invited_users (status);
CREATE UNIQUE INDEX IF NOT EXISTS invited_users_google_sub_uidx ON invited_users (google_sub) WHERE google_sub IS NOT NULL;
`;
