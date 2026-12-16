import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { isAllowedOwnerEmail, type UserRole } from "@/lib/auth-mode";

/**
 * Edge-safe Auth.js v5 configuration (no Node/database imports).
 * Used directly by `src/middleware.ts` and extended in `src/auth.ts` with DB invite verification.
 */
export const authConfig = {
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID || "unconfigured-google-client-id",
      clientSecret: process.env.AUTH_GOOGLE_SECRET || "unconfigured-google-client-secret",
      authorization: {
        params: {
          prompt: "select_account",
        },
      },
    }),
  ],
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  pages: {
    signIn: "/signin",
    error: "/signin",
  },
  callbacks: {
    async jwt({ token, account }) {
      if (account?.providerAccountId) {
        token.googleSub = account.providerAccountId;
        token.role = isAllowedOwnerEmail(token.email) ? "owner" : "viewer";
      } else if (!token.role && token.email) {
        // Backfill role for existing pre-RBAC sessions
        token.role = isAllowedOwnerEmail(token.email) ? "owner" : "viewer";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        if (typeof token.googleSub === "string") {
          (session.user as { googleSub?: string }).googleSub = token.googleSub;
        }
        if (token.role === "owner" || token.role === "viewer") {
          (session.user as { role?: UserRole }).role = token.role;
        }
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
