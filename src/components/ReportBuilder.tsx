"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpDown,
  BarChart3,
  Clock,
  Download,
  Flame,
  HeartPulse,
  Info,
  RotateCcw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  DatePreset,
  GroupByOption,
  MetricOption,
  ReportBuilderResult,
  ReportGroupRow,
} from "@/lib/reports";
import { csvEscape } from "@/lib/csv";
import { ACTIVITY_SUBTYPES, ACTIVITY_TYPES, formatDuration } from "@/lib/units";

interface FilterOptions {
  courses: Array<{ id: string; name: string; count: number }>;
  equipment: Array<{ id: string; name: string; activityType: string; retired: boolean }>;
  companions: Array<{ id: string; name: string; count: number }>;
}

const DATE_PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "ytd", label: "YTD" },
  { value: "12m", label: "12 Months" },
  { value: "last_year", label: "Last Year" },
  { value: "all", label: "All Time" },
  { value: "custom", label: "Custom" },
];

const GROUP_BY_OPTIONS: Array<{ value: GroupByOption; label: string }> = [
  { value: "week", label: "Week (Mon–Sun)" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
  { value: "dow", label: "Day of Week (Mon–Sun)" },
  { value: "activity", label: "Activity" },
  { value: "subtype", label: "Subtype" },
  { value: "course", label: "Course" },
  { value: "equipment", label: "Gear / Shoe" },
  { value: "person", label: "Person" },
];

const METRIC_OPTIONS: Array<{ value: MetricOption; label: string }> = [
  { value: "miles", label: "Distance (mi)" },
  { value: "hours", label: "Duration (hrs)" },
  { value: "workouts", label: "Workouts" },
  { value: "pace", label: "Avg Pace / Speed" },
  { value: "hr", label: "Avg HR (bpm)" },
];

const QUICK_PRESETS = [
  {
    label: "YTD Weekly Running",
    href: "/reports?tab=builder&preset=ytd&activity=Run&groupBy=week&metric=miles",
  },
  {
    label: "Last 12m by Month",
    href: "/reports?tab=builder&preset=12m&activity=Run&groupBy=month&metric=miles",
  },
  {
    label: "All-Time by Year",
    href: "/reports?tab=builder&preset=all&activity=All&groupBy=year&metric=miles",
  },
  {
    label: "Top Courses (12m)",
    href: "/reports?tab=builder&preset=12m&activity=Run&groupBy=course&metric=miles",
  },
  {
    label: "By Person (All-Time)",
    href: "/reports?tab=builder&preset=all&activity=All&groupBy=person&metric=workouts",
  },
  {
    label: "Run Pace Trend (12m)",
    href: "/reports?tab=builder&preset=12m&activity=Run&groupBy=month&metric=pace",
  },
];

type SortColumn =
  | "default"
  | "label"
  | "workoutCount"
  | "totalMiles"
  | "totalDurationSec"
  | "avgMilesPerWorkout"
  | "avgPaceValue"
  | "avgHr";

function formatPaceSeconds(sec: number, isBike: boolean): string {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  if (isBike) return `${sec.toFixed(1)}`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  if (rem === 60) return `${mins + 1}:00`;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export function ReportBuilder({
  report,
  options,
  canExport = true,
}: {
  report: ReportBuilderResult;
  options: FilterOptions;
  canExport?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const { filters, summary, rows } = report;

  const [customFrom, setCustomFrom] = useState(filters.from ?? "");
  const [customTo, setCustomTo] = useState(filters.to ?? "");
  const [sortCol, setSortCol] = useState<SortColumn>("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    setCustomFrom(filters.from ?? "");
    setCustomTo(filters.to ?? "");
  }, [filters.from, filters.to]);

  function navigateWith(overrides: Record<string, string | undefined>) {
    const q = new URLSearchParams();
    q.set("tab", "builder");

    const next: Record<string, string | undefined> = {
      preset: filters.preset,
      from: filters.preset === "custom" ? (filters.from ?? undefined) : undefined,
      to: filters.preset === "custom" ? (filters.to ?? undefined) : undefined,
      activity: filters.activity,
      subtype: filters.subtype !== "All" ? filters.subtype : undefined,
      courseId: filters.courseId || undefined,
      equipmentId: filters.equipmentId || undefined,
      personId: filters.personId || undefined,
      groupBy: filters.groupBy,
      metric: filters.metric,
      ...overrides,
    };

    if (next.preset !== "custom") {
      delete next.from;
      delete next.to;
    }

    for (const [k, v] of Object.entries(next)) {
      if (v != null && v.trim() !== "") {
        q.set(k, v);
      }
    }

    startTransition(() => {
      router.push(`/reports?${q.toString()}`);
    });
  }

  const subtypeChoices = useMemo(() => {
    if (filters.activity !== "All" && ACTIVITY_SUBTYPES[filters.activity]) {
      return ACTIVITY_SUBTYPES[filters.activity];
    }
    const set = new Set<string>();
    for (const arr of Object.values(ACTIVITY_SUBTYPES)) {
      for (const s of arr) set.add(s);
    }
    return Array.from(set).sort();
  }, [filters.activity]);

  const isTimeGroup =
    filters.groupBy === "week" ||
    filters.groupBy === "month" ||
    filters.groupBy === "year";
  const isBikeMetric = filters.activity === "Bike";
  const isPaceMetric = filters.metric === "pace";
  const useLineChart = isTimeGroup && (filters.metric === "pace" || filters.metric === "hr");

  // Prepare chart data (cap categorical charts at top 15 for readability)
  const chartData = useMemo(() => {
    const base = isTimeGroup || filters.groupBy === "dow" ? rows : rows.slice(0, 15);
    return base.map((r) => {
      let value: number | null = 0;
      if (filters.metric === "miles") value = Math.round(r.totalMiles * 10) / 10;
      else if (filters.metric === "hours")
        value = Math.round((r.totalDurationSec / 3600) * 100) / 100;
      else if (filters.metric === "workouts") value = r.workoutCount;
      else if (filters.metric === "pace") value = r.avgPaceValue;
      else if (filters.metric === "hr") value = r.avgHr;

      const shortLabel =
        filters.groupBy === "week"
          ? r.key.slice(5) // MM-DD of Monday
          : r.label.length > 18
            ? `${r.label.slice(0, 17)}…`
            : r.label;

      return {
        ...r,
        shortLabel,
        value,
      };
    });
  }, [rows, filters.metric, filters.groupBy, isTimeGroup]);

  const sortedRows = useMemo(() => {
    if (sortCol === "default") return rows;
    const copy = [...rows];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortCol === "label") {
        cmp = a.label.localeCompare(b.label);
      } else {
        const av = a[sortCol] ?? (sortDir === "asc" ? Number.POSITIVE_INFINITY : -1);
        const bv = b[sortCol] ?? (sortDir === "asc" ? Number.POSITIVE_INFINITY : -1);
        cmp = Number(av) - Number(bv);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortCol, sortDir]);

  function toggleSort(col: SortColumn) {
    if (sortCol === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortCol(col);
      setSortDir(col === "label" ? "asc" : "desc");
    }
  }

  function downloadSummaryCsv() {
    const header = [
      "Group",
      "Workouts",
      "DistanceMiles",
      "Duration",
      "DurationHours",
      "AvgMilesPerWorkout",
      "AvgPace",
      "AvgHR",
      "PctDistance",
    ];
    const lines = [header.join(",")];
    for (const r of sortedRows) {
      lines.push(
        [
          r.label,
          r.workoutCount,
          r.totalMiles.toFixed(2),
          formatDuration(r.totalDurationSec),
          (r.totalDurationSec / 3600).toFixed(2),
          r.avgMilesPerWorkout.toFixed(2),
          r.avgPaceLabel,
          r.avgHr ?? "",
          `${r.pctDistance.toFixed(1)}%`,
        ]
          .map(csvEscape)
          .join(",")
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stridelog-summary-${filters.activity.toLowerCase()}-by-${filters.groupBy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const rawExportHref = useMemo(() => {
    const q = new URLSearchParams();
    q.set("preset", filters.preset);
    if (filters.preset === "custom") {
      if (filters.from) q.set("from", filters.from);
      if (filters.to) q.set("to", filters.to);
    }
    q.set("activity", filters.activity);
    if (filters.subtype !== "All") q.set("subtype", filters.subtype);
    if (filters.courseId) q.set("courseId", filters.courseId);
    if (filters.equipmentId) q.set("equipmentId", filters.equipmentId);
    if (filters.personId) q.set("personId", filters.personId);
    return `/api/reports/export?${q.toString()}`;
  }, [filters]);

  const metricLabel =
    METRIC_OPTIONS.find((m) => m.value === filters.metric)?.label ?? "Distance (mi)";
  const groupLabel =
    GROUP_BY_OPTIONS.find((g) => g.value === filters.groupBy)?.label ?? "Group";

  return (
    <div className={`space-y-6 transition-opacity ${isPending ? "opacity-60" : ""}`}>
      {/* Quick Presets */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 mr-1">
          <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
          Presets:
        </span>
        {QUICK_PRESETS.map((p) => (
          <Link
            key={p.label}
            href={p.href}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 transition"
          >
            {p.label}
          </Link>
        ))}
      </div>

      {/* Filter & Grouping Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        {/* Date Range Presets */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => {
                  if (p.value === "custom") {
                    navigateWith({
                      preset: "custom",
                      from: customFrom || filters.from || undefined,
                      to: customTo || filters.to || undefined,
                    });
                  } else {
                    navigateWith({ preset: p.value });
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  filters.preset === p.value
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              navigateWith({
                preset: "ytd",
                activity: "Run",
                subtype: undefined,
                courseId: undefined,
                equipmentId: undefined,
                personId: undefined,
                groupBy: "week",
                metric: "miles",
              })
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 self-start lg:self-auto cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset defaults
          </button>
        </div>

        {/* Custom Date Range Picker */}
        {filters.preset === "custom" && (
          <div className="flex flex-wrap items-end gap-3 pt-1 pb-1 border-y border-slate-100">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                From
              </label>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                To
              </label>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                navigateWith({
                  preset: "custom",
                  from: customFrom || undefined,
                  to: customTo || undefined,
                })
              }
              className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition cursor-pointer"
            >
              Apply Range
            </button>
          </div>
        )}

        {/* Dimension Filters + Group By + Metric */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Activity
            </label>
            <select
              value={filters.activity}
              onChange={(e) =>
                navigateWith({
                  activity: e.target.value,
                  subtype: undefined,
                })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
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
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Subtype
            </label>
            <select
              value={filters.subtype}
              onChange={(e) =>
                navigateWith({
                  subtype: e.target.value === "All" ? undefined : e.target.value,
                })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              <option value="All">All Subtypes</option>
              {subtypeChoices.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Course
            </label>
            <select
              value={filters.courseId}
              onChange={(e) =>
                navigateWith({ courseId: e.target.value || undefined })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              <option value="">All Courses</option>
              {options.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Gear / Shoe
            </label>
            <select
              value={filters.equipmentId}
              onChange={(e) =>
                navigateWith({ equipmentId: e.target.value || undefined })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              <option value="">All Gear</option>
              {options.equipment.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.retired ? " [Retired]" : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Person
            </label>
            <select
              value={filters.personId}
              onChange={(e) =>
                navigateWith({ personId: e.target.value || undefined })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              <option value="">All People</option>
              {options.companions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-emerald-700 mb-1">
              Group By
            </label>
            <select
              value={filters.groupBy}
              onChange={(e) => {
                setSortCol("default");
                navigateWith({ groupBy: e.target.value });
              }}
              className="w-full rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              {GROUP_BY_OPTIONS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-emerald-700 mb-1">
              Chart Metric
            </label>
            <div className="flex flex-wrap gap-1.5">
              {METRIC_OPTIONS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => navigateWith({ metric: m.value })}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    filters.metric === m.value
                      ? "bg-emerald-600 border-emerald-600 text-white"
                      : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Workouts
            </span>
            <BarChart3 className="h-4 w-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {summary.workoutCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5 truncate">
            {filters.dateRangeLabel}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Distance
            </span>
            <Flame className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {summary.totalMiles.toLocaleString(undefined, {
              maximumFractionDigits: 1,
            })}
            <span className="text-sm font-medium text-slate-400 ml-1">mi</span>
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            Avg {summary.avgMilesPerWorkout.toFixed(2)} · Max{" "}
            {summary.longestMiles.toFixed(1)} mi
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Total Time
            </span>
            <Clock className="h-4 w-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {(summary.totalDurationSec / 3600).toFixed(1)}
            <span className="text-sm font-medium text-slate-400 ml-1">hrs</span>
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            Longest: {formatDuration(summary.longestDurationSec)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Weighted Pace
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-emerald-700">
            {summary.avgPaceLabel}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            {summary.firstDate && summary.lastDate
              ? `${summary.firstDate} → ${summary.lastDate}`
              : "No dated workouts"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Avg Heart Rate
            </span>
            <HeartPulse className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {summary.avgHr ? `${summary.avgHr}` : "—"}
            {summary.avgHr && (
              <span className="text-sm font-medium text-slate-400 ml-1">bpm</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            {summary.hrCount > 0
              ? `Across ${summary.hrCount.toLocaleString()} sessions`
              : "No HR data in range"}
          </div>
        </div>
      </div>

      {/* Main Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {metricLabel} by {groupLabel}
            </h2>
            <p className="text-xs text-slate-500">
              {filters.activity === "All" ? "All activities" : filters.activity} ·{" "}
              {filters.dateRangeLabel}
              {!isTimeGroup && filters.groupBy !== "dow" && rows.length > 15
                ? ` · showing top 15 of ${rows.length} groups`
                : ""}
            </p>
          </div>
          {isPaceMetric && !isBikeMetric && (
            <span className="text-[11px] text-slate-400">
              Y-axis inverted (higher = faster pace)
            </span>
          )}
        </div>

        {chartData.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-sm text-slate-400">
            No workouts match the selected filters.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {useLineChart ? (
                <LineChart
                  data={chartData}
                  margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#e2e8f0"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={20}
                  />
                  <YAxis
                    reversed={isPaceMetric && !isBikeMetric}
                    domain={["auto", "auto"]}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      isPaceMetric
                        ? formatPaceSeconds(v, isBikeMetric)
                        : String(Math.round(v))
                    }
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload as ReportGroupRow | undefined;
                      if (!row) return null;
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                          <div className="font-semibold text-slate-900">{row.label}</div>
                          <div className="text-emerald-700 font-semibold">
                            Pace: {row.avgPaceLabel}
                          </div>
                          {row.avgHr && (
                            <div className="text-rose-600 font-medium">
                              Avg HR: {row.avgHr} bpm
                            </div>
                          )}
                          <div className="text-slate-600">
                            {row.totalMiles.toFixed(1)} mi ·{" "}
                            {formatDuration(row.totalDurationSec)} · {row.workoutCount}{" "}
                            {row.workoutCount === 1 ? "workout" : "workouts"}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke={filters.metric === "hr" ? "#f43f5e" : "#10b981"}
                    strokeWidth={2.5}
                    connectNulls
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              ) : (
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 12, left: -8, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#e2e8f0"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={12}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      isPaceMetric ? formatPaceSeconds(v, isBikeMetric) : String(v)
                    }
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload as ReportGroupRow | undefined;
                      if (!row) return null;
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                          <div className="font-semibold text-slate-900">{row.label}</div>
                          <div className="text-slate-800 font-semibold">
                            {row.totalMiles.toFixed(1)} mi ·{" "}
                            {formatDuration(row.totalDurationSec)}
                          </div>
                          <div className="text-slate-600">
                            {row.workoutCount}{" "}
                            {row.workoutCount === 1 ? "workout" : "workouts"} (avg{" "}
                            {row.avgMilesPerWorkout.toFixed(2)} mi)
                          </div>
                          <div className="text-emerald-700 font-medium">
                            Pace: {row.avgPaceLabel}
                            {row.avgHr ? ` · HR: ${row.avgHr} bpm` : ""}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="value"
                    fill={
                      filters.metric === "hr"
                        ? "#f43f5e"
                        : filters.metric === "hours"
                          ? "#0ea5e9"
                          : "#10b981"
                    }
                    radius={[5, 5, 0, 0]}
                    maxBarSize={48}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Multi-person note */}
      {filters.groupBy === "person" && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-2.5 text-xs text-sky-900 flex items-center gap-2">
          <Info className="h-4 w-4 text-sky-600 shrink-0" />
          <span>
            Workouts with multiple tagged people count toward each person below, while the
            summary KPIs above are deduplicated across unique workouts.
          </span>
        </div>
      )}

      {/* Breakdown Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Breakdown by {groupLabel} ({rows.length})
            </h2>
            <p className="text-xs text-slate-500">
              Click any column header to sort, or click a row label to open matching workouts.
            </p>
          </div>
          {canExport && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={rows.length === 0}
                onClick={downloadSummaryCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Summary CSV
              </button>
              <a
                href={rawExportHref}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                <Download className="h-3.5 w-3.5" />
                Workouts CSV
              </a>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort("label")}
                    className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer"
                  >
                    {groupLabel}
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("workoutCount")}
                    className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer"
                  >
                    Workouts
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("totalMiles")}
                    className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer"
                  >
                    Distance
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("totalDurationSec")}
                    className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer"
                  >
                    Time
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("avgMilesPerWorkout")}
                    className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer"
                  >
                    Avg / Session
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("avgPaceValue")}
                    className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer"
                  >
                    Avg Pace
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("avgHr")}
                    className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer"
                  >
                    Avg HR
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right font-semibold">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No data for these filters.
                  </td>
                </tr>
              ) : (
                sortedRows.map((r) => (
                  <tr key={r.key} className="hover:bg-slate-50/80 transition">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {r.drilldownHref ? (
                        <Link
                          href={r.drilldownHref}
                          className="hover:text-emerald-700 hover:underline"
                        >
                          {r.label}
                        </Link>
                      ) : (
                        r.label
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-700">
                      {r.workoutCount.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {r.totalMiles.toFixed(1)} mi
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDuration(r.totalDurationSec)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {r.avgMilesPerWorkout > 0
                        ? `${r.avgMilesPerWorkout.toFixed(2)} mi`
                        : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                      {r.avgPaceLabel}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {r.avgHr ? `${r.avgHr} bpm` : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {(summary.totalMiles > 0 ? r.pctDistance : r.pctWorkouts).toFixed(1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
