import Link from "next/link";
import { MapPin, Search, Trophy } from "lucide-react";
import { requireOwner } from "@/lib/require-owner";
import { getCoursesList, getRacesList } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { formatDistance, formatDuration, formatPace } from "@/lib/units";

export const dynamic = "force-dynamic";

export default async function CoursesAndRacesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const owner = await requireOwner();
  const params = await searchParams;
  const q = params.q || "";

  const [courseList, races] = await Promise.all([getCoursesList(q), getRacesList()]);

  return (
    <AppShell owner={owner} activePath="/courses">
      <div className="space-y-8">
        {/* Races Section */}
        <section id="races" className="space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-500" />
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Races & Courses
              </h1>
              <p className="text-sm text-slate-500">
                {races.length} races logged · {courseList.length} matching routes
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 font-semibold text-sm text-slate-900">
              Race History ({races.length})
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Race / Course</th>
                    <th className="py-2.5 px-4 text-right">Distance</th>
                    <th className="py-2.5 px-4 text-right">Time</th>
                    <th className="py-2.5 px-4 text-right">Pace</th>
                    <th className="py-2.5 px-4 text-right">Overall</th>
                    <th className="py-2.5 px-4 text-right">Age Group</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {races.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 tabular-nums whitespace-nowrap text-slate-700">
                        <Link href={`/workouts/${r.id}`} className="hover:text-emerald-700">
                          {r.workoutDate}
                        </Link>
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <Link href={`/workouts/${r.id}`} className="hover:text-emerald-700">
                          {r.courseName || r.notes || "Race"}
                        </Link>
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">
                        {formatDistance(r.distanceM, r.displayDistance, r.displayUnit)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                        {formatDuration(r.durationSec)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-500 whitespace-nowrap">
                        {formatPace("Run", r.distanceM, r.durationSec)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-600 whitespace-nowrap">
                        {r.fieldPlacement
                          ? `#${r.fieldPlacement}${r.fieldSize ? ` / ${r.fieldSize}` : ""}`
                          : "—"}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-600 whitespace-nowrap">
                        {r.groupPlacement
                          ? `#${r.groupPlacement}${r.groupSize ? ` / ${r.groupSize}` : ""}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Courses Library */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-emerald-600" />
              <h2 className="text-lg font-bold text-slate-900">Course & Route Library</h2>
            </div>

            <form method="GET" action="/courses" className="flex gap-2 w-full sm:w-80">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  name="q"
                  defaultValue={q}
                  placeholder="Search courses..."
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Search
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-4">Course Name</th>
                    <th className="py-3 px-4 text-right">Workouts</th>
                    <th className="py-3 px-4 text-right">Avg Distance</th>
                    <th className="py-3 px-4 text-right">Best Time</th>
                    <th className="py-3 px-4 text-right">Last Used</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {courseList.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <Link
                          href={`/log?courseId=${c.id}`}
                          className="hover:text-emerald-700 inline-flex items-center gap-2"
                        >
                          <span>{c.name}</span>
                          {c.hasGps && (
                            <span className="rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[10px] font-semibold">
                              GPS
                            </span>
                          )}
                        </Link>
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-700">
                        {c.workoutCount}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-600">
                        {c.avgDistM ? formatDistance(c.avgDistM, null, "mi") : "—"}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-emerald-700">
                        {formatDuration(c.bestDurationSec)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-500">
                        {c.lastUsed || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
