import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { requireViewer } from "@/lib/require-owner";
import { getLocalYearMonth } from "@/lib/dates";
import { getCalendarMonth } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import {
  ACTIVITY_BADGE_STYLES,
  formatDistance,
  formatDuration,
  metersToMiles,
} from "@/lib/units";

export const dynamic = "force-dynamic";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const owner = await requireViewer();
  const params = await searchParams;
  const { year: curYear, month: curMonth } = getLocalYearMonth();
  const year = params.year ? Number(params.year) : curYear;
  const month = params.month ? Number(params.month) : curMonth;
  const safeYear = Number.isFinite(year) && year >= 2000 && year <= 2100 ? year : curYear;
  const safeMonth = Number.isFinite(month) && month >= 1 && month <= 12 ? month : curMonth;

  const data = await getCalendarMonth(safeYear, safeMonth);

  const byDate = new Map<string, typeof data.workouts>();
  for (const w of data.workouts) {
    const arr = byDate.get(w.workoutDate) ?? [];
    arr.push(w);
    byDate.set(w.workoutDate, arr);
  }

  // Build week rows from gridStart to gridEnd
  const weeks: Array<{
    days: Array<{ dateStr: string; dayNum: number; inMonth: boolean }>;
    runMiles: number;
    bikeMiles: number;
    durationSec: number;
    workoutCount: number;
  }> = [];

  const cur = new Date(`${data.gridStart}T00:00:00Z`);
  const end = new Date(`${data.gridEnd}T00:00:00Z`);

  while (cur <= end) {
    const days: Array<{ dateStr: string; dayNum: number; inMonth: boolean }> = [];
    let runMiles = 0;
    let bikeMiles = 0;
    let durationSec = 0;
    let workoutCount = 0;

    for (let i = 0; i < 7; i++) {
      const dateStr = cur.toISOString().slice(0, 10);
      const dayNum = cur.getUTCDate();
      const inMonth = cur.getUTCMonth() + 1 === safeMonth;
      days.push({ dateStr, dayNum, inMonth });

      const dayWorkouts = byDate.get(dateStr) ?? [];
      for (const w of dayWorkouts) {
        if (w.activityType === "Health") continue;
        workoutCount++;
        if (w.durationSec) durationSec += w.durationSec;
        if (w.activityType === "Run") runMiles += metersToMiles(w.distanceM);
        if (w.activityType === "Bike") bikeMiles += metersToMiles(w.distanceM);
      }

      cur.setUTCDate(cur.getUTCDate() + 1);
    }

    weeks.push({ days, runMiles, bikeMiles, durationSec, workoutCount });
  }

  const prevMonth = safeMonth === 1 ? 12 : safeMonth - 1;
  const prevYear = safeMonth === 1 ? safeYear - 1 : safeYear;
  const nextMonth = safeMonth === 12 ? 1 : safeMonth + 1;
  const nextYear = safeMonth === 12 ? safeYear + 1 : safeYear;

  const monthRunMiles = data.workouts
    .filter(
      (w) =>
        w.activityType === "Run" &&
        w.workoutDate.startsWith(`${safeYear}-${String(safeMonth).padStart(2, "0")}`)
    )
    .reduce((acc, w) => acc + metersToMiles(w.distanceM), 0);

  const monthCount = data.workouts.filter(
    (w) =>
      w.activityType !== "Health" &&
      w.workoutDate.startsWith(`${safeYear}-${String(safeMonth).padStart(2, "0")}`)
  ).length;

  return (
    <AppShell owner={owner} activePath="/calendar">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {MONTH_NAMES[safeMonth - 1]} {safeYear}
            </h1>
            <p className="text-sm text-slate-500 tabular-nums">
              {monthRunMiles.toFixed(1)} run miles · {monthCount} workouts this month
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/calendar?year=${prevYear}&month=${prevMonth}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </Link>
            <Link
              href={`/calendar?year=${curYear}&month=${curMonth}`}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Today
            </Link>
            <Link
              href={`/calendar?year=${nextYear}&month=${nextMonth}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* RunningAhead-style 7-day + Weekly Summary Rail Calendar */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="grid grid-cols-8 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              {WEEKDAYS.map((d) => (
                <div key={d} className="px-3 py-2.5 border-r border-slate-200/80">
                  {d}
                </div>
              ))}
              <div className="px-3 py-2.5 bg-slate-100/80 text-slate-700">Week Total</div>
            </div>

            {weeks.map((week, wIdx) => (
              <div
                key={wIdx}
                className="grid grid-cols-8 border-b last:border-b-0 border-slate-200"
              >
                {week.days.map((day) => {
                  const items = byDate.get(day.dateStr) ?? [];
                  return (
                    <div
                      key={day.dateStr}
                      className={`min-h-[112px] p-2 border-r border-slate-200/80 group flex flex-col ${
                        day.inMonth ? "bg-white" : "bg-slate-50/70"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            day.inMonth ? "text-slate-700" : "text-slate-400"
                          }`}
                        >
                          {day.dayNum}
                        </span>
                        {owner.isOwner && (
                          <Link
                            href={`/workouts/new?date=${day.dateStr}`}
                            title={`Log workout on ${day.dateStr}`}
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>

                      <div className="space-y-1 flex-1">
                        {items.map((w) => (
                          <Link
                            key={w.id}
                            href={`/workouts/${w.id}`}
                            className={`block rounded-md border px-1.5 py-1 text-[11px] leading-tight transition hover:brightness-95 ${
                              ACTIVITY_BADGE_STYLES[w.activityType] ??
                              ACTIVITY_BADGE_STYLES.Other
                            }`}
                          >
                            <div className="font-semibold flex items-center justify-between gap-1">
                              <span className="truncate">{w.activityType}</span>
                              {w.distanceM != null && (
                                <span className="tabular-nums shrink-0">
                                  {formatDistance(
                                    w.distanceM,
                                    w.displayDistance,
                                    w.displayUnit
                                  )}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] opacity-80 truncate tabular-nums">
                              {w.durationSec ? formatDuration(w.durationSec) : ""}
                              {w.courseName ? ` · ${w.courseName}` : ""}
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  );
                })}

                {/* Weekly Totals Column */}
                <div className="p-2.5 bg-slate-50/80 flex flex-col justify-center">
                  <div className="text-sm font-bold tabular-nums text-emerald-700">
                    {week.runMiles.toFixed(1)} mi
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                    {week.bikeMiles > 0 && <div>Bike: {week.bikeMiles.toFixed(1)} mi</div>}
                    <div>{formatDuration(week.durationSec)}</div>
                    <div>{week.workoutCount} workouts</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
