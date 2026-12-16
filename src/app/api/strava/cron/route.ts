import { NextResponse } from "next/server";
import { revalidateTrainingViews } from "@/lib/revalidate";
import { timingSafeMatch } from "@/lib/security";
import { getStravaConnection, syncRecentStravaActivities } from "@/lib/strava";

/**
 * Optional daily Vercel Cron backstop for Strava sync.
 * Protected by `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }

  const authHeader = request.headers.get("authorization") ?? "";
  if (!timingSafeMatch(authHeader, `Bearer ${cronSecret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const conn = await getStravaConnection();
  if (!conn) {
    return NextResponse.json({ ok: true, skipped: "strava_not_connected" });
  }

  const result = await syncRecentStravaActivities({ maxPages: 2 });
  revalidateTrainingViews();

  return NextResponse.json({ ok: true, ...result });
}
