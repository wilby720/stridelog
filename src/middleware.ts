import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  isAllowedOwnerEmail,
  isAllowedOwnerSub,
  isDevAuthBypassEnabled,
} from "@/lib/auth-mode";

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

  if (isDevAuthBypassEnabled()) {
    return NextResponse.next();
  }

  const session = req.auth;
  const email = session?.user?.email;
  const googleSub = (session?.user as { googleSub?: string } | undefined)?.googleSub;

  const isAuthorized = Boolean(
    email && isAllowedOwnerEmail(email) && isAllowedOwnerSub(googleSub)
  );

  if (!isAuthorized) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const signInUrl = new URL("/signin", req.nextUrl.origin);
    signInUrl.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
