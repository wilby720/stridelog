"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { deletePlanAction, setPlanStatusAction } from "@/app/plans/actions";
import type { PlanSummaryRow } from "@/lib/plan-queries";
import {
  ITEM_STATUS_STYLES,
  PLAN_ACTIVITY_BADGE_STYLES,
  PLAN_STATUS_STYLES,
  PLAN_STATUSES,
  formatPlanDateRange,
  formatPlanItemTarget,
  type PlanStatus,
} from "@/lib/plan-schema";
import { metersToMiles } from "@/lib/units";

export function PlanHubClient({
  plans,
  todayIso,
}: {
  plans: PlanSummaryRow[];
  todayIso: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activePlan = plans.find((p) => p.status === "active") ?? null;

  function handleStatusChange(planId: string, nextStatus: PlanStatus) {
    setError(null);
    startTransition(async () => {
      const res = await setPlanStatusAction(planId, nextStatus);
      if (!res.ok) {
        setError(res.error);
      } else {
        router.refresh();
      }
    });
  }

  function handleDelete(planId: string) {
    setError(null);
    startTransition(async () => {
      const res = await deletePlanAction(planId);
      if (!res.ok) {
        setError(res.error);
      } else {
        setConfirmDeleteId(null);
        router.refresh();
      }
    });
  }

  if (plans.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-8 sm:p-10 shadow-sm">
        <div className="max-w-2xl">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700 mb-4">
            <ClipboardList className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            No training plans yet
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Build a 1 to 6 month training block combining runs, stationary bike, HIIT, stair climber, strength, and extended walks—organized as daily sessions that roll up automatically into weekly goals.
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="font-semibold text-slate-900">1. Export Holistic Dossier</div>
              <p className="mt-1 text-slate-600">
                StrideLog summarizes your recent load, PRs, body weight, and Apple Health readiness into a Gemini prompt.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="font-semibold text-slate-900">2. Collaborate in Gemini</div>
              <p className="mt-1 text-slate-600">
                Iterate directly with Gemini until the progression, modalities, and weekly targets fit your life.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="font-semibold text-slate-900">3. Import & Track Daily</div>
              <p className="mt-1 text-slate-600">
                Paste the validated JSON plan, check off sessions manually, and link logged workouts 1:1.
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/plans/new"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition shadow-sm"
            >
              <Sparkles className="h-4 w-4" />
              <span>Prepare Gemini Prompt</span>
            </Link>
            <Link
              href="/plans/new?tab=import"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Upload className="h-4 w-4" />
              <span>Import Plan JSON</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Active Plan Hero Card */}
      {activePlan && (
        <div className="rounded-2xl border border-emerald-200 bg-white shadow-sm overflow-hidden">
          <div className="bg-slate-950 px-6 py-5 text-white flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                  Active Plan
                </span>
                {activePlan.currentWeekNumber && (
                  <span className="text-xs font-medium text-slate-300">
                    Week {activePlan.currentWeekNumber} of {activePlan.weekCount}
                    {activePlan.currentWeekPhase ? ` · ${activePlan.currentWeekPhase}` : ""}
                  </span>
                )}
              </div>
              <h2 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-white">
                {activePlan.title}
              </h2>
              {activePlan.goalSummary && (
                <p className="mt-1 text-sm text-slate-300 max-w-2xl">
                  {activePlan.goalSummary}
                </p>
              )}
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
                <CalendarRange className="h-3.5 w-3.5" />
                <span>{formatPlanDateRange(activePlan.startDate, activePlan.endDate)}</span>
                <span>·</span>
                <span className="tabular-nums">
                  {activePlan.completedItems}/{activePlan.totalItems} sessions completed ({activePlan.completionPct}%)
                </span>
              </div>
            </div>

            <Link
              href={`/plans/${activePlan.id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition shrink-0"
            >
              <span>Open Workspace</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Today's Planned Activities */}
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Scheduled Today ({todayIso})
              </div>
              {activePlan.todayItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-4 text-sm text-slate-500">
                  No planned sessions scheduled for today.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activePlan.todayItems.map((it) => (
                    <Link
                      key={it.id}
                      href={`/plans/${activePlan.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 px-3.5 py-2.5 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              PLAN_ACTIVITY_BADGE_STYLES[it.activityType] ??
                              PLAN_ACTIVITY_BADGE_STYLES.Other
                            }`}
                          >
                            {it.activityType}
                          </span>
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {it.title}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {formatPlanItemTarget(it)}
                          {it.targetIntensity ? ` · ${it.targetIntensity}` : ""}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize shrink-0 ${
                          ITEM_STATUS_STYLES[it.status]
                        }`}
                      >
                        {it.status}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Current Week Goals Summary */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {activePlan.currentWeekNumber
                    ? `Week ${activePlan.currentWeekNumber} Goals Progress`
                    : "Weekly Goals"}
                </span>
                {activePlan.currentWeekRollup && (
                  <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                    {activePlan.currentWeekRollup.completionPct}% complete
                  </span>
                )}
              </div>

              {!activePlan.currentWeekRollup ||
              activePlan.currentWeekRollup.byActivity.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-4 text-sm text-slate-500">
                  No activities scheduled in the current week yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activePlan.currentWeekRollup.byActivity.map((g) => {
                    const metricText = g.hasDistanceTarget
                      ? `${metersToMiles(g.completedDistanceM).toFixed(1)} / ${metersToMiles(g.plannedDistanceM).toFixed(1)} mi`
                      : g.hasDurationTarget
                        ? `${Math.round(g.completedDurationSec / 60)} / ${Math.round(g.plannedDurationSec / 60)} min`
                        : `${g.completedSessions} / ${g.plannedSessions} sessions`;
                    const pct = g.hasDistanceTarget && g.plannedDistanceM > 0
                      ? Math.min(100, Math.round((g.completedDistanceM / g.plannedDistanceM) * 100))
                      : g.hasDurationTarget && g.plannedDurationSec > 0
                        ? Math.min(100, Math.round((g.completedDurationSec / g.plannedDurationSec) * 100))
                        : g.plannedSessions > 0
                          ? Math.min(100, Math.round((g.completedSessions / g.plannedSessions) * 100))
                          : 0;
                    return (
                      <div key={g.activityType} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">
                            {g.activityType}
                            <span className="ml-1.5 font-normal text-slate-500">
                              ({g.completedSessions}/{g.plannedSessions}x)
                            </span>
                          </span>
                          <span className="font-medium text-slate-700 tabular-nums">
                            {metricText}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* All Plans Table / Cards */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            All Training Plans ({plans.length})
          </h3>
          <span className="text-xs text-slate-500">
            Activating a plan archives any previously active plan.
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {plans.map((p) => (
            <div
              key={p.id}
              className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/60 transition"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/plans/${p.id}`}
                    className="text-base font-bold text-slate-900 hover:text-emerald-700 transition truncate"
                  >
                    {p.title}
                  </Link>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                      PLAN_STATUS_STYLES[p.status]
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
                {p.goalSummary && (
                  <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                    {p.goalSummary}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums">
                  <span>{formatPlanDateRange(p.startDate, p.endDate)}</span>
                  <span>{p.weekCount} weeks</span>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {p.completedItems}/{p.totalItems} sessions ({p.completionPct}%)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label={`Status for ${p.title}`}
                  value={p.status}
                  disabled={isPending}
                  onChange={(e) =>
                    handleStatusChange(p.id, e.target.value as PlanStatus)
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none"
                >
                  {PLAN_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st.charAt(0).toUpperCase() + st.slice(1)}
                    </option>
                  ))}
                </select>

                <Link
                  href={`/plans/${p.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  <span>Open</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>

                {confirmDeleteId === p.id ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDelete(p.id)}
                      className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 transition cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    title="Delete plan"
                    disabled={isPending}
                    onClick={() => setConfirmDeleteId(p.id)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-rose-600 hover:border-rose-200 transition cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
