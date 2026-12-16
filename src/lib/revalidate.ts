import { revalidatePath } from "next/cache";

const TRAINING_PATHS = [
  "/",
  "/calendar",
  "/log",
  "/reports",
  "/map",
  "/equipment",
  "/courses",
  "/people",
  "/settings",
  "/workouts/new",
] as const;

export function revalidateTrainingViews(workoutId?: string) {
  for (const p of TRAINING_PATHS) {
    revalidatePath(p);
  }
  if (workoutId) {
    revalidatePath(`/workouts/${workoutId}`);
    revalidatePath(`/workouts/${workoutId}/edit`);
  }
}
