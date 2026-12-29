"use server";

import crypto from "node:crypto";
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, ensureLocalSchema, runAtomicBatch, type AtomicBatchItem } from "@/db";
import {
  trainingPlanItems,
  trainingPlans,
  trainingPlanWeeks,
  workouts,
} from "@/db/schema";
import { addDaysIso, isValidIsoDate, isValidUuid } from "@/lib/dates";
import {
  PLAN_ACTIVITY_TYPES,
  PLAN_ITEM_STATUSES,
  PLAN_STATUSES,
  PLAN_TARGET_MODES,
  parsePlanJson,
  type PlanStatus,
} from "@/lib/plan-schema";
import { requireOwnerAction } from "@/lib/require-owner";
import { revalidatePlanViews } from "@/lib/revalidate";
import { normalizeUnit, toMeters } from "@/lib/units";

const validIsoDate = z
  .string()
  .trim()
  .refine((v) => isValidIsoDate(v), {
    message: "Please enter a valid calendar date (YYYY-MM-DD).",
  });

// ---------------------------------------------------------------------------
// Import Plan from Canonical JSON
// ---------------------------------------------------------------------------

const importPlanInputSchema = z.object({
  rawJson: z.string().min(2),
  initialStatus: z.enum(["draft", "active"]).default("draft"),
  athleteContextJson: z.record(z.unknown()).optional().nullable(),
});

export async function importTrainingPlanAction(
  input: z.infer<typeof importPlanInputSchema>
): Promise<{ ok: true; planId: string } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();

    const parsedInput = importPlanInputSchema.safeParse(input);
    if (!parsedInput.success) {
      return { ok: false, error: "Invalid import payload." };
    }

    const parsed = parsePlanJson(parsedInput.data.rawJson);
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.errors[0] ?? "Plan JSON failed validation.",
      };
    }

    const { plan, endDate } = parsed;
    const planId = crypto.randomUUID();
    const now = new Date();

    const weekRows: Array<typeof trainingPlanWeeks.$inferInsert> = [];
    const itemRows: Array<typeof trainingPlanItems.$inferInsert> = [];

    for (const wk of plan.weeks) {
      const weekId = crypto.randomUUID();
      const weekStartDate = addDaysIso(plan.startDate, (wk.weekNumber - 1) * 7);
      weekRows.push({
        id: weekId,
        planId,
        weekNumber: wk.weekNumber,
        weekStartDate,
        phase: wk.phase?.trim() || null,
        focusNote: wk.focusNote?.trim() || null,
      });

      const dayCounts = new Map<string, number>();
      for (const item of wk.items) {
        const sortOrder = dayCounts.get(item.scheduledDate) ?? 0;
        dayCounts.set(item.scheduledDate, sortOrder + 1);

        const hasDist =
          item.targetDistance != null &&
          item.targetDistance > 0 &&
          (item.targetMode === "distance" ||
            item.targetMode === "distance_and_duration");
        const unit = hasDist ? normalizeUnit(item.targetUnit ?? "mi") : null;
        const targetDistanceM =
          hasDist && unit ? toMeters(item.targetDistance!, unit) : null;

        const hasDur =
          item.targetDurationMin != null &&
          item.targetDurationMin > 0 &&
          (item.targetMode === "duration" ||
            item.targetMode === "distance_and_duration");
        const targetDurationSec = hasDur
          ? Math.round(item.targetDurationMin! * 60)
          : null;

        itemRows.push({
          id: crypto.randomUUID(),
          planId,
          weekId,
          scheduledDate: item.scheduledDate,
          sortOrder,
          activityType: item.activityType,
          subtype: item.subtype?.trim() || null,
          title: item.title.trim(),
          targetMode: item.targetMode,
          targetDistanceM,
          displayDistance: hasDist ? item.targetDistance!.toFixed(3) : null,
          displayUnit: unit,
          targetDurationSec,
          targetIntensity: item.targetIntensity?.trim() || null,
          details: item.details?.trim() || null,
          status: "planned",
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    await runAtomicBatch((tx) => {
      const ops: AtomicBatchItem[] = [];
      if (parsedInput.data.initialStatus === "active") {
        ops.push(
          tx
            .update(trainingPlans)
            .set({ status: "archived", updatedAt: now })
            .where(eq(trainingPlans.status, "active"))
        );
      }
      ops.push(
        tx.insert(trainingPlans).values({
          id: planId,
          title: plan.title.trim(),
          goalSummary: plan.goalSummary?.trim() || null,
          startDate: plan.startDate,
          endDate,
          status: parsedInput.data.initialStatus,
          coachRationale: plan.coachRationale?.trim() || null,
          athleteContextJson: parsedInput.data.athleteContextJson ?? null,
          createdAt: now,
          updatedAt: now,
        })
      );
      if (weekRows.length > 0) {
        ops.push(tx.insert(trainingPlanWeeks).values(weekRows));
      }
      if (itemRows.length > 0) {
        ops.push(tx.insert(trainingPlanItems).values(itemRows));
      }
      return ops;
    });

    revalidatePlanViews(planId);
    return { ok: true, planId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to import training plan.",
    };
  }
}

// ---------------------------------------------------------------------------
// Create Blank Plan Scaffold
// ---------------------------------------------------------------------------

const blankPlanSchema = z.object({
  title: z.string().trim().min(1, "Plan title is required").max(160),
  goalSummary: z.string().trim().max(1000).optional().default(""),
  startDate: validIsoDate,
  weeksCount: z.number().int().min(4).max(26),
  initialStatus: z.enum(["draft", "active"]).default("draft"),
});

export async function createBlankPlanAction(
  input: z.infer<typeof blankPlanSchema>
): Promise<{ ok: true; planId: string } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();

    const parsed = blankPlanSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid plan input.",
      };
    }

    const { title, goalSummary, startDate, weeksCount, initialStatus } = parsed.data;
    const planId = crypto.randomUUID();
    const endDate = addDaysIso(startDate, weeksCount * 7 - 1);
    const now = new Date();

    const weekRows: Array<typeof trainingPlanWeeks.$inferInsert> = Array.from(
      { length: weeksCount },
      (_, idx) => ({
        id: crypto.randomUUID(),
        planId,
        weekNumber: idx + 1,
        weekStartDate: addDaysIso(startDate, idx * 7),
        phase: null,
        focusNote: null,
      })
    );

    await runAtomicBatch((tx) => {
      const ops: AtomicBatchItem[] = [];
      if (initialStatus === "active") {
        ops.push(
          tx
            .update(trainingPlans)
            .set({ status: "archived", updatedAt: now })
            .where(eq(trainingPlans.status, "active"))
        );
      }
      ops.push(
        tx.insert(trainingPlans).values({
          id: planId,
          title,
          goalSummary: goalSummary || null,
          startDate,
          endDate,
          status: initialStatus,
          coachRationale: null,
          athleteContextJson: null,
          createdAt: now,
          updatedAt: now,
        }),
        tx.insert(trainingPlanWeeks).values(weekRows)
      );
      return ops;
    });

    revalidatePlanViews(planId);
    return { ok: true, planId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to create plan.",
    };
  }
}

