import { and, eq, sql } from "drizzle-orm";
import { db, ensureLocalSchema } from "@/db";
import {
  equipment,
  stravaConnections,
  workoutIntervals,
  workoutRoutes,
  workouts,
  type StravaConnection,
} from "@/db/schema";
import { decodePolyline, getPolylineBounds } from "@/lib/polyline";
import { MILE_METERS, YARD_METERS } from "@/lib/units";

const STRAVA_API_BASE = "https://www.strava.com/api/v3";
const STRAVA_OAUTH_BASE = "https://www.strava.com/oauth";

export interface StravaActivityApi {
  id: number;
  name?: string;
  description?: string | null;
  type?: string;
  sport_type?: string;
  workout_type?: number | null;
  start_date: string; // UTC ISO
  start_date_local: string; // Local ISO (YYYY-MM-DDTHH:MM:SSZ)
  distance?: number; // meters
  moving_time?: number; // seconds
  elapsed_time?: number; // seconds
  average_heartrate?: number | null;
  max_heartrate?: number | null;
  gear_id?: string | null;
  gear?: { id?: string; name?: string } | null;
  perceived_exertion?: number | null;
  total_elevation_gain?: number | null; // meters
  map?: {
    id?: string;
    polyline?: string | null;
    summary_polyline?: string | null;
  } | null;
}

export interface StravaLapApi {
  lap_index?: number;
  name?: string;
  distance?: number; // meters
  moving_time?: number; // seconds
  elapsed_time?: number; // seconds
  average_heartrate?: number | null;
  max_heartrate?: number | null;
}

export function isStravaConfigured(): boolean {
  return Boolean(
    process.env.STRAVA_CLIENT_ID?.trim() && process.env.STRAVA_CLIENT_SECRET?.trim()
  );
}

export function getStravaAuthorizeUrl(origin: string, state: string): string {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("STRAVA_CLIENT_ID is not configured");
  }
  const redirectUri = `${origin}/api/strava/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    approval_prompt: "auto",
    scope: "read,activity:read_all,profile:read_all",
    state,
  });
  return `${STRAVA_OAUTH_BASE}/authorize?${params.toString()}`;
}

export async function getStravaConnection(): Promise<StravaConnection | null> {
  await ensureLocalSchema();
  const rows = await db.select().from(stravaConnections).limit(1);
  return rows[0] ?? null;
}

export async function exchangeStravaCode(code: string): Promise<StravaConnection> {
  await ensureLocalSchema();
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET must be configured");
  }

  const res = await fetch(`${STRAVA_OAUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Strava token exchange failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    athlete?: { id: number; firstname?: string; lastname?: string };
  };

  if (!data.athlete?.id) {
    throw new Error("Strava token response missing athlete ID");
  }

  const athleteId = String(data.athlete.id);
  const athleteName = [data.athlete.firstname, data.athlete.lastname]
    .filter(Boolean)
    .join(" ")
    .trim();

  // Default sync cutoff to latest existing workout date so RunningAhead archive isn't duplicated
  const latestRes = await db.execute<{ latest: string | null }>(sql`
    SELECT MAX(workout_date)::text AS latest FROM workouts
  `);
  const defaultCutoff = latestRes.rows[0]?.latest || new Date().toISOString().slice(0, 10);

  const expiresAt = new Date(data.expires_at * 1000);

  const existing = await db
    .select()
    .from(stravaConnections)
    .where(eq(stravaConnections.athleteId, athleteId))
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(stravaConnections)
      .set({
        athleteName: athleteName || existing[0].athleteName,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt,
        scope: "read,activity:read_all,profile:read_all",
        updatedAt: new Date(),
      })
      .where(eq(stravaConnections.athleteId, athleteId))
      .returning();
    return updated;
  }

  const [inserted] = await db
    .insert(stravaConnections)
    .values({
      athleteId,
      athleteName: athleteName || `Athlete ${athleteId}`,
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
      scope: "read,activity:read_all,profile:read_all",
      syncAfterDate: defaultCutoff,
      updatedAt: new Date(),
    })
    .returning();
  return inserted;
}

