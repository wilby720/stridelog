"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  HealthTrendBucket,
  HealthTrendsResult,
  HealthWindow,
} from "@/lib/reports";

const WINDOW_OPTIONS: Array<{ value: HealthWindow; label: string }> = [
  { value: "90d", label: "90 Days" },
  { value: "12m", label: "12 Months" },
  { value: "24m", label: "24 Months" },
  { value: "all", label: "All Time" },
];

export function HealthTrends({ data }: { data: HealthTrendsResult }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function setWindow(win: HealthWindow) {
    startTransition(() => {
      router.push(`/reports?tab=health&window=${win}`);
    });
  }

  const granLabel =
    data.granularity === "week" ? "Weekly avg (Mon–Sun)" : "Monthly avg";

  if (data.totalDays === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <HeartPulse className="h-8 w-8 text-slate-300 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-700">
          No daily health metrics imported yet.
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Run the Apple Health importer to populate VO2 Max, Resting HR, HRV, Sleep, and
          Steps.
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-6 transition-opacity ${isPending ? "opacity-60" : ""}`}>
      {/* Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-500 tabular-nums">
          <span className="font-semibold text-slate-800">
            {data.totalDays.toLocaleString()} days
          </span>{" "}
          of Apple Health telemetry
          {data.dateRange[0] && data.dateRange[1]
            ? ` (${data.dateRange[0]} → ${data.dateRange[1]})`
            : ""}
          {" · "}
          {granLabel}
        </div>
        <div className="flex items-center gap-1.5">
          {WINDOW_OPTIONS.map((w) => (
            <button
              key={w.value}
              type="button"
              onClick={() => setWindow(w.value)}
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              VO2 Max
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-emerald-700">
            {data.latest.vo2Max ? data.latest.vo2Max.value.toFixed(1) : "—"}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            {data.recent30d.vo2Max ? `30d avg ${data.recent30d.vo2Max.toFixed(1)}` : ""}
            {data.peakVo2Max ? ` · Peak ${data.peakVo2Max.value.toFixed(1)}` : ""}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Resting HR
            </span>
            <HeartPulse className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {data.latest.restingHr ? data.latest.restingHr.value : "—"}
            {data.latest.restingHr && (
              <span className="text-xs font-medium text-slate-400 ml-1">bpm</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            {data.recent30d.restingHr
              ? `30d avg ${data.recent30d.restingHr.toFixed(1)} bpm`
              : "—"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              HRV (SDNN)
            </span>
            <Sparkles className="h-4 w-4 text-violet-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {data.latest.hrvSdnnMs ? Math.round(data.latest.hrvSdnnMs.value) : "—"}
            {data.latest.hrvSdnnMs && (
              <span className="text-xs font-medium text-slate-400 ml-1">ms</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            {data.recent30d.hrvSdnnMs
              ? `30d avg ${data.recent30d.hrvSdnnMs.toFixed(0)} ms`
              : "—"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Sleep
            </span>
            <Moon className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {data.recent30d.sleepHours ? data.recent30d.sleepHours.toFixed(1) : "—"}
            {data.recent30d.sleepHours && (
              <span className="text-xs font-medium text-slate-400 ml-1">hrs</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            {data.latest.sleepHours
              ? `Last: ${data.latest.sleepHours.value.toFixed(1)}h (${data.latest.sleepHours.date.slice(5)})`
              : "30-day average"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              HR Recovery
            </span>
            <Activity className="h-4 w-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {data.recent30d.hrRecovery1Min
              ? Math.round(data.recent30d.hrRecovery1Min)
              : data.latest.hrRecovery1Min?.value ?? "—"}
            {(data.recent30d.hrRecovery1Min || data.latest.hrRecovery1Min) && (
              <span className="text-xs font-medium text-slate-400 ml-1">bpm</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            1-min post-workout drop
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Daily Steps
            </span>
            <Footprints className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums text-slate-900">
            {data.recent30d.steps ? data.recent30d.steps.toLocaleString() : "—"}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
            {data.recent30d.activeEnergyKcal
              ? `30d avg · ${data.recent30d.activeEnergyKcal} kcal/d`
              : "30-day average"}
          </div>
        </div>
      </div>

      {/* 1. VO2 Max vs Run Mileage */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            VO2 Max (Cardio Fitness) vs. Run Volume
          </h2>
          <p className="text-xs text-slate-500">
            {granLabel} VO2 Max overlaid with total running mileage
          </p>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data.buckets}
              margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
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
              <YAxis
                yAxisId="miles"
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="vo2"
                orientation="right"
                domain={["dataMin - 2", "dataMax + 2"]}
                tick={{ fontSize: 11, fill: "#059669" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as HealthTrendBucket | undefined;
                  if (!row) return null;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                      <div className="font-semibold text-slate-900">{row.key}</div>
                      <div className="text-emerald-700 font-semibold">
                        VO2 Max: {row.vo2Max != null ? row.vo2Max.toFixed(1) : "—"}
                      </div>
                      <div className="text-slate-700">
                        Run Volume: {row.runMiles.toFixed(1)} mi
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar
                yAxisId="miles"
                dataKey="runMiles"
                name="Run Miles"
                fill="#cbd5e1"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
              <Line
                yAxisId="vo2"
                type="monotone"
                dataKey="vo2Max"
                name="VO2 Max"
                stroke="#10b981"
                strokeWidth={2.5}
                connectNulls
                dot={data.buckets.length <= 36 ? { r: 2.5 } : false}
                activeDot={{ r: 5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 2. Recovery: Resting HR & HRV */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Recovery Signals: Resting Heart Rate &amp; HRV (SDNN)
          </h2>
          <p className="text-xs text-slate-500">
            Lower resting HR and higher HRV generally indicate stronger recovery and
            aerobic fitness
          </p>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data.buckets}
              margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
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
              <YAxis
                yAxisId="rhr"
                domain={["dataMin - 3", "dataMax + 3"]}
                tick={{ fontSize: 11, fill: "#e11d48" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="hrv"
                orientation="right"
                domain={["dataMin - 5", "dataMax + 5"]}
                tick={{ fontSize: 11, fill: "#7c3aed" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as HealthTrendBucket | undefined;
                  if (!row) return null;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                      <div className="font-semibold text-slate-900">{row.key}</div>
                      <div className="text-rose-600 font-semibold">
                        Resting HR:{" "}
                        {row.restingHr != null ? `${row.restingHr.toFixed(1)} bpm` : "—"}
                      </div>
                      <div className="text-violet-700 font-semibold">
                        HRV (SDNN):{" "}
                        {row.hrvSdnnMs != null ? `${row.hrvSdnnMs.toFixed(1)} ms` : "—"}
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Line
                yAxisId="rhr"
                type="monotone"
                dataKey="restingHr"
                name="Resting HR (bpm)"
                stroke="#f43f5e"
                strokeWidth={2.25}
                connectNulls
                dot={false}
                activeDot={{ r: 4 }}
              />
              <Line
                yAxisId="hrv"
                type="monotone"
                dataKey="hrvSdnnMs"
                name="HRV SDNN (ms)"
                stroke="#8b5cf6"
                strokeWidth={2.25}
                connectNulls
                dot={false}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 3. Sleep & 1-Min HR Recovery */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4 text-indigo-500" />
              <h2 className="text-base font-semibold text-slate-900">
                Nightly Sleep Duration
              </h2>
            </div>
            <span className="text-xs text-slate-400">7.5h target line</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data.buckets}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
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
                  minTickGap={22}
                />
                <YAxis
                  domain={[4, 10]}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine y={7.5} stroke="#94a3b8" strokeDasharray="4 4" />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload as HealthTrendBucket | undefined;
                    if (!row) return null;
                    return (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                        <div className="font-semibold text-slate-900">{row.key}</div>
                        <div className="text-indigo-700 font-semibold">
                          Avg Sleep:{" "}
                          {row.sleepHours != null ? `${row.sleepHours.toFixed(2)} hrs` : "—"}
                        </div>
                      </div>
                    );
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="sleepHours"
                  name="Sleep (hrs)"
                  stroke="#6366f1"
                  strokeWidth={2.25}
                  connectNulls
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-sky-500" />
              <h2 className="text-base font-semibold text-slate-900">
                1-Minute Heart Rate Recovery &amp; Daily Steps
              </h2>
            </div>
            <span className="text-xs text-slate-400">bpm drop / steps</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={data.buckets}
                margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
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
                  minTickGap={22}
                />
                <YAxis
                  yAxisId="steps"
                  tick={{ fontSize: 11, fill: "#94a3b8" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                />
                <YAxis
                  yAxisId="hrr"
                  orientation="right"
                  domain={["dataMin - 5", "dataMax + 5"]}
                  tick={{ fontSize: 11, fill: "#0284c7" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload as HealthTrendBucket | undefined;
                    if (!row) return null;
                    return (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                        <div className="font-semibold text-slate-900">{row.key}</div>
                        <div className="text-sky-700 font-semibold">
                          1-Min HR Recovery:{" "}
                          {row.hrRecovery1Min != null
                            ? `${row.hrRecovery1Min.toFixed(1)} bpm`
                            : "—"}
                        </div>
                        <div className="text-slate-700">
                          Avg Steps:{" "}
                          {row.steps != null ? row.steps.toLocaleString() : "—"}
                        </div>
                        {row.activeEnergyKcal != null && (
                          <div className="text-slate-500">
                            Active Energy: {row.activeEnergyKcal} kcal/d
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar
                  yAxisId="steps"
                  dataKey="steps"
                  name="Avg Daily Steps"
                  fill="#e2e8f0"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                />
                <Line
                  yAxisId="hrr"
                  type="monotone"
                  dataKey="hrRecovery1Min"
                  name="1-Min HR Recovery (bpm)"
                  stroke="#0ea5e9"
                  strokeWidth={2.25}
                  connectNulls
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}
