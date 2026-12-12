import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireOwnerApi } from "@/lib/require-owner";
import { exchangeStravaCode } from "@/lib/strava";

export async function GET(request: Request) {
  const owner = await requireOwnerApi();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (error) {
    return NextResponse.redirect(
      new URL(`/settings?strava_error=${encodeURIComponent(error)}`, url.origin)
    );
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("strava_oauth_state")?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      new URL("/settings?strava_error=invalid_state", url.origin)
    );
  }

  try {
    await exchangeStravaCode(code);
    const res = NextResponse.redirect(new URL("/settings?strava=connected", url.origin));
    res.cookies.delete("strava_oauth_state");
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "token_exchange_failed";
    const res = NextResponse.redirect(
      new URL(`/settings?strava_error=${encodeURIComponent(msg.slice(0, 120))}`, url.origin)
    );
    res.cookies.delete("strava_oauth_state");
    return res;
  }
}
