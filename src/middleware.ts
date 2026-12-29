import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import {
  getDevBypassRole,
  isAllowedOwnerEmail,
  isAllowedOwnerSub,
  isDevAuthBypassEnabled,
  type UserRole,
} from "@/lib/auth-mode";

const { auth } = NextAuth(authConfig);

function isOwnerOnlyPath(pathname: string): boolean {
  return (
    pathname === "/settings" ||
    pathname.startsWith("/settings/") ||
    pathname === "/plans" ||
    pathname.startsWith("/plans/") ||
    pathname.startsWith("/api/plans/") ||
    pathname === "/workouts/new" ||
    /^\/workouts\/[^/]+\/edit(?:\/|$)/.test(pathname) ||
    pathname === "/api/export" ||
    pathname === "/api/reports/export" ||
    pathname === "/api/strava/connect" ||
    pathname === "/api/strava/callback"
  );
}

export default auth((req) => {
  const { pathname } = req.nextUrl;

  // Always allow Auth.js endpoints, sign-in page, robots.txt,
  // and Strava server-to-server endpoints (which enforce their own token/secret checks)
  if (
    pathname.startsWith("/api/auth") ||
    pathname === "/api/strava/webhook" ||
    pathname === "/api/strava/cron" ||
    pathname === "/signin" ||
    pathname === "/robots.txt"
  ) {
    return NextResponse.next();
  }

  let role: UserRole | null = null;

  if (isDevAuthBypassEnabled()) {
    role = getDevBypassRole();
  } else {
    const session = req.auth;
    const email = session?.user?.email;
    const sessionUser = session?.user as
      | { googleSub?: string; role?: UserRole }
      | undefined;
    const googleSub = sessionUser?.googleSub;

    if (email && isAllowedOwnerEmail(email) && isAllowedOwnerSub(googleSub)) {
      role = "owner";
    } else if (email && sessionUser?.role === "viewer") {
      role = "viewer";
    }
  }

  if (!role) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const signInUrl = new URL("/signin", req.nextUrl.origin);
    signInUrl.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
    return NextResponse.redirect(signInUrl);
  }

  // Block read-only viewers from owner-only pages and endpoints at the edge
  if (role !== "owner" && isOwnerOnlyPath(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/", req.nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
