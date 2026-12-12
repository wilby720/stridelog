"use client";

import { useRouter } from "next/navigation";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  Legend,
} from "recharts";

interface DashboardChartsProps {
  selectedYear: number;
  yearRunAvgPace: string;
  allTimeRunAvgPace: string;
  monthlyMiles: Array<{
    month: number;
    label: string;
    runMiles: number;
    avgPace: string;
    prevRunMiles: number;
    prevAvgPace: string;
    bikeMiles: number;
    workouts: number;
  }>;
  yearlyHistory: Array<{
    year: number;
    runMiles: number;
    avgPace: string;
    bikeMiles: number;
    workouts: number;
  }>;
  weightTrend: Array<{
    date: string;
    weightLbs: number;
  }>;
}

export function DashboardCharts({
  selectedYear,
  yearRunAvgPace,
  allTimeRunAvgPace,
  monthlyMiles,
  yearlyHistory,
  weightTrend,
}: DashboardChartsProps) {
  const router = useRouter();

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* Monthly Run Mileage vs Previous Year */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Monthly Running Mileage
            </h2>
            <p className="text-xs text-slate-500">
              {selectedYear} compared to {selectedYear - 1} (miles &amp; avg pace)
            </p>
          </div>
          <span className="text-xs font-semibold tabular-nums text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
            Avg {yearRunAvgPace}
          </span>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyMiles} margin={{ top: 5, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as DashboardChartsProps["monthlyMiles"][number] | undefined;
                  if (!row) return null;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                      <div className="font-semibold text-slate-900">{label}</div>
                      <div className="flex items-center justify-between gap-4 text-emerald-700 font-medium">
                        <span>{selectedYear}: {row.runMiles.toFixed(1)} mi</span>
                        <span>{row.avgPace}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4 text-slate-500">
                        <span>{selectedYear - 1}: {row.prevRunMiles.toFixed(1)} mi</span>
                        <span>{row.prevAvgPace}</span>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar
                dataKey="prevRunMiles"
                name={`${selectedYear - 1} Run (mi)`}
                fill="#cbd5e1"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="runMiles"
                name={`${selectedYear} Run (mi)`}
                fill="#10b981"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* All-Time Yearly History */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Annual Running Volume (2008–Present)
            </h2>
            <p className="text-xs text-slate-500">Click any year bar to inspect that season</p>
          </div>
          <span className="text-xs font-semibold tabular-nums text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg shrink-0">
            All-time {allTimeRunAvgPace}
          </span>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={yearlyHistory}
              margin={{ top: 5, right: 8, left: -12, bottom: 0 }}
              onClick={(state) => {
                if (state?.activeLabel) {
                  router.push(`/?year=${state.activeLabel}`);
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="year" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as DashboardChartsProps["yearlyHistory"][number] | undefined;
                  if (!row) return null;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-md text-xs space-y-1 tabular-nums">
                      <div className="font-semibold text-slate-900">{row.year} Season</div>
                      <div className="text-slate-700">
                        Run Volume: <span className="font-semibold">{row.runMiles.toLocaleString()} mi</span>
                      </div>
                      <div className="text-emerald-700 font-medium">
                        Avg Pace: {row.avgPace}
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="runMiles"
                name="Run Miles"
                fill="#0f172a"
                radius={[4, 4, 0, 0]}
                className="cursor-pointer"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Body Weight Trend */}
      {weightTrend.length > 1 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Body Weight Trend (Trailing 365 Days)
              </h2>
              <p className="text-xs text-slate-500">
                {weightTrend.length} weigh-ins logged · latest{" "}
                <span className="font-semibold text-slate-700">
                  {weightTrend[weightTrend.length - 1]?.weightLbs.toFixed(1)} lbs
                </span>{" "}
                ({weightTrend[0]?.date} → {weightTrend[weightTrend.length - 1]?.date})
              </p>
            </div>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weightTrend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  tickFormatter={(v: string) => {
                    const [y, m] = v.split("-");
                    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                    const mLabel = months[Number(m) - 1] ?? m;
                    return `${mLabel} '${y?.slice(2) ?? ""}`;
                  }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={36}
                />
                <YAxis
                  domain={["dataMin - 2", "dataMax + 2"]}
                  tick={{ fontSize: 12, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="weightLbs"
                  name="Weight (lbs)"
                  stroke="#0ea5e9"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