export async function getValidStravaToken(): Promise<{
  accessToken: string;
  connection: StravaConnection;
}> {
  const conn = await getStravaConnection();
  if (!conn) {
    throw new Error("No Strava account connected");
  }

  // Refresh if token expires within 5 minutes
  const fiveMinFromNow = Date.now() + 5 * 60 * 1000;
  if (conn.expiresAt.getTime() > fiveMinFromNow) {
    return { accessToken: conn.accessToken, connection: conn };
  }

  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are required to refresh tokens");
  }

  const res = await fetch(`${STRAVA_OAUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: conn.refreshToken,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Strava token refresh failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
  };

  const [updated] = await db
    .update(stravaConnections)
    .set({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: new Date(data.expires_at * 1000),
      updatedAt: new Date(),
    })
    .where(eq(stravaConnections.athleteId, conn.athleteId))
    .returning();

  return { accessToken: updated.accessToken, connection: updated };
}

export function mapStravaSportType(
  sportType?: string,
  legacyType?: string,
  workoutType?: number | null
): { activityType: string; subtype: string } {
  const raw = (sportType || legacyType || "").toLowerCase();

  if (raw.includes("run")) {
    let subtype = "Easy";
    if (workoutType === 1) subtype = "Race";
    else if (workoutType === 2) subtype = "Long";
    else if (workoutType === 3) subtype = "Intervals";
    return { activityType: "Run", subtype };
  }
  if (raw.includes("ride") || raw.includes("cycl") || raw.includes("bike")) {
    let subtype = "Easy";
    if (workoutType === 11) subtype = "Race";
    else if (workoutType === 12) subtype = "Intervals";
    return { activityType: "Bike", subtype };
  }
  if (raw.includes("swim")) {
    return { activityType: "Swim", subtype: "Mixed" };
  }
  if (raw.includes("walk") || raw.includes("hike")) {
    return { activityType: "Walk", subtype: "Default" };
  }
  if (raw.includes("stair")) {
    return { activityType: "Stair-Stepper", subtype: "Default" };
  }
  if (raw.includes("elliptical")) {
    return { activityType: "Elliptical", subtype: "Default" };
  }
  if (raw.includes("highintensityinterval") || raw.includes("hiit")) {
    return { activityType: "HIIT", subtype: "Intervals" };
  }
  if (raw.includes("weight") || raw.includes("strength") || raw.includes("crossfit")) {
    return { activityType: "Weights", subtype: "Strength" };
  }
  return { activityType: "Other", subtype: "Default" };
}

async function resolveEquipmentIdForStravaGear(
  stravaGearId: string | null | undefined,
  gearNameFromActivity: string | null | undefined,
  accessToken: string
): Promise<string | null> {
  if (!stravaGearId) return null;

  // 1. Direct match by strava_gear_id
  const direct = await db
    .select({ id: equipment.id })
    .from(equipment)
    .where(eq(equipment.stravaGearId, stravaGearId))
    .limit(1);
  if (direct.length > 0) return direct[0].id;

  // 2. Try fetching gear name from Strava if not already included on detailed activity
  let gearName = gearNameFromActivity?.trim() || null;
  if (!gearName) {
    try {
      const res = await fetch(`${STRAVA_API_BASE}/gear/${encodeURIComponent(stravaGearId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const gearData = (await res.json()) as { name?: string };
        gearName = gearData.name?.trim() || null;
      }
    } catch {
      // ignore gear lookup error
    }
  }

  if (!gearName) return null;

  // 3. Auto-link by case-insensitive exact or substring match on active equipment
  const allGear = await db
    .select({ id: equipment.id, name: equipment.name, retired: equipment.retired })
    .from(equipment);
  const lower = gearName.toLowerCase();
  const match =
    allGear.find((g) => !g.retired && g.name.toLowerCase() === lower) ??
    allGear.find((g) => g.name.toLowerCase() === lower) ??
    allGear.find(
      (g) =>
        !g.retired &&
        (g.name.toLowerCase().includes(lower) || lower.includes(g.name.toLowerCase()))
    );

  if (match) {
    await db
      .update(equipment)
      .set({ stravaGearId })
      .where(eq(equipment.id, match.id));
    return match.id;
  }

  return null;
}

