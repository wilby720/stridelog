import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db, ensureLocalSchema } from "@/db";
import { invitedUsers } from "@/db/schema";
import {
  getDevBypassRole,
  isAllowedOwnerEmail,
  isAllowedOwnerSub,
  isDevAuthBypassEnabled,
  type UserRole,
} from "@/lib/auth-mode";

export interface AuthenticatedUser {
  email: string;
  name: string;
  image?: string | null;
  googleSub?: string | null;
  role: UserRole;
  isOwner: boolean;
  isDevBypass: boolean;
}

/** @deprecated Alias kept for compatibility; includes `role` and `isOwner`. */
export type AuthenticatedOwner = AuthenticatedUser;

const LAST_SEEN_THROTTLE_MS = 15 * 60 * 1000;

/**
 * Resolves and validates the current user once per request (memoized via React `cache()`).
 * For invited viewers, verifies live status in `invited_users` so revocations take effect immediately.
 */
const resolveAuthenticatedUser = cache(async (): Promise<AuthenticatedUser | null> => {
  if (isDevAuthBypassEnabled()) {
    const role = getDevBypassRole();
    return {
      email:
        role === "owner"
          ? process.env.ALLOWED_GOOGLE_EMAIL?.trim() || "local-dev@localhost"
          : "viewer-preview@localhost",
      name: role === "owner" ? "Local Dev Mode" : "Read-Only Preview",
      image: null,
      googleSub: null,
      role,
      isOwner: role === "owner",
      isDevBypass: true,
    };
  }

  const session = await auth();
  const user = session?.user;
  const email = user?.email?.trim().toLowerCase();
  if (!email) return null;

  const googleSub = (user as { googleSub?: string }).googleSub ?? null;

  // 1. Primary owner
  if (isAllowedOwnerEmail(email)) {
    if (!isAllowedOwnerSub(googleSub)) return null;
    return {
      email: user!.email!,
      name: user!.name ?? user!.email!,
      image: user!.image,
      googleSub,
      role: "owner",
      isOwner: true,
      isDevBypass: false,
    };
  }

  // 2. Invited read-only viewer — live DB check ensures instant revocation
  await ensureLocalSchema();
  const [invite] = await db
    .select()
    .from(invitedUsers)
    .where(eq(invitedUsers.email, email))
    .limit(1);

  if (!invite || invite.status === "revoked") {
    return null;
  }

  if (invite.googleSub && googleSub && invite.googleSub !== googleSub) {
    return null;
  }

  // Throttled last_seen_at update (at most once per 15 min per viewer) to keep Neon writes minimal
  const now = new Date();
  if (!invite.lastSeenAt || now.getTime() - invite.lastSeenAt.getTime() > LAST_SEEN_THROTTLE_MS) {
    db.update(invitedUsers)
      .set({ lastSeenAt: now })
      .where(eq(invitedUsers.id, invite.id))
      .catch(() => {
        // Non-fatal telemetry update
      });
  }

  return {
    email: user!.email!,
    name: invite.name?.trim() || user!.name || user!.email!,
    image: user!.image,
    googleSub,
    role: "viewer",
    isOwner: false,
    isDevBypass: false,
  };
});

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  return resolveAuthenticatedUser();
}

export async function getAuthenticatedOwner(): Promise<AuthenticatedUser | null> {
  const user = await resolveAuthenticatedUser();
  return user?.isOwner ? user : null;
}

/**
 * Authorization guard for read-only Server Components & read queries.
 * Permits both the primary owner and active invited viewers.
 */
export async function requireViewer(): Promise<AuthenticatedUser> {
  const user = await resolveAuthenticatedUser();
  if (!user) {
    redirect("/signin");
  }
  return user;
}

/**
 * Authorization guard for owner-only Server Components (Settings, Workout Create/Edit,
 * Apple Health, Backup Export). Redirects unauthenticated users to `/signin` and viewers to `/`.
 */
export async function requireOwner(): Promise<AuthenticatedUser> {
  const user = await resolveAuthenticatedUser();
  if (!user) {
    redirect("/signin");
  }
  if (!user.isOwner) {
    redirect("/");
  }
  return user;
}

/**
 * Authorization guard for mutating Server Actions. Throws explicit error rather than redirecting.
 */
export async function requireOwnerAction(): Promise<AuthenticatedUser> {
  const user = await resolveAuthenticatedUser();
  if (!user) {
    throw new Error("Unauthorized: please sign in.");
  }
  if (!user.isOwner) {
    throw new Error("Forbidden: read-only accounts cannot modify training data.");
  }
  return user;
}

/**
 * Authorization guard for owner-only API routes.
 * Distinguishes unauthenticated (401) from authenticated read-only viewer (403).
 */
export async function requireOwnerApi(): Promise<AuthenticatedUser | null> {
  return getAuthenticatedOwner();
}

export async function requireOwnerApiStatus(): Promise<
  { ok: true; owner: AuthenticatedUser } | { ok: false; status: 401 | 403 }
> {
  const user = await resolveAuthenticatedUser();
  if (!user) return { ok: false, status: 401 };
  if (!user.isOwner) return { ok: false, status: 403 };
  return { ok: true, owner: user };
}
