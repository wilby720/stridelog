import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isAllowedOwnerEmail, isAllowedOwnerSub } from "@/lib/auth-mode";

export const { handlers, auth, signIn, signOut } = NextAuth({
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
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return false;
      const emailVerified = Boolean(
        (profile as { email_verified?: boolean } | undefined)?.email_verified
      );
      if (!emailVerified) return false;

      const email = profile?.email;
      if (!isAllowedOwnerEmail(email)) return false;

      if (!isAllowedOwnerSub(account.providerAccountId)) return false;

      return true;
    },
    async jwt({ token, account }) {
      if (account?.providerAccountId) {
        token.googleSub = account.providerAccountId;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && typeof token.googleSub === "string") {
        (session.user as { googleSub?: string }).googleSub = token.googleSub;
      }
      return session;
    },
  },
});
