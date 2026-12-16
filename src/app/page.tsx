import Link from "next/link";
import {
  Activity,
  Bike,
  CalendarRange,
  Clock,
  FileText,
  Footprints,
  Trophy,
  ArrowRight,
  Flame,
  TrendingUp,
} from "lucide-react";
import { requireViewer } from "@/lib/require-owner";
import { getDashboardData } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { DashboardCharts } from "@/components/DashboardCharts";
import {
  ACTIVITY_BADGE_STYLES,
  formatDistance,
  formatDuration,
  formatPace,
} from "@/lib/units";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const owner = await requireViewer();
  const params = await searchParams;
  const parsedYear = params.year ? Number(params.year) : undefined;
  const data = await getDashboardData(
    parsedYear && Number.isFinite(parsedYear) ? parsedYear : undefined
  );

  const totalHours = (data.yearStats.totalDurationSec / 3600).toFixed(1);
  const maxWeeklyMiles = Math.max(
    1,
    ...data.weeklyRunStats.map((w) => w.miles)
  );

  return (
    <AppShell owner={owner} activePath="/">
      <div className="space-y-6">
        {/* Header + Year Picker */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Training Dashboard
            </h1>
            <p className="text-sm text-slate-500">
              {data.allTimeStats.totalWorkouts.toLocaleString()} lifetime workouts ·{" "}
              {Math.round(data.allTimeStats.runMiles).toLocaleString()} run miles since{" "}
              {data.allTimeStats.firstDate?.slice(0, 4) ?? "2008"}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
              Season
            </span>
            <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-1 sm:pb-0">
              {data.availableYears.slice(0, 7).map((yr) => (
                <Link
                  key={yr}
                  href={`/?year=${yr}`}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition ${
                    yr === data.selectedYear
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {yr}
                </Link>
              ))}
              {data.availableYears.length > 7 && (
                <Link
                  href="/log"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  All years →
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">
                {data.selectedYear} Run Miles
              </span>
              <Flame className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-3xl font-bold tabular-nums text-slate-900">
              {data.yearStats.runMiles.toLocaleString(undefined, {
                maximumFractionDigits: 1,
              })}
              <span className="text-base font-medium text-slate-400 ml-1">mi</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {data.yearStats.runCount} runs · avg{" "}
              {data.yearStats.runCount > 0
                ? (data.yearStats.runMiles / data.yearStats.runCount).toFixed(2)
                : "0.00"}{" "}
              mi/run
            </p>
            <p className="mt-0.5 text-xs font-semibold text-emerald-700 tabular-nums">
              Avg pace {data.yearStats.runAvgPace}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">
                Total Training Time
              </span>
              <Clock className="h-4 w-4 text-sky-500" />
            </div>
            <div className="text-3xl font-bold tabular-nums text-slate-900">
              {totalHours}
              <span className="text-base font-medium text-slate-400 ml-1">hrs</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {data.yearStats.totalWorkouts} total sessions in {data.selectedYear}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">
                Cross-Training
              </span>
              <Bike className="h-4 w-4 text-violet-500" />
            </div>
            <div className="text-3xl font-bold tabular-nums text-slate-900">
              {Math.round(data.yearStats.bikeMiles).toLocaleString()}
              <span className="text-base font-medium text-slate-400 ml-1">bike mi</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {data.yearStats.weightsCount} weights · {data.yearStats.swimCount} swims ·{" "}
              {data.yearStats.bikeCount} rides
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">
                Lifetime Running
              </span>
              <Activity className="h-4 w-4 text-amber-500" />
            </div>
            <div className="text-3xl font-bold tabular-nums text-slate-900">
              {Math.round(data.allTimeStats.runMiles).toLocaleString()}
              <span className="text-base font-medium text-slate-400 ml-1">mi</span>
            </div>
            <p className="mt-1 text-xs font-semibold text-emerald-700 tabular-nums">
              Avg pace {data.allTimeStats.runAvgPace}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              + {Math.round(data.allTimeStats.bikeMiles).toLocaleString()} lifetime bike mi
            </p>
          </div>
        </div>

        {/* Rolling Run Totals + Weekly Run Stats */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Rolling Run Totals
                  </h2>
                </div>
                <span className="text-xs text-slate-400">Through today</span>
              </div>

              <div className="space-y-3">
                {data.rollingRunTotals.map((win) => (
                  <div
                    key={win.label}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {win.label}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {win.runCount} {win.runCount === 1 ? "run" : "runs"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 items-baseline">
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-slate-400">
                          Distance
                        </div>
                        <div className="text-xl font-bold tabular-nums text-slate-900">
                          {win.miles.toFixed(1)}
                          <span className="text-xs font-medium text-slate-400 ml-1">
                            mi
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-slate-400">
                          Time
                        </div>
                        <div className="text-base font-semibold tabular-nums text-slate-700">
                          {formatDuration(win.durationSec)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] uppercase tracking-wider text-slate-400">
                          Avg Pace
                        </div>
                        <div className="text-base font-bold tabular-nums text-emerald-700">
                          {win.avgPace}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="p-5 pb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarRange className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Weekly Run Stats
                </h2>
              </div>
              <span className="text-xs text-slate-400">Last 6 weeks (Mon – Sun)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-y border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Week</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Distance</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Time</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Avg Pace</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.weeklyRunStats.map((wk) => {
                    const [wkYear, wkMonth] = wk.weekStart.split("-");
                    const barPct = Math.min(100, Math.round((wk.miles / maxWeeklyMiles) * 100));
                    return (
                      <tr key={wk.weekStart} className="hover:bg-slate-50/80 transition">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <Link
                            href={`/calendar?year=${Number(wkYear)}&month=${Number(wkMonth)}`}
                            className="inline-flex items-center gap-2 font-medium text-slate-800 hover:text-emerald-700 tabular-nums"
                          >
                            <span>{wk.label}</span>
                            {wk.isCurrentWeek && (
                              <span className="rounded-md bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                                Current
                              </span>
                            )}
                          </Link>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2.5">
                            <div className="hidden sm:block w-20 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-500"
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                            <span className="tabular-nums font-semibold text-slate-900 min-w-[3.5rem]">
                              {wk.miles.toFixed(1)} mi
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-slate-700 whitespace-nowrap">
                          {formatDuration(wk.durationSec)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                          {wk.avgPace}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Interactive Charts */}
        <DashboardCharts
          selectedYear={data.selectedYear}
          yearRunAvgPace={data.yearStats.runAvgPace}
          allTimeRunAvgPace={data.allTimeStats.runAvgPace}
          monthlyMiles={data.monthlyMiles}
          yearlyHistory={data.yearlyHistory}
          weightTrend={data.weightTrend}
        />

        {/* Active Gear + Personal Records */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Footprints className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-semibold text-slate-900">Active Gear & Shoes</h2>
              </div>
              <Link
                href="/equipment"
                className="text-xs font-medium text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1"
              >
                {owner.isOwner ? "Manage gear" : "View gear"} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-4">
              {data.activeGear.length === 0 ? (
                <p className="text-sm text-slate-500">No active equipment found.</p>
              ) : (
                data.activeGear.map((g) => {
                  const isShoe = g.activityType === "Run";
                  const target = isShoe ? 450 : 3000;
                  const pct = Math.min(100, Math.round((g.miles / target) * 100));
                  const barColor =
                    isShoe && g.miles >= 400
                      ? "bg-rose-500"
                      : isShoe && g.miles >= 300
                        ? "bg-amber-500"
                        : "bg-emerald-500";
                  return (
                    <div key={g.id}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <Link
                          href={`/log?equipmentId=${g.id}`}
                          className="font-medium text-slate-800 hover:text-emerald-700 truncate pr-2"
                        >
                          {g.name}
                        </Link>
                        <span className="tabular-nums font-semibold text-slate-900 shrink-0">
                          {g.miles.toFixed(1)} mi
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-slate-400 tabular-nums">
                        <span>
                          {g.activityType} · {g.workoutCount} workouts
                          {g.avgPace && g.avgPace !== "—" ? ` · avg ${g.avgPace}` : ""}
                        </span>
                        {isShoe && <span>{pct}% of 450 mi</span>}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                <h2 className="text-base font-semibold text-slate-900">
                  Personal Records (Running)
                </h2>
              </div>
              <Link
                href="/courses#races"
                className="text-xs font-medium text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1"
              >
                Race history <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.personalRecords.map((pr) => (
                <Link
                  key={pr.label}
                  href={`/workouts/${pr.workoutId}`}
                  className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">{pr.label}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {pr.workoutDate} {pr.courseName ? `· ${pr.courseName}` : ""}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold tabular-nums text-emerald-700">
                      {formatDuration(pr.durationSec)}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {formatPace("Run", pr.distanceM, pr.durationSec)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </div>

        {/* Recent Workouts */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Recent Workouts</h2>
            <Link
              href="/log"
              className="text-xs font-medium text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1"
            >
              View full log <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Activity</th>
                  <th className="py-3 px-4 font-semibold text-right">Distance</th>
                  <th className="py-3 px-4 font-semibold text-right">Duration</th>
                  <th className="py-3 px-4 font-semibold text-right">Pace</th>
                  <th className="py-3 px-4 font-semibold">Course / Gear</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentWorkouts.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 tabular-nums font-medium text-slate-700 whitespace-nowrap">
                      <Link href={`/workouts/${w.id}`} className="hover:text-emerald-700">
                        {w.workoutDate}
                      </Link>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <Link href={`/workouts/${w.id}`} className="inline-flex items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${
                            ACTIVITY_BADGE_STYLES[w.activityType] ?? ACTIVITY_BADGE_STYLES.Other
                          }`}
                        >
                          {w.activityType}
                        </span>
                        {w.subtype && w.subtype !== "Default" && (
                          <span className="text-xs text-slate-500">{w.subtype}</span>
                        )}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatDistance(w.distanceM, w.displayDistance, w.displayUnit)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDuration(w.durationSec)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {formatPace(w.activityType, w.distanceM, w.durationSec)}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                      {w.courseName || w.equipmentName || w.notes || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Dashboard Footer */}
        <footer className="pt-2 pb-4 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>StrideLog · Personal Exercise Archive</span>
          <Link
            href="/prd"
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-emerald-700 transition"
          >
            <FileText className="h-3.5 w-3.5" />
            Product Requirements Document (PRD)
          </Link>
        </footer>
      </div>
    </AppShell>
  );
}
