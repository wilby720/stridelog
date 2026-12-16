import Link from "next/link";
import { Trophy } from "lucide-react";
import { requireViewer } from "@/lib/require-owner";
import { getCoursesList, getRacesList } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { CoursesManager } from "@/components/CoursesManager";
import { formatDistance, formatDuration, formatPace } from "@/lib/units";

export const dynamic = "force-dynamic";

export default async function CoursesAndRacesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const owner = await requireViewer();
  const params = await searchParams;
  const q = params.q || "";

  const [courseList, races] = await Promise.all([getCoursesList(), getRacesList()]);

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
                {races.length} races logged · {courseList.length} courses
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
                        {formatPace(r.activityType, r.distanceM, r.durationSec)}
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
        <CoursesManager
          courses={courseList}
          initialSearch={q}
          readOnly={!owner.isOwner}
        />
      </div>
    </AppShell>
  );
}
