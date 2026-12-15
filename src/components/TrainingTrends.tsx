"use client";

import { useMemo, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  CalendarDays,
  Flame,
  HeartPulse,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  HeatmapDay,
  PaceHrPoint,
  TrainingTrendsResult,
  TrendsWindow,
} from "@/lib/reports";
import { ACTIVITY_TYPES, formatDuration } from "@/lib/units";

const WINDOW_OPTIONS: Array<{ value: TrendsWindow; label: string }> = [
  { value: "12m", label: "Last 12m" },
  { value: "24m", label: "Last 24m" },
  { value: "all", label: "All Time" },
];

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatPaceTick(val: number, isBike: boolean): string {
  if (!Number.isFinite(val) || val <= 0) return "";
  if (isBike) return `${val.toFixed(1)}`;
  const mins = Math.floor(val / 60);
  const secs = Math.round(val % 60);
  if (secs === 60) return `${mins + 1}:00`;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function heatCellColor(day: HeatmapDay, maxMiles: number): string {
  if (!day.inTargetYear) return "bg-slate-50 border border-slate-100/80";
  if (day.count === 0) return "bg-slate-100 hover:bg-slate-200";
  if (maxMiles > 0 && day.miles > 0) {
    const ratio = day.miles / maxMiles;
    if (ratio >= 0.75) return "bg-emerald-700 hover:bg-emerald-800";
    if (ratio >= 0.45) return "bg-emerald-500 hover:bg-emerald-600";
    if (ratio >= 0.2) return "bg-emerald-400 hover:bg-emerald-500";
    return "bg-emerald-200 hover:bg-emerald-300";
  }
  // Duration-based intensity for non-distance activities (Weights, HIIT, etc.)
  if (day.durationSec >= 3600) return "bg-emerald-700 hover:bg-emerald-800";
  if (day.durationSec >= 2400) return "bg-emerald-500 hover:bg-emerald-600";
  if (day.durationSec >= 1200) return "bg-emerald-400 hover:bg-emerald-500";
  return "bg-emerald-200 hover:bg-emerald-300";
}

export function TrainingTrends({ data }: { data: TrainingTrendsResult }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function navigateWith(overrides: Record<string, string>) {
    const q = new URLSearchParams();
    q.set("tab", "trends");
    q.set("activity", overrides.activity ?? data.activity);
    q.set("year", overrides.year ?? String(data.selectedYear));
    q.set("window", overrides.window ?? data.window);
    startTransition(() => {
      router.push(`/reports?${q.toString()}`);
    });
  }

  const isBike = data.activity === "Bike";

  // Flatten YTD points so Recharts can bind dataKey={`y_${yr}`} directly
  const ytdChartData = useMemo(() => {
    return data.ytdPoints.map((pt) => {
      const row: Record<string, string | number | null> = {
        doy: pt.doy,
        dateLabel: pt.dateLabel,
      };
      for (const s of data.ytdSeries) {
        row[`y_${s.year}`] = pt.values[s.year] ?? null;
      }
      return row;
    });
  }, [data.ytdPoints, data.ytdSeries]);

  const selectedSeries = data.ytdSeries.find((s) => s.isSelected);
  const prevYearSeries = data.ytdSeries.find(
    (s) => s.year === data.selectedYear - 1
  );
  const ytdDeltaMiles =
    selectedSeries && prevYearSeries
      ? selectedSeries.ytdMiles - prevYearSeries.ytdMiles
      : null;
  const ytdDeltaPct =
    ytdDeltaMiles != null && prevYearSeries && prevYearSeries.ytdMiles > 0
      ? (ytdDeltaMiles / prevYearSeries.ytdMiles) * 100
      : null;

  const hasHrData = data.paceHrTrend.some((p) => p.avgHr != null);
  const hasPaceData = data.paceHrTrend.some((p) => p.paceSecPerMi != null);

  // Organize heatmap days into Mon-Sun week columns
  const heatmapWeeks = useMemo(() => {
    const cols: Array<{
      weekIdx: number;
      monthLabel: string | null;
      days: HeatmapDay[];
    }> = [];
    let lastMonth = -1;
    for (let i = 0; i < data.heatmap.days.length; i += 7) {
      const slice = data.heatmap.days.slice(i, i + 7);
      if (slice.length === 0) continue;
      const firstActive = slice.find((d) => d.inTargetYear) ?? slice[0];
      const m = Number(firstActive.date.slice(5, 7));
      let monthLabel: string | null = null;
      if (m !== lastMonth) {
        monthLabel = MONTH_SHORT[m - 1] ?? null;
        lastMonth = m;
      }
      cols.push({
        weekIdx: Math.floor(i / 7),
        monthLabel,
        days: slice,
      });
    }
    return cols;
  }, [data.heatmap.days]);

  const totalSubtypeMiles = data.subtypes.reduce((acc, s) => acc + s.totalMiles, 0);

  return (
    <div className={`space-y-6 transition-opacity ${isPending ? "opacity-60" : ""}`}>
      {/* Controls Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <label className="sr-only">Activity</label>
            <select
              value={data.activity}
              onChange={(e) => navigateWith({ activity: e.target.value })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              <option value="All">All Activities (excl. Health)</option>
              {ACTIVITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="sr-only">Focus Year</label>
            <select
              value={String(data.selectedYear)}
              onChange={(e) => navigateWith({ year: e.target.value })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 tabular-nums focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              {data.availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr} Season
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-500 mr-1">Pace/HR window:</span>
          {WINDOW_OPTIONS.map((w) => (
            <button
              key={w.value}
              type="button"
              onClick={() => navigateWith({ window: w.value })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                data.window === w.value
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </section>

      {/* 1. Cumulative YTD Volume Comparison */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Cumulative Year-over-Year Mileage ({data.activity === "All" ? "All Activities" : data.activity})
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Comparing {data.selectedYear} ({data.ytdCutoffLabel}) against recent seasons
              and your all-time peak year
            </p>
          </div>

          {ytdDeltaMiles != null && prevYearSeries && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold tabular-nums self-start ${
                ytdDeltaMiles >= 0
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <span>
                {ytdDeltaMiles >= 0 ? "+" : ""}
                {ytdDeltaMiles.toFixed(1)} mi vs {prevYearSeries.year}
                {ytdDeltaPct != null
                  ? ` (${ytdDeltaPct >= 0 ? "+" : ""}${ytdDeltaPct.toFixed(1)}%)`
                  : ""}
              </span>
            </div>
          )}
        </div>

        {/* Comparison Summary Chips */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {data.ytdSeries.map((s) => (
            <div
              key={s.year}
              className={`rounded-xl border p-3 ${
                s.isSelected
                  ? "border-emerald-200 bg-emerald-50/40"
                  : "border-slate-200/80 bg-slate-50/60"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 tabular-nums">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.year}
                </span>
                {s.isPeak && (
                  <span className="rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[10px] font-semibold">
                    Peak
                  </span>
                )}
              </div>
              <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {s.ytdMiles.toLocaleString(undefined, { maximumFractionDigits: 1 })}{" "}
                <span className="text-xs font-medium text-slate-400">mi</span>
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {s.isSelected && data.selectedYear === data.currentYear
                  ? `${s.workoutCount} sessions YTD`
                  : `Full year: ${s.fullYearMiles.toLocaleString(undefined, { maximumFractionDigits: 1 })} mi`}
              </div>
            </div>
          ))}
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={ytdChartData}
              margin={{ top: 8, right: 16, left: -8, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#e2e8f0"
                vertical={false}
              />
              <XAxis
                dataKey="dateLabel"
                tick={{ fontSize: 11, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                      <div className="font-semibold text-slate-900">{label}</div>
                      {payload.map((entry) => (
                        <div
                          key={String(entry.dataKey)}
                          className="flex items-center justify-between gap-4 font-medium"
                          style={{ color: entry.color }}
                        >
                          <span>{entry.name}</span>
                          <span>
                            {entry.value != null
                              ? `${Number(entry.value).toLocaleString()} mi`
                              : "—"}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              {data.ytdSeries.map((s) => (
                <Line
                  key={s.year}
                  type="monotone"
                  dataKey={`y_${s.year}`}
                  name={s.isPeak ? `${s.year} (Peak)` : String(s.year)}
                  stroke={s.color}
                  strokeWidth={s.isSelected ? 3 : 1.75}
                  strokeDasharray={
                    s.isSelected ? undefined : s.isPeak ? "5 3" : undefined
                  }
                  dot={false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 2. Pace vs. Heart Rate Efficiency Trend */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-rose-500" />
              <h2 className="text-base font-semibold text-slate-900">
                Pace vs. Heart Rate Trend (Monthly)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Weighted average pace alongside duration-weighted average heart rate and
              aerobic efficiency (meters per heartbeat)
            </p>
          </div>
          {!isBike && hasPaceData && (
            <span className="text-[11px] text-slate-400">
              Left axis inverted (higher = faster pace)
            </span>
          )}
        </div>

        {!hasPaceData && !hasHrData ? (
          <div className="h-56 flex items-center justify-center text-sm text-slate-400">
            No pace or heart-rate data found for this activity and window.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data.paceHrTrend}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e2e8f0"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={20}
                />
                {hasPaceData && (
                  <YAxis
                    yAxisId="pace"
                    reversed={!isBike}
                    domain={["auto", "auto"]}
                    tick={{ fontSize: 11, fill: "#059669" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => formatPaceTick(v, isBike)}
                  />
                )}
                {hasHrData && (
                  <YAxis
                    yAxisId="hr"
                    orientation="right"
                    domain={["auto", "auto"]}
                    tick={{ fontSize: 11, fill: "#e11d48" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `${Math.round(v)}`}
                  />
                )}
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload as PaceHrPoint | undefined;
                    if (!row) return null;
                    return (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {row.label} · {row.miles.toFixed(1)} mi ({row.workoutCount})
                        </div>
                        <div className="text-emerald-700 font-semibold">
                          Avg Pace: {row.paceLabel}
                        </div>
                        <div className="text-rose-600 font-semibold">
                          Avg HR: {row.avgHr ? `${row.avgHr} bpm (${row.hrCount})` : "—"}
                        </div>
                        {row.efficiencyMetersPerBeat != null && (
                          <div className="text-slate-600">
                            Efficiency: {row.efficiencyMetersPerBeat.toFixed(2)} m/beat
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                {hasPaceData && (
                  <Line
                    yAxisId="pace"
                    type="monotone"
                    dataKey="paceSecPerMi"
                    name={isBike ? "Avg Speed (mph)" : "Avg Pace"}
                    stroke="#10b981"
                    strokeWidth={2.5}
                    connectNulls
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                )}
                {hasHrData && (
                  <Line
                    yAxisId="hr"
                    type="monotone"
                    dataKey="avgHr"
                    name="Avg HR (bpm)"
                    stroke="#f43f5e"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    connectNulls
                    dot={{ r: 2.5 }}
                    activeDot={{ r: 4 }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* 3. Consistency Heatmap (Mon–Sun) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Consistency Heatmap ({data.heatmap.isTrailing52Weeks ? "Trailing 52 Weeks" : data.selectedYear})
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Monday–Sunday columns · click any day to jump to that month in the Calendar
            </p>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span>Less</span>
            <span className="h-3 w-3 rounded-sm bg-slate-100 inline-block" />
            <span className="h-3 w-3 rounded-sm bg-emerald-200 inline-block" />
            <span className="h-3 w-3 rounded-sm bg-emerald-400 inline-block" />
            <span className="h-3 w-3 rounded-sm bg-emerald-500 inline-block" />
            <span className="h-3 w-3 rounded-sm bg-emerald-700 inline-block" />
            <span>More</span>
          </div>
        </div>

        {/* Streak & Consistency KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Active Days
            </div>
            <div className="text-xl font-bold tabular-nums text-slate-900 mt-0.5">
              {data.heatmap.activeDays}
              <span className="text-xs font-medium text-slate-400 ml-1">
                / {data.heatmap.totalDays}
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Avg Days / Week
            </div>
            <div className="text-xl font-bold tabular-nums text-emerald-700 mt-0.5">
              {data.heatmap.avgDaysPerWeek.toFixed(1)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Active Weeks
            </div>
            <div className="text-xl font-bold tabular-nums text-slate-900 mt-0.5">
              {data.heatmap.activeWeeks}
              <span className="text-xs font-medium text-slate-400 ml-1">
                / {data.heatmap.totalWeeks}
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              {data.heatmap.isTrailing52Weeks ? "Current / Longest Streak" : "Longest Streak"}
            </div>
            <div className="text-xl font-bold tabular-nums text-slate-900 mt-0.5">
              {data.heatmap.isTrailing52Weeks
                ? `${data.heatmap.currentStreak}d / ${data.heatmap.longestStreak}d`
                : `${data.heatmap.longestStreak} days`}
            </div>
          </div>
        </div>

        {/* Heatmap Grid */}
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1.5 min-w-max">
            {/* Day Labels (Mon–Sun) */}
            <div className="flex flex-col gap-1 pt-5 pr-1 text-[10px] font-medium text-slate-400">
              <span className="h-3 leading-3">Mon</span>
              <span className="h-3 leading-3 opacity-0">Tue</span>
              <span className="h-3 leading-3">Wed</span>
              <span className="h-3 leading-3 opacity-0">Thu</span>
              <span className="h-3 leading-3">Fri</span>
              <span className="h-3 leading-3 opacity-0">Sat</span>
              <span className="h-3 leading-3">Sun</span>
            </div>

            {/* Week Columns */}
            <div className="flex gap-1">
              {heatmapWeeks.map((wk) => (
                <div key={wk.weekIdx} className="flex flex-col gap-1">
                  <div className="h-4 text-[10px] font-medium text-slate-400 leading-4">
                    {wk.monthLabel ?? ""}
                  </div>
                  {wk.days.map((day) => {
                    const [y, m] = day.date.split("-");
                    const title =
                      day.count > 0
                        ? `${day.date}: ${day.miles > 0 ? `${day.miles.toFixed(2)} mi · ` : ""}${formatDuration(day.durationSec)} (${day.count})`
                        : `${day.date}: Rest day`;
                    return (
                      <Link
                        key={day.date}
                        href={`/calendar?year=${Number(y)}&month=${Number(m)}`}
                        title={title}
                        className={`h-3 w-3 rounded-[3px] transition ${heatCellColor(
                          day,
                          data.heatmap.maxDailyMiles
                        )}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Day-of-Week & Subtype Balance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Day of Week (Mon–Sun) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Volume by Day of Week ({data.selectedYear})
              </h2>
            </div>
            <span className="text-xs text-slate-400">Mon – Sun</span>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.dayOfWeek}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e2e8f0"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload as TrainingTrendsResult["dayOfWeek"][number] | undefined;
                    if (!row) return null;
                    return (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                        <div className="font-semibold text-slate-900">{row.label}</div>
                        <div className="text-emerald-700 font-semibold">
                          {row.totalMiles.toFixed(1)} mi ({row.pctMiles.toFixed(1)}%)
                        </div>
                        <div className="text-slate-600">
                          {row.workoutCount} workouts · avg {row.avgMiles.toFixed(2)} mi
                        </div>
                        <div className="text-slate-500">
                          Time: {formatDuration(row.totalDurationSec)}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="totalMiles"
                  name="Miles"
                  fill="#10b981"
                  radius={[5, 5, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Subtype Breakdown */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-sky-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Workout Subtype Balance ({data.selectedYear})
              </h2>
            </div>
            <span className="text-xs text-slate-400 tabular-nums">
              {data.subtypes.length} types
            </span>
          </div>

          {data.subtypes.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              No workouts logged in {data.selectedYear}.
            </div>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {data.subtypes.map((st) => {
                const pct =
                  totalSubtypeMiles > 0 ? st.pctMiles : st.pctWorkouts;
                return (
                  <div key={st.subtype}>
                    <div className="flex items-center justify-between text-xs mb-1 gap-2">
                      <span className="font-semibold text-slate-800 truncate">
                        {st.subtype}
                      </span>
                      <span className="tabular-nums text-slate-600 shrink-0">
                        <span className="font-semibold text-slate-900">
                          {st.totalMiles > 0
                            ? `${st.totalMiles.toFixed(1)} mi`
                            : formatDuration(st.totalDurationSec)}
                        </span>{" "}
                        · {st.workoutCount} ({pct.toFixed(0)}%)
                        {st.avgPaceLabel !== "—" ? ` · ${st.avgPaceLabel}` : ""}
                        {st.avgHr ? ` · ${st.avgHr} bpm` : ""}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