// ---------------------------------------------------------------------------
// Update Plan Metadata & Status / Delete Plan
// ---------------------------------------------------------------------------

const updatePlanMetaSchema = z.object({
  planId: z.string().uuid(),
  title: z.string().trim().min(1).max(160).optional(),
  goalSummary: z.string().trim().max(1000).optional().nullable(),
  status: z.enum(PLAN_STATUSES).optional(),
  coachRationale: z.string().trim().max(8000).optional().nullable(),
});

export async function updatePlanMetaAction(
  input: z.infer<typeof updatePlanMetaSchema>
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();

    const parsed = updatePlanMetaSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid plan update.",
      };
    }

    const { planId, title, goalSummary, status, coachRationale } = parsed.data;
    const now = new Date();

    const updates: Partial<typeof trainingPlans.$inferInsert> = {
      updatedAt: now,
    };
    if (title !== undefined) updates.title = title;
    if (goalSummary !== undefined) updates.goalSummary = goalSummary || null;
    if (status !== undefined) updates.status = status;
    if (coachRationale !== undefined) updates.coachRationale = coachRationale || null;

    await runAtomicBatch((tx) => {
      const ops: AtomicBatchItem[] = [];
      if (status === "active") {
        ops.push(
          tx
            .update(trainingPlans)
            .set({ status: "archived", updatedAt: now })
            .where(and(eq(trainingPlans.status, "active"), ne(trainingPlans.id, planId)))
        );
      }
      ops.push(
        tx.update(trainingPlans).set(updates).where(eq(trainingPlans.id, planId))
      );
      return ops;
    });

    revalidatePlanViews(planId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update plan.",
    };
  }
}

export async function setPlanStatusAction(
  planId: string,
  status: PlanStatus
): Promise<{ ok: true } | { ok: false; error: string }> {
  return updatePlanMetaAction({ planId, status });
}

export async function deletePlanAction(
  planId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();
    if (!isValidUuid(planId)) {
      return { ok: false, error: "Invalid plan ID." };
    }
    await db.delete(trainingPlans).where(eq(trainingPlans.id, planId));
    revalidatePlanViews(planId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete plan.",
    };
  }
}

// ---------------------------------------------------------------------------
// Update Week Metadata
// ---------------------------------------------------------------------------

