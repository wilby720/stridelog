import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerApiStatus } from "@/lib/require-owner";
import { timingSafeMatch } from "@/lib/security";
import { exchangeStravaCode } from "@/lib/strava";

export async function GET(request: NextRequest) {
  const authz = await requireOwnerApiStatus();
  if (!authz.ok) {
    return NextResponse.json(
      { error: authz.status === 403 ? "Forbidden" : "Unauthorized" },
      { status: authz.status }
    );
  }

  const origin = request.nextUrl.origin;
  const error = request.nextUrl.searchParams.get("error");
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");

  if (error) {
    return NextResponse.redirect(
      new URL(`/settings?strava_error=${encodeURIComponent(error)}`, origin)
    );
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("strava_oauth_state")?.value;

  if (!code || !state || !expectedState || !timingSafeMatch(state, expectedState)) {
    return NextResponse.redirect(
      new URL("/settings?strava_error=invalid_state", origin)
    );
  }

  try {
    await exchangeStravaCode(code);
    const res = NextResponse.redirect(new URL("/settings?strava=connected", origin));
    res.cookies.delete("strava_oauth_state");
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "token_exchange_failed";
    const res = NextResponse.redirect(
      new URL(`/settings?strava_error=${encodeURIComponent(msg.slice(0, 120))}`, origin)
    );
    res.cookies.delete("strava_oauth_state");
    return res;
  }
}
