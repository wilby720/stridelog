import { after, NextResponse } from "next/server";
import { revalidateTrainingViews } from "@/lib/revalidate";
import { timingSafeMatch } from "@/lib/security";
import {
  deleteStravaActivityById,
  getStravaConnection,
  syncStravaActivityById,
  verifyStravaActivityDeleted,
} from "@/lib/strava";

/**
 * Strava Webhook Subscription Validation Handshake (GET)
 */
export async function GET(request: Request) {
  const expectedToken = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN?.trim();
  if (!expectedToken) {
    return NextResponse.json({ error: "Webhook verify token not configured" }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const verifyToken = searchParams.get("hub.verify_token") || "";
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && challenge && timingSafeMatch(verifyToken, expectedToken)) {
    return NextResponse.json({ "hub.challenge": challenge });
  }

  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

interface StravaWebhookEvent {
  aspect_type?: "create" | "update" | "delete";
  object_type?: "activity" | "athlete";
  object_id?: number;
  owner_id?: number;
  subscription_id?: number;
}

/**
 * Strava Real-Time Activity Event Receiver (POST)
 * Responds within Strava's 2-second requirement and performs sync via Next.js `after()`.
 */
export async function POST(request: Request) {
  let payload: StravaWebhookEvent;
  try {
    payload = (await request.json()) as StravaWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const conn = await getStravaConnection();
  if (!conn) {
    return NextResponse.json({ ok: true, ignored: "not_connected" });
  }

  // Strictly accept events only for the connected owner athlete
  if (!payload.owner_id || String(payload.owner_id) !== conn.athleteId) {
    return NextResponse.json({ error: "Unauthorized athlete" }, { status: 403 });
  }

  // Require an active registered webhook subscription and strict subscription_id match
  if (
    !conn.webhookSubscriptionId ||
    payload.subscription_id == null ||
    !timingSafeMatch(String(payload.subscription_id), conn.webhookSubscriptionId)
  ) {
    return NextResponse.json({ error: "Subscription mismatch" }, { status: 403 });
  }

  if (payload.object_type !== "activity" || !payload.object_id) {
    return NextResponse.json({ ok: true, ignored: "non_activity" });
  }

  const activityId = payload.object_id;
  const aspect = payload.aspect_type;

  after(async () => {
    try {
      if (aspect === "delete") {
        const confirmedDeleted = await verifyStravaActivityDeleted(activityId);
        if (!confirmedDeleted) {
          console.warn(
            `Ignoring unverified Strava webhook delete for activity ${activityId} (still exists on Strava).`
          );
          return;
        }
        await deleteStravaActivityById(activityId);
      } else if (aspect === "create" || aspect === "update") {
        await syncStravaActivityById(activityId);
      }
      revalidateTrainingViews();
    } catch (err) {
      console.error(`Strava webhook sync failed for activity ${activityId}:`, err);
    }
  });

  return NextResponse.json({ ok: true });
}
