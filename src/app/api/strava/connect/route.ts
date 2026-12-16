import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerApiStatus } from "@/lib/require-owner";
import { getStravaAuthorizeUrl, isStravaConfigured } from "@/lib/strava";

export async function GET(request: NextRequest) {
  const authz = await requireOwnerApiStatus();
  if (!authz.ok) {
    return NextResponse.json(
      { error: authz.status === 403 ? "Forbidden" : "Unauthorized" },
      { status: authz.status }
    );
  }

  const origin = request.nextUrl.origin;
  if (!isStravaConfigured()) {
    return NextResponse.redirect(
      new URL("/settings?strava_error=missing_credentials", origin)
    );
  }

  const state = crypto.randomBytes(24).toString("hex");
  const authUrl = getStravaAuthorizeUrl(origin, state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set("strava_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
  return response;
}