export async function upsertStravaActivity(
  activity: StravaActivityApi,
  laps: StravaLapApi[],
  accessToken: string
): Promise<"imported" | "updated" | "skipped"> {
  await ensureLocalSchema();
  const legacyId = `strava:${activity.id}`;
  const { activityType, subtype } = mapStravaSportType(
    activity.sport_type,
    activity.type,
    activity.workout_type
  );

  // Use athlete's local date so evening runs don't shift to tomorrow in UTC
  const workoutDate = (activity.start_date_local || activity.start_date).slice(0, 10);
  const startedAt = activity.start_date ? new Date(activity.start_date) : null;

  const distanceM =
    typeof activity.distance === "number" && activity.distance > 0
      ? activity.distance
      : null;

  let displayDistance: string | null = null;
  let displayUnit: string | null = null;
  if (distanceM != null) {
    if (activityType === "Swim") {
      displayUnit = "yd";
      displayDistance = String(Math.round(distanceM / YARD_METERS));
    } else {
      displayUnit = "mi";
      displayDistance = (distanceM / MILE_METERS).toFixed(2);
    }
  }

  const durationSec =
    typeof activity.moving_time === "number" && activity.moving_time > 0
      ? activity.moving_time
      : typeof activity.elapsed_time === "number" && activity.elapsed_time > 0
        ? activity.elapsed_time
        : null;

  const avgHr =
    typeof activity.average_heartrate === "number"
      ? Math.round(activity.average_heartrate)
      : null;
  const maxHr =
    typeof activity.max_heartrate === "number" ? Math.round(activity.max_heartrate) : null;

  const effort =
    typeof activity.perceived_exertion === "number"
      ? Math.min(10, Math.max(1, Math.round(activity.perceived_exertion)))
      : null;

  const noteParts = [activity.name?.trim(), activity.description?.trim()].filter(Boolean);
  const notes = noteParts.length > 0 ? noteParts.join("\n\n") : null;
  const externalUrl = `https://www.strava.com/activities/${activity.id}`;

  const equipmentId = await resolveEquipmentIdForStravaGear(
    activity.gear_id,
    activity.gear?.name,
    accessToken
  );

  // Check if already synced from Strava
  const existingByLegacy = await db
    .select({ id: workouts.id })
    .from(workouts)
    .where(eq(workouts.legacyId, legacyId))
    .limit(1);

  if (existingByLegacy.length > 0) {
    const workoutId = existingByLegacy[0].id;
    await db
      .update(workouts)
      .set({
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
        effort,
        equipmentId,
        notes,
        externalUrl,
        updatedAt: new Date(),
      })
      .where(eq(workouts.id, workoutId));

    if (laps.length > 0) {
      await replaceWorkoutLaps(workoutId, activityType, laps);
    }
    await upsertStravaWorkoutRoute(workoutId, activity);
    return "updated";
  }

  // Deduplication guard: skip if a non-Strava workout already exists on the same day
  // with matching activityType and very close distance/duration (e.g. from RunningAhead XML)
  const sameDay = await db
    .select({
      id: workouts.id,
      distanceM: workouts.distanceM,
      durationSec: workouts.durationSec,
    })
    .from(workouts)
    .where(and(eq(workouts.workoutDate, workoutDate), eq(workouts.activityType, activityType)));

  const isProbableDuplicate = sameDay.some((w) => {
    const distClose =
      distanceM != null && w.distanceM != null
        ? Math.abs(distanceM - w.distanceM) <= 250
        : distanceM == null && w.distanceM == null;
    const durClose =
      durationSec != null && w.durationSec != null
        ? Math.abs(durationSec - w.durationSec) <= 180
        : true;
    return distClose && durClose;
  });

  if (isProbableDuplicate) {
    return "skipped";
  }

  const [inserted] = await db
    .insert(workouts)
    .values({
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
      effort,
      equipmentId,
      notes,
      externalUrl,
      sourceChannel: "strava",
      intervalGroupName: laps.length > 1 ? "Strava Laps" : null,
    })
    .returning({ id: workouts.id });

  if (laps.length > 1) {
    await replaceWorkoutLaps(inserted.id, activityType, laps);
  }
  await upsertStravaWorkoutRoute(inserted.id, activity);

  return "imported";
}