const updateWeekSchema = z.object({
  planId: z.string().uuid(),
  weekId: z.string().uuid(),
  phase: z.string().trim().max(60).optional().nullable(),
  focusNote: z.string().trim().max(500).optional().nullable(),
});

export async function updatePlanWeekAction(
  input: z.infer<typeof updateWeekSchema>
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();

    const parsed = updateWeekSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid week update.",
      };
    }

    const { planId, weekId, phase, focusNote } = parsed.data;
    await db
      .update(trainingPlanWeeks)
      .set({
        phase: phase?.trim() || null,
        focusNote: focusNote?.trim() || null,
      })
      .where(
        and(
          eq(trainingPlanWeeks.id, weekId),
          eq(trainingPlanWeeks.planId, planId)
        )
      );

    revalidatePlanViews(planId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update week.",
    };
  }
}

// ---------------------------------------------------------------------------
// Daily Plan Item CRUD, Status Check-Off & Workout Linkage
// ---------------------------------------------------------------------------

const upsertItemSchema = z.object({
  planId: z.string().uuid(),
  itemId: z.string().uuid().optional(),
  scheduledDate: validIsoDate,
  activityType: z.enum(PLAN_ACTIVITY_TYPES),
  subtype: z.string().trim().max(80).optional().nullable(),
  title: z.string().trim().min(1, "Title is required").max(160),
  targetMode: z.enum(PLAN_TARGET_MODES),
  targetDistance: z.string().optional().default(""),
  targetUnit: z.string().optional().default("mi"),
  targetDurationMin: z.string().optional().default(""),
  targetIntensity: z.string().trim().max(120).optional().default(""),
  details: z.string().trim().max(2000).optional().default(""),
  actualNotes: z.string().trim().max(2000).optional().default(""),
});

export async function upsertPlanItemAction(
  input: z.infer<typeof upsertItemSchema>
): Promise<{ ok: true; itemId: string } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();

    const parsed = upsertItemSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid activity details.",
      };
    }

    const d = parsed.data;

    // Resolve matching week within the plan for scheduledDate
    const weeks = await db
      .select()
      .from(trainingPlanWeeks)
      .where(eq(trainingPlanWeeks.planId, d.planId))
      .orderBy(asc(trainingPlanWeeks.weekNumber));

    const targetWeek = weeks.find(
      (w) =>
        d.scheduledDate >= w.weekStartDate &&
        d.scheduledDate <= addDaysIso(w.weekStartDate, 6)
    );

    if (!targetWeek) {
      const first = weeks[0]?.weekStartDate ?? "";
      const last = weeks.length
        ? addDaysIso(weeks[weeks.length - 1].weekStartDate, 6)
        : "";
      return {
        ok: false,
        error: `Date ${d.scheduledDate} is outside this plan's window (${first} to ${last}).`,
      };
    }

    const parsedDist =
      d.targetDistance.trim() !== "" ? Number(d.targetDistance.trim()) : null;
    const parsedDurMin =
      d.targetDurationMin.trim() !== "" ? Number(d.targetDurationMin.trim()) : null;

    if (
      (d.targetMode === "distance" || d.targetMode === "distance_and_duration") &&
      (parsedDist == null || !Number.isFinite(parsedDist) || parsedDist <= 0)
    ) {
      return { ok: false, error: "Please enter a positive target distance." };
    }
    if (
      (d.targetMode === "duration" || d.targetMode === "distance_and_duration") &&
      (parsedDurMin == null || !Number.isFinite(parsedDurMin) || parsedDurMin <= 0)
    ) {
      return { ok: false, error: "Please enter a positive target duration (minutes)." };
    }

    const useDist =
      parsedDist != null &&
      Number.isFinite(parsedDist) &&
      parsedDist > 0 &&
      (d.targetMode === "distance" || d.targetMode === "distance_and_duration");
    const unit = useDist ? normalizeUnit(d.targetUnit) : null;
    const targetDistanceM = useDist && unit ? toMeters(parsedDist, unit) : null;

    const useDur =
      parsedDurMin != null &&
      Number.isFinite(parsedDurMin) &&
      parsedDurMin > 0 &&
      (d.targetMode === "duration" || d.targetMode === "distance_and_duration");
    const targetDurationSec = useDur ? Math.round(parsedDurMin * 60) : null;

    const now = new Date();

    if (d.itemId) {
      await db
        .update(trainingPlanItems)
        .set({
          weekId: targetWeek.id,
          scheduledDate: d.scheduledDate,
          activityType: d.activityType,
          subtype: d.subtype?.trim() || null,
          title: d.title,
          targetMode: d.targetMode,
          targetDistanceM,
          displayDistance: useDist ? parsedDist!.toFixed(3) : null,
          displayUnit: unit,
          targetDurationSec,
          targetIntensity: d.targetIntensity || null,
          details: d.details || null,
          actualNotes: d.actualNotes || null,
          updatedAt: now,
        })
        .where(
          and(
            eq(trainingPlanItems.id, d.itemId),
            eq(trainingPlanItems.planId, d.planId)
          )
        );
      revalidatePlanViews(d.planId);
      return { ok: true, itemId: d.itemId };
    }

    const existingSameDay = await db
      .select({ id: trainingPlanItems.id })
      .from(trainingPlanItems)
      .where(
        and(
          eq(trainingPlanItems.planId, d.planId),
          eq(trainingPlanItems.scheduledDate, d.scheduledDate)
        )
      );

    const newId = crypto.randomUUID();
    await db.insert(trainingPlanItems).values({
      id: newId,
      planId: d.planId,
      weekId: targetWeek.id,
      scheduledDate: d.scheduledDate,
      sortOrder: existingSameDay.length,
      activityType: d.activityType,
      subtype: d.subtype?.trim() || null,
      title: d.title,
      targetMode: d.targetMode,
      targetDistanceM,
      displayDistance: useDist ? parsedDist!.toFixed(3) : null,
      displayUnit: unit,
      targetDurationSec,
      targetIntensity: d.targetIntensity || null,
      details: d.details || null,
      actualNotes: d.actualNotes || null,
      status: "planned",
      createdAt: now,
      updatedAt: now,
    });

    revalidatePlanViews(d.planId);
    return { ok: true, itemId: newId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save planned activity.",
    };
  }
}

