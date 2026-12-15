import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Clock,
  CloudSun,
  Dumbbell,
  ExternalLink,
  Footprints,
  HeartPulse,
  MapPin,
  Pencil,
  Scale,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import { requireOwner } from "@/lib/require-owner";
import { getWorkoutDetail } from "@/lib/queries";
import { deleteWorkoutAction } from "@/app/actions";
import { AppShell } from "@/components/AppShell";
import { WorkoutRouteMap } from "@/components/WorkoutRouteMap";
import {
  ACTIVITY_BADGE_STYLES,
  formatDistance,
  formatDuration,
  formatPace,
} from "@/lib/units";

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const owner = await requireOwner();
  const { id } = await params;
  const detail = await getWorkoutDetail(id);
  if (!detail) notFound();

  const { workout, course, equipment, race, weight, intervals, exercises, companions, route } = detail;

  return (
    <AppShell owner={owner} activePath="/log">
      <div className="max-w-5xl space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              href="/log"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Training Log
            </Link>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  ACTIVITY_BADGE_STYLES[workout.activityType] ?? ACTIVITY_BADGE_STYLES.Other
                }`}
              >
                {workout.activityType}
              </span>
              {workout.subtype && workout.subtype !== "Default" && (
                <span className="text-sm font-medium text-slate-500">{workout.subtype}</span>
              )}
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {course?.name || workout.intervalGroupName || `${workout.activityType} Session`}
              </h1>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Calendar className="h-3.5 w-3.5" />
                {workout.workoutDate}
              </span>
              {workout.excludeFromPr && (
                <span className="rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 font-medium">
                  Excluded from PRs
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/workouts/${workout.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-4 w-4" />
              Edit
            </Link>
            <form
              action={async () => {
                "use server";
                await deleteWorkoutAction(workout.id);
              }}
            >
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
            </form>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Distance
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {formatDistance(workout.distanceM, workout.displayDistance, workout.displayUnit)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Duration
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {formatDuration(workout.durationSec)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Pace / Speed
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
              {formatPace(workout.activityType, workout.distanceM, workout.durationSec)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Heart Rate
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {workout.avgHr ? `${workout.avgHr} bpm` : "—"}
            </div>
            {(workout.maxHr || workout.restHr) && (
              <div className="text-xs text-slate-500 tabular-nums">
                {workout.maxHr ? `Max ${workout.maxHr}` : ""}
                {workout.maxHr && workout.restHr ? " · " : ""}
                {workout.restHr ? `Rest ${workout.restHr}` : ""}
              </div>
            )}
          </div>
        </div>

        {/* GPS Route Map & Elevation Profile */}
        {route && (
          <WorkoutRouteMap
            polyline={route.polyline}
            elevations={route.elevations}
            elevationGainFt={route.elevationGainFt}
            activityType={workout.activityType}
          />
        )}

        {/* Metadata Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-sm">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Details & Context
            </h2>
            {equipment && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-2">
                  <Footprints className="h-4 w-4" /> Equipment
                </span>
                <Link
                  href={`/log?equipmentId=${equipment.id}`}
                  className="font-medium text-emerald-700 hover:underline"
                >
                  {equipment.name}
                </Link>
              </div>
            )}
            {course && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-2">
                  <MapPin className="h-4 w-4" /> Course
                </span>
                <Link
                  href={`/log?courseId=${course.id}`}
                  className="font-medium text-emerald-700 hover:underline"
                >
                  {course.name}
                </Link>
              </div>
            )}
            {companions.length > 0 && (
              <div className="flex items-start justify-between gap-3">
                <span className="text-slate-500 inline-flex items-center gap-2 shrink-0">
                  <Users className="h-4 w-4" /> Exercised With
                </span>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {companions.map((person) => (
                    <Link
                      key={person.id}
                      href={`/log?personId=${person.id}`}
                      className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition"
                    >
                      {person.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {weight && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-2">
                  <Scale className="h-4 w-4" /> Body Weight
                </span>
                <span className="font-semibold tabular-nums">{weight.weightLbs} lbs</span>
              </div>
            )}
            {(workout.tempF || (workout.weatherConditions && workout.weatherConditions.length > 0)) && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-2">
                  <CloudSun className="h-4 w-4" /> Weather
                </span>
                <span className="font-medium text-slate-800">
                  {workout.tempF ? `${workout.tempF}°F` : ""}
                  {workout.tempF && workout.weatherConditions?.length ? " · " : ""}
                  {workout.weatherConditions?.join(", ")}
                </span>
              </div>
            )}
            {(workout.effort || workout.quality) && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-2">
                  <HeartPulse className="h-4 w-4" /> Effort / Quality
                </span>
                <span className="tabular-nums font-medium">
                  {workout.effort ? `Effort ${workout.effort}/10` : ""}
                  {workout.effort && workout.quality ? " · " : ""}
                  {workout.quality ? `Quality ${workout.quality}/10` : ""}
                </span>
              </div>
            )}
            {workout.externalUrl && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-2">
                  <ExternalLink className="h-4 w-4" /> Link
                </span>
                <a
                  href={workout.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-700 hover:underline truncate max-w-[240px]"
                >
                  {workout.externalUrl}
                </a>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Notes
            </h2>
            <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
              {workout.notes || "No notes logged for this session."}
            </p>
          </div>
        </div>

        {/* Race Placement */}
        {race && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Trophy className="h-4 w-4 text-amber-600" />
              <h2 className="text-base font-semibold text-slate-900">Race Results</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              {race.fieldPlacement && (
                <div className="rounded-xl bg-white border border-amber-200/70 p-3">
                  <div className="text-xs text-slate-500">Overall</div>
                  <div className="text-lg font-bold tabular-nums text-slate-900">
                    #{race.fieldPlacement.toLocaleString()}
                    {race.fieldSize ? ` / ${race.fieldSize.toLocaleString()}` : ""}
                  </div>
                  {race.fieldSize && (
                    <div className="text-xs text-emerald-700 tabular-nums">
                      Top {((race.fieldPlacement / race.fieldSize) * 100).toFixed(1)}%
                    </div>
                  )}
                </div>
              )}
              {race.genderPlacement && (
                <div className="rounded-xl bg-white border border-amber-200/70 p-3">
                  <div className="text-xs text-slate-500">Gender</div>
                  <div className="text-lg font-bold tabular-nums text-slate-900">
                    #{race.genderPlacement.toLocaleString()}
                    {race.genderSize ? ` / ${race.genderSize.toLocaleString()}` : ""}
                  </div>
                </div>
              )}
              {race.groupPlacement && (
                <div className="rounded-xl bg-white border border-amber-200/70 p-3">
                  <div className="text-xs text-slate-500">
                    Age Group
                    {race.groupMinAge || race.groupMaxAge
                      ? ` (${race.groupMinAge ?? ""}–${race.groupMaxAge ?? ""})`
                      : ""}
                  </div>
                  <div className="text-lg font-bold tabular-nums text-slate-900">
                    #{race.groupPlacement.toLocaleString()}
                    {race.groupSize ? ` / ${race.groupSize.toLocaleString()}` : ""}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Intervals / Laps */}
        {intervals.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Splits & Intervals {workout.intervalGroupName ? `— ${workout.intervalGroupName}` : ""}
                </h2>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">{intervals.length} splits</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4">#</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4 text-right">Distance</th>
                    <th className="py-2.5 px-4 text-right">Time</th>
                    <th className="py-2.5 px-4 text-right">Pace</th>
                    <th className="py-2.5 px-4 text-right">Avg HR</th>
                    <th className="py-2.5 px-4 text-right">Max HR</th>
                    <th className="py-2.5 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {intervals.map((iv) => (
                    <tr
                      key={iv.id}
                      className={iv.intervalType !== "Interval" ? "bg-slate-50/70 text-slate-500" : ""}
                    >
                      <td className="py-2.5 px-4 tabular-nums text-slate-400">{iv.seqOrder}</td>
                      <td className="py-2.5 px-4 font-medium">{iv.intervalType}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {formatDistance(iv.distanceM, iv.displayDistance, iv.displayUnit)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-medium">
                        {formatDuration(iv.durationSec)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-emerald-700">
                        {formatPace(workout.activityType, iv.distanceM, iv.durationSec)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {iv.avgHr ?? "—"}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {iv.maxHr ?? "—"}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">{iv.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Strength Exercises */}
        {exercises.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-violet-600" />
              <h2 className="text-base font-semibold text-slate-900">Strength Exercises</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4">Exercise</th>
                    <th className="py-2.5 px-4 text-right">Sets</th>
                    <th className="py-2.5 px-4 text-right">Reps</th>
                    <th className="py-2.5 px-4 text-right">Weight</th>
                    <th className="py-2.5 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {exercises.map((ex) => (
                    <tr key={ex.id}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{ex.name}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{ex.sets ?? "—"}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{ex.reps ?? "—"}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {ex.weightLbs ? `${ex.weightLbs} lbs` : "—"}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">{ex.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
