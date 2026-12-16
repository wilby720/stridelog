import NextAuth from "next-auth";
import { eq } from "drizzle-orm";
import { authConfig } from "@/auth.config";
import { db, ensureLocalSchema } from "@/db";
import { invitedUsers } from "@/db/schema";
import { isAllowedOwnerEmail, isAllowedOwnerSub } from "@/lib/auth-mode";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return false;
      const emailVerified = Boolean(
        (profile as { email_verified?: boolean } | undefined)?.email_verified
      );
      if (!emailVerified) return false;

      const email = profile?.email?.trim().toLowerCase();
      if (!email) return false;

      // 1. Primary owner allowlist
      if (isAllowedOwnerEmail(email)) {
        return isAllowedOwnerSub(account.providerAccountId);
      }

      // 2. Invited read-only viewer check in database
      await ensureLocalSchema();
      const [invite] = await db
        .select()
        .from(invitedUsers)
        .where(eq(invitedUsers.email, email))
        .limit(1);

      if (!invite || invite.status === "revoked") {
        return false;
      }

      // Pin immutable Google subject ID on first sign-in to prevent recycled-email takeover
      const providerSub = account.providerAccountId;
      if (invite.googleSub && providerSub && invite.googleSub !== providerSub) {
        return false;
      }

      const now = new Date();
      await db
        .update(invitedUsers)
        .set({
          status: "active",
          googleSub: invite.googleSub ?? providerSub ?? null,
          name: invite.name?.trim() ? invite.name : (profile?.name?.trim() || null),
          acceptedAt: invite.acceptedAt ?? now,
          lastSeenAt: now,
        })
        .where(eq(invitedUsers.id, invite.id));

      return true;
    },
  },
});