async function upsertStravaWorkoutRoute(
  workoutId: string,
  activity: StravaActivityApi
) {
  const poly =
    activity.map?.polyline?.trim() ||
    activity.map?.summary_polyline?.trim() ||
    null;
  if (!poly) return;
  const pts = decodePolyline(poly);
  const bounds = getPolylineBounds(pts);
  if (!bounds || bounds.pointCount < 2) return;

  const elevationGainFt =
    typeof activity.total_elevation_gain === "number" &&
    activity.total_elevation_gain >= 0
      ? Math.round(activity.total_elevation_gain * 3.280839895 * 10) / 10
      : null;

  await db
    .insert(workoutRoutes)
    .values({
      workoutId,
      polyline: poly,
      elevationGainFt,
      minLat: bounds.minLat,
      maxLat: bounds.maxLat,
      minLng: bounds.minLng,
      maxLng: bounds.maxLng,
      startLat: bounds.startLat,
      startLng: bounds.startLng,
      pointCount: bounds.pointCount,
      source: "strava_api",
    })
    .onConflictDoUpdate({
      target: workoutRoutes.workoutId,
      set: {
        polyline: poly,
        elevationGainFt: sql`COALESCE(${elevationGainFt}, ${workoutRoutes.elevationGainFt})`,
        minLat: bounds.minLat,
        maxLat: bounds.maxLat,
        minLng: bounds.minLng,
        maxLng: bounds.maxLng,
        startLat: bounds.startLat,
        startLng: bounds.startLng,
        pointCount: bounds.pointCount,
      },
    });
}

async function replaceWorkoutLaps(
  workoutId: string,
  activityType: string,
  laps: StravaLapApi[]
) {
  await db.delete(workoutIntervals).where(eq(workoutIntervals.workoutId, workoutId));
  const rows = laps.map((lap, idx) => {
    const dM = typeof lap.distance === "number" && lap.distance > 0 ? lap.distance : null;
    let displayDistance: string | null = null;
    let displayUnit: string | null = null;
    if (dM != null) {
      if (activityType === "Swim") {
        displayUnit = "yd";
        displayDistance = String(Math.round(dM / YARD_METERS));
      } else {
        displayUnit = "mi";
        displayDistance = (dM / MILE_METERS).toFixed(2);
      }
    }
    const dur =
      typeof lap.moving_time === "number" && lap.moving_time > 0
        ? lap.moving_time
        : typeof lap.elapsed_time === "number" && lap.elapsed_time > 0
          ? lap.elapsed_time
          : null;
    return {
      workoutId,
      seqOrder: lap.lap_index ?? idx + 1,
      intervalType: "Interval",
      distanceM: dM,
      displayDistance,
      displayUnit,
      durationSec: dur,
      avgHr:
        typeof lap.average_heartrate === "number" ? Math.round(lap.average_heartrate) : null,
      maxHr: typeof lap.max_heartrate === "number" ? Math.round(lap.max_heartrate) : null,
      notes: lap.name?.trim() || null,
    };
  });
  if (rows.length > 0) {
    await db.insert(workoutIntervals).values(rows);
  }
}

