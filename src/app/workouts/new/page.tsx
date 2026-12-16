import { requireOwner } from "@/lib/require-owner";
import { getLocalTodayIso, isValidIsoDate } from "@/lib/dates";
import { getFormOptions } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { WorkoutForm } from "@/components/WorkoutForm";

export const dynamic = "force-dynamic";

export default async function NewWorkoutPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const owner = await requireOwner();
  const [params, options] = await Promise.all([searchParams, getFormOptions()]);
  const initialDate =
    params.date && isValidIsoDate(params.date) ? params.date : getLocalTodayIso();

  return (
    <AppShell owner={owner} activePath="/log">
      <div className="max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Log New Workout</h1>
          <p className="text-sm text-slate-500">
            Record a run, ride, swim, walk, or strength session.
          </p>
        </div>
        <WorkoutForm
          initial={{
            workoutDate: initialDate,
          }}
          options={options}
        />
      </div>
    </AppShell>
  );
}
