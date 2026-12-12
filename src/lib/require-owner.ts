import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  isAllowedOwnerEmail,
  isAllowedOwnerSub,
  isDevAuthBypassEnabled,
} from "@/lib/auth-mode";

export interface AuthenticatedOwner {
  email: string;
  name: string;
  image?: string | null;
  googleSub?: string | null;
  isDevBypass: boolean;
}

export async function getAuthenticatedOwner(): Promise<AuthenticatedOwner | null> {
  if (isDevAuthBypassEnabled()) {
    return {
      email: process.env.ALLOWED_GOOGLE_EMAIL?.trim() || "local-dev@localhost",
      name: "Local Dev Mode",
      image: null,
      googleSub: null,
      isDevBypass: true,
    };
  }

  const session = await auth();
  const user = session?.user;
  if (!user?.email) return null;

  const googleSub = (user as { googleSub?: string }).googleSub ?? null;
  if (!isAllowedOwnerEmail(user.email)) return null;
  if (!isAllowedOwnerSub(googleSub)) return null;

  return {
    email: user.email,
    name: user.name ?? user.email,
    image: user.image,
    googleSub,
    isDevBypass: false,
  };
}

/**
 * Defense-in-depth authorization guard for Server Components and Server Actions.
 * Always call before querying or mutating personal workout data.
 */
export async function requireOwner(): Promise<AuthenticatedOwner> {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    redirect("/signin");
  }
  return owner;
}

/**
 * Authorization guard for API route handlers (returns null so caller can return 401).
 */
export async function requireOwnerApi(): Promise<AuthenticatedOwner | null> {
  return getAuthenticatedOwner();
}
