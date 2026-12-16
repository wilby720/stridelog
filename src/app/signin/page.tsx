import { redirect } from "next/navigation";
import { ShieldCheck, Lock } from "lucide-react";
import { signIn } from "@/auth";
import { getAuthenticatedOwner } from "@/lib/require-owner";
import { sanitizeCallbackUrl } from "@/lib/security";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const owner = await getAuthenticatedOwner();
  if (owner) {
    redirect("/");
  }

  const params = await searchParams;
  const error = params.error;
  const callbackUrl = sanitizeCallbackUrl(params.callbackUrl);
  const googleConfigured = Boolean(
    process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
  );

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl backdrop-blur">
        <div className="flex items-center gap-3 mb-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">
              Personal Training Log
            </h1>
            <p className="text-sm text-slate-400">Private archive · Owner access only</p>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
            {error === "AccessDenied"
              ? "Access denied. This Google account is not on the owner allowlist."
              : "Authentication failed. Please try signing in with your authorized Google account."}
          </div>
        )}

        {!googleConfigured ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200 space-y-2">
            <p className="font-medium">Google OAuth credentials not configured yet.</p>
            <p className="text-xs text-amber-200/80">
              Set <code className="font-mono">AUTH_GOOGLE_ID</code>,{" "}
              <code className="font-mono">AUTH_GOOGLE_SECRET</code>, and{" "}
              <code className="font-mono">ALLOWED_GOOGLE_EMAIL</code> in your environment
              variables to enable Google sign-in.
            </p>
          </div>
        ) : (
          <form
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: callbackUrl });
            }}
          >
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow hover:bg-slate-100 transition cursor-pointer"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              Sign in with Google
            </button>
          </form>
        )}

        <div className="mt-6 flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>Protected by Google OAuth 2.0 + single-owner email allowlist.</span>
        </div>
      </div>
    </main>
  );
}
