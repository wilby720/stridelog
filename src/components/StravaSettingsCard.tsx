"use client";

import { useEffect, useState, useTransition } from "react";
import {
  RefreshCw,
  Link2,
  Unlink,
  CheckCircle2,
  AlertTriangle,
  Webhook,
  Save,
} from "lucide-react";
import {
  disconnectStravaAction,
  registerStravaWebhookAction,
  syncStravaNowAction,
  updateEquipmentStravaGearIdAction,
  updateStravaSyncDateAction,
} from "@/app/actions";

interface StravaSettingsCardProps {
  configured: boolean;
  webhookTokenConfigured: boolean;
  defaultDate: string;
  connection: {
    athleteId: string;
    athleteName: string | null;
    syncAfterDate: string;
    lastSyncedAt: string | null;
    webhookSubscriptionId: string | null;
  } | null;
  activeGear: Array<{
    id: string;
    name: string;
    activityType: string;
    stravaGearId: string | null;
  }>;
  statusBanner?: { type: "success" | "error"; text: string } | null;
}

export function StravaSettingsCard({
  configured,
  webhookTokenConfigured,
  defaultDate,
  connection,
  activeGear,
  statusBanner,
}: StravaSettingsCardProps) {
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [syncDate, setSyncDate] = useState(connection?.syncAfterDate ?? defaultDate);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(
    statusBanner ?? null
  );
  const [gearInputs, setGearInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(activeGear.map((g) => [g.id, g.stravaGearId ?? ""]))
  );

  useEffect(() => {
    setSyncDate(connection?.syncAfterDate ?? defaultDate);
  }, [connection?.syncAfterDate, defaultDate]);

  useEffect(() => {
    setGearInputs(Object.fromEntries(activeGear.map((g) => [g.id, g.stravaGearId ?? ""])));
  }, [activeGear]);

  const busy = isPending || pendingAction !== null;

  function handleSyncNow() {
    setMessage(null);
    setPendingAction("sync");
    startTransition(async () => {
      try {
        const res = await syncStravaNowAction(syncDate);
        const errNote = res.errors.length > 0 ? ` (${res.errors.length} errors)` : "";
        setMessage({
          type: res.errors.length > 0 ? "error" : "success",
          text: `Sync complete: ${res.imported} imported, ${res.updated} updated, ${res.skipped} skipped${errNote}.`,
        });
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Strava sync failed.",
        });
      } finally {
        setPendingAction(null);
      }
    });
  }

  function handleSaveCutoff() {
    setMessage(null);
    setPendingAction("cutoff");
    startTransition(async () => {
      try {
        await updateStravaSyncDateAction(syncDate);
        setMessage({ type: "success", text: `Updated sync cutoff date to ${syncDate}.` });
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to save cutoff date.",
        });
      } finally {
        setPendingAction(null);
      }
    });
  }

  function handleRegisterWebhook() {
    setMessage(null);
    setPendingAction("webhook");
    const callbackUrl = `${window.location.origin}/api/strava/webhook`;
    startTransition(async () => {
      try {
        const res = await registerStravaWebhookAction(callbackUrl);
        setMessage({
          type: "success",
          text: `Strava real-time webhook active (Subscription #${res.subscriptionId}).`,
        });
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Webhook registration failed.",
        });
      } finally {
        setPendingAction(null);
      }
    });
  }

  function handleDisconnect() {
    setMessage(null);
    setPendingAction("disconnect");
    startTransition(async () => {
      try {
        await disconnectStravaAction();
        setConfirmDisconnect(false);
        setMessage({ type: "success", text: "Disconnected Strava account and revoked webhook." });
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to disconnect Strava.",
        });
      } finally {
        setPendingAction(null);
      }
    });
  }

  function handleSaveGearId(equipmentId: string) {
    setMessage(null);
    setPendingAction(`gear:${equipmentId}`);
    startTransition(async () => {
      try {
        await updateEquipmentStravaGearIdAction(equipmentId, gearInputs[equipmentId] ?? "");
        setMessage({ type: "success", text: "Saved Strava Gear ID mapping." });
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to save gear mapping.",
        });
      } finally {
        setPendingAction(null);
      }
    });
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-orange-500 text-white text-xs font-bold">
              S
            </span>
            <h2 className="text-base font-semibold text-slate-900">
              Strava Automatic Import
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Automatically import new runs, rides, swims, splits, HR, and gear from Strava via
            real-time webhooks + daily cron backstop.
          </p>
        </div>

        {connection ? (
          <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Connected: {connection.athleteName || `Athlete #${connection.athleteId}`}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600">
            Not Connected
          </span>
        )}
      </div>

      {message && (
        <div
          className={`rounded-xl border p-3 text-xs font-medium ${
            message.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {message.text}
        </div>
      )}

      {!configured ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 space-y-2">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>Add your Strava API credentials to enable sync</span>
          </div>
          <ol className="list-decimal list-inside space-y-1 text-amber-900/90">
            <li>
              Visit{" "}
              <a
                href="https://www.strava.com/settings/api"
                target="_blank"
                rel="noreferrer"
                className="underline font-medium"
              >
                strava.com/settings/api
              </a>{" "}
              and create a personal API application (set Authorization Callback Domain to{" "}
              <code className="font-mono bg-white/80 px-1 rounded">localhost</code> for dev or your
              Vercel domain for prod).
            </li>
            <li>
              Set <code className="font-mono bg-white/80 px-1 rounded">STRAVA_CLIENT_ID</code>,{" "}
              <code className="font-mono bg-white/80 px-1 rounded">STRAVA_CLIENT_SECRET</code>, and{" "}
              <code className="font-mono bg-white/80 px-1 rounded">STRAVA_WEBHOOK_VERIFY_TOKEN</code>{" "}
              in <code className="font-mono bg-white/80 px-1 rounded">.env.local</code> (and Vercel
              Environment Variables).
            </li>
          </ol>
        </div>
      ) : !connection ? (
        <div>
          <a
            href="/api/strava/connect"
            className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-500 transition"
          >
            <Link2 className="h-4 w-4" />
            Connect Strava Account
          </a>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Controls Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Only sync activities on or after
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={syncDate}
                  onChange={(e) => setSyncDate(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm tabular-nums"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveCutoff}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {pendingAction === "cutoff" ? "Saving..." : "Save"}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Prevents re-importing historical RunningAhead workouts.
              </p>
            </div>

            <div className="flex flex-col justify-between gap-2">
              <div className="text-xs text-slate-500">
                Last synced:{" "}
                <span className="font-medium text-slate-800">
                  {connection.lastSyncedAt
                    ? new Date(connection.lastSyncedAt).toLocaleString()
                    : "Never"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSyncNow}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${pendingAction === "sync" ? "animate-spin" : ""}`}
                  />
                  {pendingAction === "sync" ? "Syncing..." : "Sync Now"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRegisterWebhook}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  <Webhook className="h-3.5 w-3.5 text-emerald-600" />
                  {pendingAction === "webhook"
                    ? "Registering..."
                    : connection.webhookSubscriptionId
                      ? `Webhook Active (#${connection.webhookSubscriptionId})`
                      : "Enable Real-Time Webhook"}
                </button>
                {confirmDisconnect ? (
                  <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1">
                    <span className="text-[11px] font-semibold text-rose-800">Disconnect?</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDisconnect(false)}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDisconnect}
                      className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                    >
                      {pendingAction === "disconnect" ? "Disconnecting..." : "Confirm"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDisconnect(true)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                )}
              </div>
              {!webhookTokenConfigured && (
                <p className="text-[11px] text-amber-700">
                  Set <code className="font-mono">STRAVA_WEBHOOK_VERIFY_TOKEN</code> before enabling
                  real-time webhooks on Vercel.
                </p>
              )}
            </div>
          </div>

          {/* Active Gear -> Strava Gear ID Mapping */}
          {activeGear.length > 0 && (
            <div className="space-y-2.5">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Gear Auto-Link (Active Shoes &amp; Bikes)
                </h3>
                <p className="text-xs text-slate-500">
                  Matching gear names auto-link on first sync, or paste a Strava Gear ID (e.g.{" "}
                  <code className="font-mono">g12345678</code>) to link manually.
                </p>
              </div>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
                {activeGear.map((g) => (
                  <div
                    key={g.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">{g.name}</span>
                      <span className="ml-2 text-slate-400">{g.activityType}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={gearInputs[g.id] ?? ""}
                        onChange={(e) =>
                          setGearInputs((prev) => ({ ...prev, [g.id]: e.target.value }))
                        }
                        placeholder="Strava Gear ID (e.g. g12345)"
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-mono w-48"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveGearId(g.id)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                      >
                        {pendingAction === `gear:${g.id}` ? "Saving..." : "Save"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