export async function deletePlanItemAction(
  planId: string,
  itemId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();
    if (!isValidUuid(planId) || !isValidUuid(itemId)) {
      return { ok: false, error: "Invalid identifier." };
    }
    await db
      .delete(trainingPlanItems)
      .where(
        and(
          eq(trainingPlanItems.id, itemId),
          eq(trainingPlanItems.planId, planId)
        )
      );
    revalidatePlanViews(planId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to delete activity.",
    };
  }
}

const updateItemStatusSchema = z.object({
  planId: z.string().uuid(),
  itemId: z.string().uuid(),
  status: z.enum(PLAN_ITEM_STATUSES),
  actualNotes: z.string().trim().max(2000).optional(),
});

export async function updatePlanItemStatusAction(
  input: z.infer<typeof updateItemStatusSchema>
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();

    const parsed = updateItemStatusSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Invalid status update." };
    }

    const { planId, itemId, status, actualNotes } = parsed.data;
    const now = new Date();
    const updates: Partial<typeof trainingPlanItems.$inferInsert> = {
      status,
      completedAt: status === "completed" || status === "partial" ? now : null,
      updatedAt: now,
    };
    if (actualNotes !== undefined) {
      updates.actualNotes = actualNotes || null;
    }

    await db
      .update(trainingPlanItems)
      .set(updates)
      .where(
        and(
          eq(trainingPlanItems.id, itemId),
          eq(trainingPlanItems.planId, planId)
        )
      );

    revalidatePlanViews(planId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update status.",
    };
  }
}

const linkWorkoutSchema = z.object({
  planId: z.string().uuid(),
  itemId: z.string().uuid(),
  workoutId: z.string().uuid().nullable(),
});

export async function linkPlanItemWorkoutAction(
  input: z.infer<typeof linkWorkoutSchema>
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireOwnerAction();
    await ensureLocalSchema();

    const parsed = linkWorkoutSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Invalid workout link request." };
    }

    const { planId, itemId, workoutId } = parsed.data;
    const now = new Date();

    const [existingItem] = await db
      .select({ id: trainingPlanItems.id, status: trainingPlanItems.status })
      .from(trainingPlanItems)
      .where(
        and(
          eq(trainingPlanItems.id, itemId),
          eq(trainingPlanItems.planId, planId)
        )
      )
      .limit(1);

    if (!existingItem) {
      return { ok: false, error: "Planned activity not found." };
    }

    if (workoutId) {
      const [wk] = await db
        .select({ id: workouts.id })
        .from(workouts)
        .where(eq(workouts.id, workoutId))
        .limit(1);
      if (!wk) {
        return { ok: false, error: "Selected workout no longer exists." };
      }
    }

    const nextStatus =
      workoutId && existingItem.status === "planned"
        ? "completed"
        : existingItem.status;

    await db
      .update(trainingPlanItems)
      .set({
        linkedWorkoutId: workoutId,
        status: nextStatus,
        completedAt:
          nextStatus === "completed" || nextStatus === "partial" ? now : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(trainingPlanItems.id, itemId),
          eq(trainingPlanItems.planId, planId)
        )
      );

    revalidatePlanViews(planId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to link workout.",
    };
  }
}
