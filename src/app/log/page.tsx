import Link from "next/link";
import { Search, ChevronLeft, ChevronRight, X, Users } from "lucide-react";
import { requireViewer } from "@/lib/require-owner";
import { getAvailableYears, getCompanionsList, getWorkoutsList } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import {
  ACTIVITY_BADGE_STYLES,
  ACTIVITY_TYPES,
  formatDistance,
  formatDuration,
  formatPace,
} from "@/lib/units";

export const dynamic = "force-dynamic";

export default async function TrainingLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    activity?: string;
    year?: string;
    search?: string;
    equipmentId?: string;
    courseId?: string;
    personId?: string;
    companion?: string;
    page?: string;
  }>;
}) {
  const owner = await requireViewer();
  const params = await searchParams;
  const activity = params.activity || "All";
  const year = params.year && Number.isFinite(Number(params.year)) ? Number(params.year) : undefined;
  const search = params.search || "";
  const equipmentId = params.equipmentId || undefined;
  const courseId = params.courseId || undefined;
  const personId = params.personId || undefined;
  const companion = params.companion || undefined;
  const page = params.page && Number.isFinite(Number(params.page)) ? Number(params.page) : 1;

  const [data, years, companionsList] = await Promise.all([
    getWorkoutsList({
      activity,
      year,
      search,
      equipmentId,
      courseId,
      personId,
      companion,
      page,
      pageSize: 30,
    }),
    getAvailableYears(),
    getCompanionsList(),
  ]);

  const matchedPerson = personId
    ? companionsList.find((c) => c.id === personId)
    : companion
      ? companionsList.find((c) => c.name.toLowerCase() === companion.trim().toLowerCase())
      : undefined;
  const activePersonId = personId ?? matchedPerson?.id;
  const activePersonLabel = matchedPerson?.name ?? companion;

  function buildUrl(overrides: Record<string, string | number | undefined>) {
    const q = new URLSearchParams();
    const merged = {
      activity: activity !== "All" ? activity : undefined,
      year: year ? String(year) : undefined,
      search: search || undefined,
      equipmentId,
      courseId,
      personId: activePersonId,
      companion: activePersonId ? undefined : companion,
      page: "1",
      ...overrides,
    };
    for (const [k, v] of Object.entries(merged)) {
      if (v != null && String(v).trim() !== "" && !(k === "activity" && v === "All")) {
        q.set(k, String(v));
      }
    }
    const qs = q.toString();
    return qs ? `/log?${qs}` : "/log";
  }

  return (
    <AppShell owner={owner} activePath="/log">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Training Log</h1>
            <p className="text-sm text-slate-500 tabular-nums">
              {data.total.toLocaleString()} matching workouts
              {equipmentId ? " · filtered by equipment" : ""}
              {courseId ? " · filtered by course" : ""}
              {activePersonLabel ? ` · with ${activePersonLabel}` : ""}
            </p>
          </div>
          {(equipmentId || courseId || personId || companion || search || year || activity !== "All") && (
            <Link
              href="/log"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 bg-white rounded-lg px-3 py-1.5 self-start"
            >
              <X className="h-3.5 w-3.5" />
              Clear filters
            </Link>
          )}
        </div>

        {/* Filters */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {["All", ...ACTIVITY_TYPES].map((act) => (
              <Link
                key={act}
                href={buildUrl({ activity: act, page: 1 })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activity === act
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {act}
              </Link>
            ))}
          </div>

          <form method="GET" action="/log" className="flex flex-col sm:flex-row gap-2.5">
            {activity !== "All" && <input type="hidden" name="activity" value={activity} />}
            {equipmentId && <input type="hidden" name="equipmentId" value={equipmentId} />}
            {courseId && <input type="hidden" name="courseId" value={courseId} />}

            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                name="search"
                defaultValue={search}
                placeholder="Search notes, courses, shoes, people, intervals..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>

            {companionsList.length > 0 && (
              <select
                name="personId"
                defaultValue={activePersonId ?? ""}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:bg-white focus:outline-none"
              >
                <option value="">All People</option>
                {companionsList.map((c) => (
                  <option key={c.id} value={c.id}>
                    With {c.name} ({c.count})
                  </option>
                ))}
              </select>
            )}

            <select
              name="year"
              defaultValue={year ? String(year) : ""}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              <option value="">All Years</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
            >
              Filter
            </button>
          </form>
        </div>

        {/* Table */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Activity</th>
                  <th className="py-3 px-4 font-semibold text-right">Distance</th>
                  <th className="py-3 px-4 font-semibold text-right">Duration</th>
                  <th className="py-3 px-4 font-semibold text-right">Pace / Speed</th>
                  <th className="py-3 px-4 font-semibold text-right">Avg HR</th>
                  <th className="py-3 px-4 font-semibold">Course / Notes</th>
                  <th className="py-3 px-4 font-semibold">Gear</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500">
                      No workouts match your filters.
                    </td>
                  </tr>
                ) : (
                  data.items.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4 tabular-nums font-medium text-slate-800 whitespace-nowrap">
                        <Link href={`/workouts/${w.id}`} className="hover:text-emerald-700">
                          {w.workoutDate}
                        </Link>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <Link href={`/workouts/${w.id}`} className="inline-flex items-center gap-1.5">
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
                      <td className="py-3 px-4 text-right tabular-nums text-slate-500 whitespace-nowrap">
                        {w.avgHr ? `${w.avgHr} bpm` : "—"}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <Link href={`/workouts/${w.id}`} className="block truncate text-slate-700 hover:text-emerald-700">
                          {w.courseName || w.intervalGroupName || w.notes || "—"}
                        </Link>
                        {w.courseName && w.notes && (
                          <div className="text-xs text-slate-400 truncate">{w.notes}</div>
                        )}
                        {w.companions && w.companions.length > 0 && (
                          <div className="mt-1 flex items-center gap-1 flex-wrap">
                            <Users className="h-3 w-3 text-emerald-600 shrink-0" />
                            {w.companions.map((person) => (
                              <Link
                                key={person.id}
                                href={buildUrl({ personId: person.id, companion: undefined, page: 1 })}
                                className="rounded bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                {person.name}
                              </Link>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 max-w-[180px] truncate">
                        {w.equipmentName || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
            <span className="tabular-nums">
              Page {data.page} of {data.totalPages} ({data.total.toLocaleString()} workouts)
            </span>
            <div className="flex items-center gap-2">
              {data.page > 1 && (
                <Link
                  href={buildUrl({ page: data.page - 1 })}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium hover:bg-slate-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Link>
              )}
              {data.page < data.totalPages && (
                <Link
                  href={buildUrl({ page: data.page + 1 })}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium hover:bg-slate-50"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