async function fetchStravaActivityAndLaps(
  activityId: string | number,
  accessToken: string
): Promise<{ activity: StravaActivityApi; laps: StravaLapApi[] }> {
  const actRes = await fetch(
    `${STRAVA_API_BASE}/activities/${activityId}?include_all_efforts=false`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!actRes.ok) {
    const text = await actRes.text();
    throw new Error(`Failed to fetch Strava activity ${activityId} (${actRes.status}): ${text}`);
  }
  const activity = (await actRes.json()) as StravaActivityApi;

  let laps: StravaLapApi[] = [];
  try {
    const lapsRes = await fetch(`${STRAVA_API_BASE}/activities/${activityId}/laps`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (lapsRes.ok) {
      const parsed = await lapsRes.json();
      if (Array.isArray(parsed)) laps = parsed as StravaLapApi[];
    }
  } catch {
    // Non-fatal: save workout even if laps call fails
  }

  return { activity, laps };
}

export async function syncStravaActivityById(
  activityId: string | number
): Promise<"imported" | "updated" | "skipped"> {
  const { accessToken, connection } = await getValidStravaToken();
  const { activity, laps } = await fetchStravaActivityAndLaps(activityId, accessToken);

  const actDate = (activity.start_date_local || activity.start_date).slice(0, 10);
  if (connection.syncAfterDate && actDate < connection.syncAfterDate) {
    return "skipped";
  }

  const outcome = await upsertStravaActivity(activity, laps, accessToken);
  await db
    .update(stravaConnections)
    .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
    .where(eq(stravaConnections.athleteId, connection.athleteId));
  return outcome;
}

export async function deleteStravaActivityById(activityId: string | number): Promise<boolean> {
  await ensureLocalSchema();
  const legacyId = `strava:${activityId}`;
  const deleted = await db
    .delete(workouts)
    .where(eq(workouts.legacyId, legacyId))
    .returning({ id: workouts.id });
  return deleted.length > 0;
}

export async function syncRecentStravaActivities(options?: {
  afterDate?: string;
  maxPages?: number;
}): Promise<{
  imported: number;
  updated: number;
  skipped: number;
  errors: string[];
}> {
  const { accessToken, connection } = await getValidStravaToken();
  const cutoffDate = options?.afterDate || connection.syncAfterDate;
  const afterEpoch = cutoffDate
    ? Math.floor(new Date(`${cutoffDate}T00:00:00Z`).getTime() / 1000) - 86400
    : Math.floor((Date.now() - 30 * 86400 * 1000) / 1000);

  const maxPages = options?.maxPages ?? 3;
  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (let page = 1; page <= maxPages; page++) {
    const res = await fetch(
      `${STRAVA_API_BASE}/athlete/activities?after=${afterEpoch}&per_page=50&page=${page}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Strava activities list failed (${res.status}): ${body}`);
    }

    const list = (await res.json()) as StravaActivityApi[];
    if (!Array.isArray(list) || list.length === 0) break;

    for (const summary of list) {
      const actDate = (summary.start_date_local || summary.start_date).slice(0, 10);
      if (cutoffDate && actDate < cutoffDate) {
        skipped++;
        continue;
      }

      try {
        const { activity, laps } = await fetchStravaActivityAndLaps(summary.id, accessToken);
        const outcome = await upsertStravaActivity(activity, laps, accessToken);
        if (outcome === "imported") imported++;
        else if (outcome === "updated") updated++;
        else skipped++;
      } catch (err) {
        errors.push(
          `Activity ${summary.id}: ${err instanceof Error ? err.message : "Sync failed"}`
        );
      }
    }

    if (list.length < 50) break;
  }

  await db
    .update(stravaConnections)
    .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
    .where(eq(stravaConnections.athleteId, connection.athleteId));

  return { imported, updated, skipped, errors };
}

export async function registerStravaWebhook(callbackUrl: string): Promise<{
  subscriptionId: string;
}> {
  const conn = await getStravaConnection();
  if (!conn) throw new Error("Connect Strava first before registering a webhook.");

  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  const verifyToken = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN?.trim();
  if (!clientId || !clientSecret || !verifyToken) {
    throw new Error(
      "STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, and STRAVA_WEBHOOK_VERIFY_TOKEN are required."
    );
  }

  // Check if subscription already exists
  const checkRes = await fetch(
    `${STRAVA_API_BASE}/push_subscriptions?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}`
  );
  if (checkRes.ok) {
    const existing = (await checkRes.json()) as Array<{ id: number; callback_url: string }>;
    if (Array.isArray(existing) && existing.length > 0) {
      const subId = String(existing[0].id);
      await db
        .update(stravaConnections)
        .set({ webhookSubscriptionId: subId, updatedAt: new Date() })
        .where(eq(stravaConnections.athleteId, conn.athleteId));
      return { subscriptionId: subId };
    }
  }

  const form = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    callback_url: callbackUrl,
    verify_token: verifyToken,
  });

  const res = await fetch(`${STRAVA_API_BASE}/push_subscriptions`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Strava webhook registration failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { id: number };
  const subscriptionId = String(data.id);

  await db
    .update(stravaConnections)
    .set({ webhookSubscriptionId: subscriptionId, updatedAt: new Date() })
    .where(eq(stravaConnections.athleteId, conn.athleteId));

  return { subscriptionId };
}
