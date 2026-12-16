import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/require-owner";
import { getFormOptions, getWorkoutDetail } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { WorkoutForm } from "@/components/WorkoutForm";
import { formatDuration, metersToUnit, normalizeUnit } from "@/lib/units";

export const dynamic = "force-dynamic";

function resolveInitialDistance(
  displayDistance: string | null,
  distanceM: number | null,
  displayUnit: string | null,
  activityType: string
): { distance: string; unit: string } {
  const unit = normalizeUnit(displayUnit || (activityType === "Swim" ? "yd" : "mi"));
  if (displayDistance != null) {
    const n = Number(displayDistance);
    if (Number.isFinite(n)) return { distance: String(n), unit };
  }
  if (distanceM != null && Number.isFinite(distanceM)) {
    const converted = metersToUnit(distanceM, unit);
    const rounded = unit === "yd" || unit === "m" ? Math.round(converted) : Number(converted.toFixed(2));
    return { distance: String(rounded), unit };
  }
  return { distance: "", unit };
}

export default async function EditWorkoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const owner = await requireOwner();
  const { id } = await params;
  const [detail, options] = await Promise.all([getWorkoutDetail(id), getFormOptions()]);
  if (!detail) notFound();

  const { workout, race, weight, intervals, exercises, companions } = detail;
  const workoutDist = resolveInitialDistance(
    workout.displayDistance,
    workout.distanceM,
    workout.displayUnit,
    workout.activityType
  );

  return (
    <AppShell owner={owner} activePath="/log">
      <div className="max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Edit Workout</h1>
          <p className="text-sm text-slate-500">
            Update session metrics, splits, equipment, or notes.
          </p>
        </div>
        <WorkoutForm
          options={options}
          initial={{
            id: workout.id,
            workoutDate: workout.workoutDate,
            activityType: workout.activityType,
            subtype: workout.subtype ?? "Default",
            distance: workoutDist.distance,
            unit: workoutDist.unit,
            duration: workout.durationSec ? formatDuration(workout.durationSec) : "",
            avgHr: workout.avgHr ? String(workout.avgHr) : "",
            maxHr: workout.maxHr ? String(workout.maxHr) : "",
            restHr: workout.restHr ? String(workout.restHr) : "",
            effort: workout.effort ? String(workout.effort) : "",
            quality: workout.quality ? String(workout.quality) : "",
            excludeFromPr: workout.excludeFromPr,
            tempF: workout.tempF ? String(Number(workout.tempF)) : "",
            weatherConditions: workout.weatherConditions ?? [],
            courseId: workout.courseId ?? "",
            equipmentId: workout.equipmentId ?? "",
            bodyWeightLbs: weight?.weightLbs ? String(Number(weight.weightLbs)) : "",
            companions: companions.map((p) => p.name),
            intervalGroupName: workout.intervalGroupName ?? "",
            notes: workout.notes ?? "",
            externalUrl: workout.externalUrl ?? "",
            fieldPlacement: race?.fieldPlacement ? String(race.fieldPlacement) : "",
            fieldSize: race?.fieldSize ? String(race.fieldSize) : "",
            genderPlacement: race?.genderPlacement ? String(race.genderPlacement) : "",
            genderSize: race?.genderSize ? String(race.genderSize) : "",
            groupPlacement: race?.groupPlacement ? String(race.groupPlacement) : "",
            groupSize: race?.groupSize ? String(race.groupSize) : "",
            groupMinAge: race?.groupMinAge ? String(race.groupMinAge) : "",
            groupMaxAge: race?.groupMaxAge ? String(race.groupMaxAge) : "",
            intervals: intervals.map((iv) => {
              const ivDist = resolveInitialDistance(
                iv.displayDistance,
                iv.distanceM,
                iv.displayUnit,
                workout.activityType
              );
              return {
                intervalType: iv.intervalType,
                distance: ivDist.distance,
                unit: ivDist.unit,
                duration: iv.durationSec ? formatDuration(iv.durationSec) : "",
                avgHr: iv.avgHr ? String(iv.avgHr) : "",
                maxHr: iv.maxHr ? String(iv.maxHr) : "",
                notes: iv.notes ?? "",
              };
            }),
            exercises: exercises.map((ex) => ({
              name: ex.name,
              sets: ex.sets ? String(ex.sets) : "",
              reps: ex.reps ? String(ex.reps) : "",
              weightLbs: ex.weightLbs ? String(Number(ex.weightLbs)) : "",
              notes: ex.notes ?? "",
            })),
          }}
        />
      </div>
    </AppShell>
  );
}
