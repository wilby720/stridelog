/**
 * Development-only authentication bypass helper.
 *
 * Strictly impossible to enable in production:
 * - Requires NODE_ENV === "development"
 * - Requires DEV_BYPASS_AUTH === "true"
 * - Requires AUTH_GOOGLE_ID to be unset
 */
export function isDevAuthBypassEnabled(): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  if (process.env.DEV_BYPASS_AUTH !== "true") return false;
  if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_ID.trim().length > 0) {
    return false;
  }
  return true;
}

export function isAllowedOwnerEmail(email: string | null | undefined): boolean {
  const allowed = process.env.ALLOWED_GOOGLE_EMAIL?.trim().toLowerCase();
  if (!allowed || !email) return false;
  return email.trim().toLowerCase() === allowed;
}

export function isAllowedOwnerSub(sub: string | null | undefined): boolean {
  const allowedSub = process.env.ALLOWED_GOOGLE_SUB?.trim();
  if (!allowedSub) return true; // optional pinning
  return sub === allowedSub;
}
