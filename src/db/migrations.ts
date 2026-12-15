export interface RawSqlRunner {
  query: (sql: string) => Promise<{ rows: Array<Record<string, unknown>> }>;
}

export interface LegacyCompanionsMigrationResult {
  migrated: boolean;
  peopleCount: number;
  linksCount: number;
}

/**
 * Idempotently backfills legacy `workouts.companions` (TEXT[]) into `people`
 * and `workout_people`, then drops the legacy index and column.
 */
export async function migrateLegacyCompanionsColumn(
  runner: RawSqlRunner
): Promise<LegacyCompanionsMigrationResult> {
  const colCheck = await runner.query(`
    SELECT 1 AS has_col
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'workouts'
      AND column_name = 'companions'
    LIMIT 1
  `);

  if (colCheck.rows.length === 0) {
    return { migrated: false, peopleCount: 0, linksCount: 0 };
  }

  // 1. Backfill canonical people rows (whitespace-collapsed, case-insensitive)
  await runner.query(`
    INSERT INTO people (name, normalized_name)
    SELECT
      MIN(btrim(regexp_replace(p, '\\s+', ' ', 'g'))) AS name,
      lower(btrim(regexp_replace(p, '\\s+', ' ', 'g'))) AS normalized_name
    FROM workouts, unnest(COALESCE(companions, ARRAY[]::text[])) AS p
    WHERE btrim(regexp_replace(p, '\\s+', ' ', 'g')) <> ''
    GROUP BY lower(btrim(regexp_replace(p, '\\s+', ' ', 'g')))
    ON CONFLICT (normalized_name) DO NOTHING
  `);

  // 2. Backfill workout_people join rows
  await runner.query(`
    INSERT INTO workout_people (workout_id, person_id)
    SELECT DISTINCT w.id, pe.id
    FROM workouts w
    CROSS JOIN LATERAL unnest(COALESCE(w.companions, ARRAY[]::text[])) AS raw_p
    JOIN people pe
      ON pe.normalized_name = lower(btrim(regexp_replace(raw_p, '\\s+', ' ', 'g')))
    WHERE btrim(regexp_replace(raw_p, '\\s+', ' ', 'g')) <> ''
    ON CONFLICT (workout_id, person_id) DO NOTHING
  `);

  const counts = await runner.query(`
    SELECT
      (SELECT COUNT(*)::int FROM people) AS people_count,
      (SELECT COUNT(*)::int FROM workout_people) AS links_count
  `);

  // 3. Drop legacy index and column
  await runner.query(`DROP INDEX IF EXISTS workouts_companions_idx`);
  await runner.query(`ALTER TABLE workouts DROP COLUMN IF EXISTS companions`);

  const row = counts.rows[0] ?? {};
  return {
    migrated: true,
    peopleCount: Number(row.people_count ?? 0),
    linksCount: Number(row.links_count ?? 0),
  };
}
