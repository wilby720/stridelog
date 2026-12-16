import { eq } from "drizzle-orm";
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Database,
  ShieldCheck,
  CloudUpload,
} from "lucide-react";
import { db, ensureLocalSchema } from "@/db";
import { equipment } from "@/db/schema";
import { requireOwner } from "@/lib/require-owner";
import { getLocalTodayIso } from "@/lib/dates";
import { getInvitedUsersList } from "@/lib/queries";
import { getStravaConnection, isStravaConfigured } from "@/lib/strava";
import { AppShell } from "@/components/AppShell";
import { SharedAccessCard } from "@/components/SharedAccessCard";
import { StravaSettingsCard } from "@/components/StravaSettingsCard";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ strava?: string; strava_error?: string }>;
}) {
  const owner = await requireOwner();
  await ensureLocalSchema();
  const [params, stravaConn, activeGearRows, invitedUsersList] = await Promise.all([
    searchParams,
    getStravaConnection(),
    db
      .select({
        id: equipment.id,
        name: equipment.name,
        activityType: equipment.activityType,
        stravaGearId: equipment.stravaGearId,
      })
      .from(equipment)
      .where(eq(equipment.retired, false)),
    getInvitedUsersList(),
  ]);

  const stravaBanner =
    params.strava === "connected"
      ? { type: "success" as const, text: "Strava connected! Click Sync Now to import activities." }
      : params.strava_error
        ? { type: "error" as const, text: `Strava connection error: ${params.strava_error}` }
        : null;

  const hasRemoteDb = Boolean(
    process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith("pglite://")
  );
  const hasGoogleOAuth = Boolean(
    process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
  );
  const hasAllowedEmail = Boolean(process.env.ALLOWED_GOOGLE_EMAIL?.trim());
  const hasAllowedSub = Boolean(process.env.ALLOWED_GOOGLE_SUB?.trim());

  const checks = [
    {
      label: "Google OAuth 2.0 Credentials",
      ok: hasGoogleOAuth,
      detail: hasGoogleOAuth
        ? "AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are configured."
        : "Not set yet — running with local dev bypass. Add credentials in Google Cloud Console before deploying.",
    },
    {
      label: "Single-Owner Email Allowlist",
      ok: hasAllowedEmail,
      detail: hasAllowedEmail
        ? `Locked strictly to ${process.env.ALLOWED_GOOGLE_EMAIL}`
        : "Set ALLOWED_GOOGLE_EMAIL to your Gmail address.",
    },
    {
      label: "Database Connection",
      ok: hasRemoteDb,
      detail: hasRemoteDb
        ? "Connected to remote PostgreSQL (DATABASE_URL)."
        : "Using local embedded PostgreSQL in ./.data/pglite (ready to switch to Neon PostgreSQL via DATABASE_URL).",
    },
    {
      label: "Immutable Google Subject Pinning (Optional)",
      ok: hasAllowedSub,
      detail: hasAllowedSub
        ? "ALLOWED_GOOGLE_SUB is pinned."
        : owner.googleSub
          ? `Your Google sub ID is ${owner.googleSub} — you can pin ALLOWED_GOOGLE_SUB to this value.`
          : "Available after your first Google sign-in.",
    },
  ];

  return (
    <AppShell owner={owner} activePath="/settings">
      <div className="max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Backup & Security
          </h1>
          <p className="text-sm text-slate-500">
            Export your entire training archive anytime and verify Google OAuth + Neon deployment
            readiness.
          </p>
        </div>

        {/* Shared Read-Only Access */}
        <SharedAccessCard users={invitedUsersList} />

        {/* Strava Automatic Import */}
        <StravaSettingsCard
          configured={isStravaConfigured()}
          webhookTokenConfigured={Boolean(process.env.STRAVA_WEBHOOK_VERIFY_TOKEN?.trim())}
          defaultDate={getLocalTodayIso()}
          connection={
            stravaConn
              ? {
                  athleteId: stravaConn.athleteId,
                  athleteName: stravaConn.athleteName,
                  syncAfterDate: stravaConn.syncAfterDate,
                  lastSyncedAt: stravaConn.lastSyncedAt?.toISOString() ?? null,
                  webhookSubscriptionId: stravaConn.webhookSubscriptionId,
                }
              : null
          }
          activeGear={activeGearRows}
          statusBanner={stravaBanner}
        />

        {/* One-Click Data Export */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Download className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Own Your Data — Full Archive Export
            </h2>
          </div>
          <p className="text-sm text-slate-600">
            Download a complete snapshot of every workout, split, shoe, course, race placement, and
            weight reading. Zero platform lock-in.
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href="/api/export?format=json"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition"
            >
              <Download className="h-4 w-4" />
              Download Full JSON Backup
            </a>
            <a
              href="/api/export?format=csv"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Download className="h-4 w-4" />
              Download Workouts CSV
            </a>
          </div>
        </section>

        {/* Security & Environment Posture */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Security & Deployment Checklist
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {checks.map((chk) => (
              <div key={chk.label} className="py-3 flex items-start gap-3">
                {chk.ok ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-sm font-semibold text-slate-900">{chk.label}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{chk.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Publishing Guide */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <CloudUpload className="h-5 w-5 text-sky-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Publishing to Vercel + Neon PostgreSQL ($0/mo)
            </h2>
          </div>
          <ol className="list-decimal list-inside space-y-2.5 text-sm text-slate-700">
            <li>
              <strong>Create a Neon PostgreSQL database</strong> at{" "}
              <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">neon.tech</span>{" "}
              (Free tier, 500 MB, auto-wakes from idle) and copy the pooled{" "}
              <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">DATABASE_URL</code>.
            </li>
            <li>
              <strong>Create Google OAuth credentials</strong> in Google Cloud Console →{" "}
              <em>APIs & Services → Credentials → OAuth Client ID (Web Application)</em>. Set Consent
              Screen to <em>Testing</em> and add only your Gmail address as a Test User. Add{" "}
              <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                https://your-app.vercel.app/api/auth/callback/google
              </code>{" "}
              as an Authorized Redirect URI.
            </li>
            <li>
              <strong>Push schema & import your XML into Neon</strong> locally once:
              <pre className="mt-1.5 rounded-xl bg-slate-950 text-emerald-300 p-3 text-xs overflow-x-auto">
                {`DATABASE_URL="postgresql://..." npm run db:migrate\nDATABASE_URL="postgresql://..." npm run import:xml\nDATABASE_URL="postgresql://..." npm run verify:xml`}
              </pre>
            </li>
            <li>
              <strong>Deploy to Vercel</strong>: Push this repository (private GitHub repo; XML &{" "}
              <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">.env.local</code> are
              already gitignored) and set{" "}
              <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">DATABASE_URL</code>,{" "}
              <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">AUTH_SECRET</code>,{" "}
              <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">AUTH_GOOGLE_ID</code>,{" "}
              <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">AUTH_GOOGLE_SECRET</code>,
              and{" "}
              <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">ALLOWED_GOOGLE_EMAIL</code>{" "}
              in Vercel Environment Variables.
            </li>
          </ol>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 flex items-center gap-2">
            <Database className="h-4 w-4 text-slate-500 shrink-0" />
            <span>
              Re-running <code className="font-mono">npm run import:xml</code> with a newer
              RunningAhead export is idempotent — it skips already-imported IDs and only adds new
              workouts.
            </span>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
