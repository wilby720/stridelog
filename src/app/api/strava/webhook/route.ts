import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { after, NextResponse } from "next/server";
import {
  deleteStravaActivityById,
  getStravaConnection,
  syncStravaActivityById,
} from "@/lib/strava";

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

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

  // If a webhook subscription ID is recorded, verify it matches
  if (
    conn.webhookSubscriptionId &&
    payload.subscription_id &&
    String(payload.subscription_id) !== conn.webhookSubscriptionId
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
        await deleteStravaActivityById(activityId);
      } else if (aspect === "create" || aspect === "update") {
        await syncStravaActivityById(activityId);
      }
      revalidatePath("/");
      revalidatePath("/calendar");
      revalidatePath("/log");
      revalidatePath("/equipment");
    } catch (err) {
      console.error(`Strava webhook sync failed for activity ${activityId}:`, err);
    }
  });

  return NextResponse.json({ ok: true });
}
