"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Download,
  Edit3,
  ExternalLink,
  Link2,
  Map as MapIcon,
  MessageSquareText,
  Plus,
  RotateCcw,
  Trash2,
  Unlink,
  X,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  deletePlanAction,
  deletePlanItemAction,
  linkPlanItemWorkoutAction,
  updatePlanItemStatusAction,
  updatePlanMetaAction,
  updatePlanWeekAction,
  upsertPlanItemAction,
} from "@/app/plans/actions";
import { addDaysIso } from "@/lib/dates";
import type {
  LinkedWorkoutBrief,
  PlanDetailData,
  PlanItemDetail,
  PlanWeekDetail,
} from "@/lib/plan-queries";
import {
  ITEM_STATUS_STYLES,
  PLAN_ACTIVITY_BADGE_STYLES,
  PLAN_ACTIVITY_COLORS,
  PLAN_ACTIVITY_TYPES,
  PLAN_STATUS_STYLES,
  PLAN_STATUSES,
  formatPlanDateRange,
  formatPlanDayLabel,
  formatPlanItemTarget,
  getIsoDayOfWeek,
  type PlanActivityType,
  type PlanItemStatus,
  type PlanStatus,
  type PlanTargetMode,
} from "@/lib/plan-schema";
import {
  ACTIVITY_SUBTYPES,
  formatDistance,
  formatDuration,
  formatPace,
  metersToMiles,
} from "@/lib/units";

type WorkspaceTab = "week" | "roadmap" | "calendar";
type ChartMetric = "hours" | "runMiles" | "sessions";

interface ItemEditorState {
  itemId?: string;
  scheduledDate: string;
  activityType: PlanActivityType;
  subtype: string;
  title: string;
  targetMode: PlanTargetMode;
  targetDistance: string;
  targetUnit: string;
  targetDurationMin: string;
  targetIntensity: string;
  details: string;
  actualNotes: string;
}

function diffDaysIso(a: string, b: string): number {
  const ta = new Date(`${a}T00:00:00Z`).getTime();
  const tb = new Date(`${b}T00:00:00Z`).getTime();
  return Math.round((ta - tb) / (24 * 60 * 60 * 1000));
}

function getInitialWeekNumber(data: PlanDetailData): number {
  const match = data.weeks.find(
    (w) => data.todayIso >= w.weekStartDate && data.todayIso <= w.weekEndDate
  );
  if (match) return match.weekNumber;
  if (data.todayIso > data.plan.endDate && data.weeks.length > 0) {
    return data.weeks[data.weeks.length - 1].weekNumber;
  }
  return data.weeks[0]?.weekNumber ?? 1;
}

export function PlanWorkspace({ data }: { data: PlanDetailData }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("week");
  const [selectedWeekNum, setSelectedWeekNum] = useState<number>(() =>
    getInitialWeekNumber(data)
  );
  const [chartMetric, setChartMetric] = useState<ChartMetric>("hours");
  const [error, setError] = useState<string | null>(null);

  // Header drawers/modals
  const [showRationale, setShowRationale] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaTitle, setMetaTitle] = useState(data.plan.title);
  const [metaGoal, setMetaGoal] = useState(data.plan.goalSummary ?? "");
  const [metaRationale, setMetaRationale] = useState(data.plan.coachRationale ?? "");
  const [confirmDeletePlan, setConfirmDeletePlan] = useState(false);

  // Week metadata inline editor
  const [editingWeekId, setEditingWeekId] = useState<string | null>(null);
  const [weekPhaseDraft, setWeekPhaseDraft] = useState("");
  const [weekFocusDraft, setWeekFocusDraft] = useState("");

  // Item editor modal
  const [editor, setEditor] = useState<ItemEditorState | null>(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(
    null
  );

  // Workout link popover
  const [linkingItemId, setLinkingItemId] = useState<string | null>(null);
  const [showAllWindowWorkouts, setShowAllWindowWorkouts] = useState(false);

  // Plan Calendar month cursor (YYYY-MM)
  const planMonths = useMemo(() => {
    const months: string[] = [];
    let y = Number(data.plan.startDate.slice(0, 4));
    let m = Number(data.plan.startDate.slice(5, 7));
    const endYm = data.plan.endDate.slice(0, 7);
    for (let guard = 0; guard < 12; guard++) {
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      months.push(ym);
      if (ym >= endYm) break;
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return months;
  }, [data.plan.startDate, data.plan.endDate]);

  const [calendarMonthIdx, setCalendarMonthIdx] = useState<number>(() => {
    const todayYm = data.todayIso.slice(0, 7);
    const idx = planMonths.indexOf(todayYm);
    return idx >= 0 ? idx : 0;
  });

  const selectedWeek: PlanWeekDetail | undefined =
    data.weeks.find((w) => w.weekNumber === selectedWeekNum) ?? data.weeks[0];

  // Overall plan completion stats
  const overallStats = useMemo(() => {
    let total = 0;
    let done = 0;
    let partial = 0;
    let plannedRunMi = 0;
    let completedRunMi = 0;
    let plannedHours = 0;
    let completedHours = 0;
    for (const w of data.weeks) {
      total += w.rollup.plannedSessions;
      done += w.rollup.completedSessions;
      partial += w.rollup.partialSessions;
      plannedRunMi += w.rollup.plannedRunMiles;
      completedRunMi += w.rollup.completedRunMiles;
      plannedHours += w.rollup.plannedTotalDurationSec / 3600;
      completedHours += w.rollup.completedTotalDurationSec / 3600;
    }
    const pct = total > 0 ? Math.round(((done + partial * 0.5) / total) * 100) : 0;
    return {
      total,
      done,
      partial,
      pct,
      plannedRunMi,
      completedRunMi,
      plannedHours,
      completedHours,
    };
  }, [data.weeks]);

  // Roadmap chart data
  const roadmapChartData = useMemo(
    () =>
      data.weeks.map((w) => ({
        week: `W${w.weekNumber}`,
        weekNumber: w.weekNumber,
        phase: w.phase ?? "",
        plannedHours: Number((w.rollup.plannedTotalDurationSec / 3600).toFixed(2)),
        completedHours: Number((w.rollup.completedTotalDurationSec / 3600).toFixed(2)),
        plannedRunMiles: Number(w.rollup.plannedRunMiles.toFixed(1)),
        completedRunMiles: Number(w.rollup.completedRunMiles.toFixed(1)),
        plannedSessions: w.rollup.plannedSessions,
        completedSessions: w.rollup.completedSessions,
      })),
    [data.weeks]
  );

  // All items indexed by date for Plan Calendar tab
  const itemsByDate = useMemo(() => {
    const map = new Map<string, Array<{ item: PlanItemDetail; weekNumber: number }>>();
    for (const w of data.weeks) {
      for (const item of w.items) {
        const arr = map.get(item.scheduledDate) ?? [];
        arr.push({ item, weekNumber: w.weekNumber });
        map.set(item.scheduledDate, arr);
      }
    }
    return map;
  }, [data.weeks]);

  function openNewItemEditor(scheduledDate: string) {
    setEditor({
      scheduledDate,
      activityType: "Run",
      subtype: "Easy",
      title: "",
      targetMode: "distance",
      targetDistance: "4",
      targetUnit: "mi",
      targetDurationMin: "",
      targetIntensity: "",
      details: "",
      actualNotes: "",
    });
  }

  function openEditItemEditor(item: PlanItemDetail) {
    setEditor({
      itemId: item.id,
      scheduledDate: item.scheduledDate,
      activityType: item.activityType,
      subtype: item.subtype ?? "",
      title: item.title,
      targetMode: item.targetMode,
      targetDistance:
        item.displayDistance != null
          ? String(Number(item.displayDistance))
          : item.targetDistanceM != null
            ? metersToMiles(item.targetDistanceM).toFixed(2)
            : "",
      targetUnit: item.displayUnit ?? "mi",
      targetDurationMin:
        item.targetDurationSec != null
          ? String(Math.round(item.targetDurationSec / 60))
          : "",
      targetIntensity: item.targetIntensity ?? "",
      details: item.details ?? "",
      actualNotes: item.actualNotes ?? "",
    });
  }

  function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    if (!editor) return;
    setError(null);
    startTransition(async () => {
      const res = await upsertPlanItemAction({
        planId: data.plan.id,
        itemId: editor.itemId,
        scheduledDate: editor.scheduledDate,
        activityType: editor.activityType,
        subtype: editor.subtype || null,
        title: editor.title,
        targetMode: editor.targetMode,
        targetDistance: editor.targetDistance,
        targetUnit: editor.targetUnit,
        targetDurationMin: editor.targetDurationMin,
        targetIntensity: editor.targetIntensity,
        details: editor.details,
        actualNotes: editor.actualNotes,
      });
      if (!res.ok) {
        setError(res.error);
      } else {
        // If moved to a different week, jump to that week
        const destWeek = data.weeks.find(
          (w) =>
            editor.scheduledDate >= w.weekStartDate &&
            editor.scheduledDate <= w.weekEndDate
        );
        if (destWeek && destWeek.weekNumber !== selectedWeekNum) {
          setSelectedWeekNum(destWeek.weekNumber);
        }
        setEditor(null);
        router.refresh();
      }
    });
  }

  function handleStatusToggle(itemId: string, status: PlanItemStatus) {
    setError(null);
    startTransition(async () => {
      const res = await updatePlanItemStatusAction({
        planId: data.plan.id,
        itemId,
        status,
      });
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  function handleLinkWorkout(itemId: string, workoutId: string | null) {
    setError(null);
    startTransition(async () => {
      const res = await linkPlanItemWorkoutAction({
        planId: data.plan.id,
        itemId,
        workoutId,
      });
      if (!res.ok) setError(res.error);
      else {
        setLinkingItemId(null);
        setShowAllWindowWorkouts(false);
        router.refresh();
      }
    });
  }

  function handleDeleteItem(itemId: string) {
    setError(null);
    startTransition(async () => {
      const res = await deletePlanItemAction(data.plan.id, itemId);
      if (!res.ok) setError(res.error);
      else {
        setConfirmDeleteItemId(null);
        router.refresh();
      }
    });
  }

  function handleSaveWeekMeta(weekId: string) {
    setError(null);
    startTransition(async () => {
      const res = await updatePlanWeekAction({
        planId: data.plan.id,
        weekId,
        phase: weekPhaseDraft,
        focusNote: weekFocusDraft,
      });
      if (!res.ok) setError(res.error);
      else {
        setEditingWeekId(null);
        router.refresh();
      }
    });
  }

  function handlePlanStatusChange(nextStatus: PlanStatus) {
    setError(null);
    startTransition(async () => {
      const res = await updatePlanMetaAction({
        planId: data.plan.id,
        status: nextStatus,
      });
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  function handleSavePlanMeta(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await updatePlanMetaAction({
        planId: data.plan.id,
        title: metaTitle,
        goalSummary: metaGoal,
        coachRationale: metaRationale,
      });
      if (!res.ok) setError(res.error);
      else {
        setEditingMeta(false);
        router.refresh();
      }
    });
  }

  function handleDeletePlan() {
    setError(null);
    startTransition(async () => {
      const res = await deletePlanAction(data.plan.id);
      if (!res.ok) setError(res.error);
      else router.push("/plans");
    });
  }

  function handleExportPlanJson() {
    const slug = data.plan.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    const blob = new Blob([JSON.stringify(data.canonicalJson, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug || "training-plan"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function getSuggestedWorkouts(item: PlanItemDetail): LinkedWorkoutBrief[] {
    const candidates = showAllWindowWorkouts
      ? data.linkableWorkouts
      : data.linkableWorkouts.filter(
          (w) => Math.abs(diffDaysIso(w.workoutDate, item.scheduledDate)) <= 2
        );
    return [...candidates].sort((a, b) => {
      const aMatch = a.activityType === item.activityType ? 0 : 1;
      const bMatch = b.activityType === item.activityType ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      const aDist = Math.abs(diffDaysIso(a.workoutDate, item.scheduledDate));
      const bDist = Math.abs(diffDaysIso(b.workoutDate, item.scheduledDate));
      return aDist - bDist;
    });
  }

  // Build days for Plan Calendar tab
  const currentCalYm = planMonths[calendarMonthIdx] ?? planMonths[0];
  const calendarCells = useMemo(() => {
    if (!currentCalYm) return [];
    const y = Number(currentCalYm.slice(0, 4));
    const m = Number(currentCalYm.slice(5, 7));
    const firstIso = `${y}-${String(m).padStart(2, "0")}-01`;
    const firstDow = getIsoDayOfWeek(firstIso); // 1=Mon..7=Sun
    const gridStart = addDaysIso(firstIso, -(firstDow - 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const totalNeeded = firstDow - 1 + daysInMonth;
    const cellCount = Math.ceil(totalNeeded / 7) * 7;
    return Array.from({ length: cellCount }, (_, idx) => {
      const iso = addDaysIso(gridStart, idx);
      return {
        iso,
        inMonth: iso.startsWith(currentCalYm),
        inPlan: iso >= data.plan.startDate && iso <= data.plan.endDate,
        entries: itemsByDate.get(iso) ?? [],
      };
    });
  }, [currentCalYm, data.plan.startDate, data.plan.endDate, itemsByDate]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Link
              href="/plans"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Training Plans
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {data.plan.title}
              </h1>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                  PLAN_STATUS_STYLES[data.plan.status]
                }`}
              >
                {data.plan.status}
              </span>
            </div>
            {data.plan.goalSummary && (
              <p className="mt-1.5 text-sm text-slate-600 max-w-3xl">
                {data.plan.goalSummary}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums">
              <span>{formatPlanDateRange(data.plan.startDate, data.plan.endDate)}</span>
              <span>{data.weeks.length} weeks</span>
              <span>
                {overallStats.done}/{overallStats.total} sessions ({overallStats.pct}%)
              </span>
              {overallStats.plannedRunMi > 0 && (
                <span>
                  Run: {overallStats.completedRunMi.toFixed(1)} /{" "}
                  {overallStats.plannedRunMi.toFixed(1)} mi
                </span>
              )}
              {overallStats.plannedHours > 0 && (
                <span>
                  Timed: {overallStats.completedHours.toFixed(1)} /{" "}
                  {overallStats.plannedHours.toFixed(1)} hrs
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Plan status"
              value={data.plan.status}
              disabled={isPending}
              onChange={(e) => handlePlanStatusChange(e.target.value as PlanStatus)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none"
            >
              {PLAN_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </option>
              ))}
            </select>

            {data.plan.coachRationale && (
              <button
                type="button"
                onClick={() => setShowRationale((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                <span>Coach Notes</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportPlanJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </button>

            <button
              type="button"
              onClick={() => setEditingMeta((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>

            {confirmDeletePlan ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleDeletePlan}
                  className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition cursor-pointer"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeletePlan(false)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                title="Delete plan"
                onClick={() => setConfirmDeletePlan(true)}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-400 hover:text-rose-600 hover:border-rose-200 transition cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Overall Plan Progress Bar */}
        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${overallStats.pct}%` }}
          />
        </div>

        {/* Collapsible Coach Rationale */}
        {showRationale && data.plan.coachRationale && (
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-1.5">
              Coach Rationale
            </div>
            {data.plan.coachRationale}
          </div>
        )}

        {/* Inline Edit Plan Meta */}
        {editingMeta && (
          <form
            onSubmit={handleSavePlanMeta}
            className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Plan Title
                </label>
                <input
                  type="text"
                  required
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Goal Summary
                </label>
                <input
                  type="text"
                  value={metaGoal}
                  onChange={(e) => setMetaGoal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Coach Rationale / Plan Notes
              </label>
              <textarea
                rows={3}
                value={metaRationale}
                onChange={(e) => setMetaRationale(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition cursor-pointer"
              >
                Save Plan Details
              </button>
              <button
                type="button"
                onClick={() => setEditingMeta(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("week")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === "week"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>Weekly Execution</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("roadmap")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === "roadmap"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <MapIcon className="h-4 w-4" />
          <span>Roadmap ({data.weeks.length} Weeks)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("calendar")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === "calendar"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Calendar className="h-4 w-4" />
          <span>Plan Calendar</span>
        </button>
      </div>

      {/* TAB 1: WEEKLY EXECUTION */}
      {activeTab === "week" && selectedWeek && (
        <div className="space-y-6">
          {/* Week Switcher Bar */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedWeek.weekNumber <= 1}
                  onClick={() => setSelectedWeekNum((n) => Math.max(1, n - 1))}
                  className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  aria-label="Previous week"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <select
                  aria-label="Select week"
                  value={selectedWeek.weekNumber}
                  onChange={(e) => setSelectedWeekNum(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                >
                  {data.weeks.map((w) => (
                    <option key={w.id} value={w.weekNumber}>
                      Week {w.weekNumber}: {formatPlanDateRange(w.weekStartDate, w.weekEndDate)}
                      {w.phase ? ` · ${w.phase}` : ""}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={selectedWeek.weekNumber >= data.weeks.length}
                  onClick={() =>
                    setSelectedWeekNum((n) => Math.min(data.weeks.length, n + 1))
                  }
                  className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  aria-label="Next week"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedWeekNum(getInitialWeekNumber(data))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Current Week
                </button>
              </div>

              <div className="flex items-center gap-2">
                {selectedWeek.phase && (
                  <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
                    {selectedWeek.phase}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (editingWeekId === selectedWeek.id) {
                      setEditingWeekId(null);
                    } else {
                      setEditingWeekId(selectedWeek.id);
                      setWeekPhaseDraft(selectedWeek.phase ?? "");
                      setWeekFocusDraft(selectedWeek.focusNote ?? "");
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Week Notes</span>
                </button>
              </div>
            </div>

            {selectedWeek.focusNote && editingWeekId !== selectedWeek.id && (
              <p className="text-sm text-slate-600 bg-slate-50 rounded-xl px-3.5 py-2.5 border border-slate-200/70">
                <span className="font-semibold text-slate-800">Week Focus: </span>
                {selectedWeek.focusNote}
              </p>
            )}

            {editingWeekId === selectedWeek.id && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phase Label
                    </label>
                    <input
                      type="text"
                      value={weekPhaseDraft}
                      onChange={(e) => setWeekPhaseDraft(e.target.value)}
                      placeholder="e.g., Base, Build, Cutback"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Weekly Focus Note
                    </label>
                    <input
                      type="text"
                      value={weekFocusDraft}
                      onChange={(e) => setWeekFocusDraft(e.target.value)}
                      placeholder="Key theme or coaching cue for this week"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleSaveWeekMeta(selectedWeek.id)}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    Save Week Info
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingWeekId(null)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Weekly Goals Rollup Summary */}
            <div className="pt-1 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Weekly Goals (Summarized from Daily Activities)
                </span>
                <span className="text-xs font-semibold text-slate-700 tabular-nums">
                  {selectedWeek.rollup.completedSessions}/{selectedWeek.rollup.plannedSessions} sessions ·{" "}
                  {selectedWeek.rollup.completionPct}% complete
                </span>
              </div>

              {selectedWeek.rollup.byActivity.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500">
                  No activities scheduled in Week {selectedWeek.weekNumber} yet. Use the &ldquo;+ Add&rdquo; button on any day below.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {selectedWeek.rollup.byActivity.map((g) => {
                    const color = PLAN_ACTIVITY_COLORS[g.activityType] ?? "#64748b";
                    const pct =
                      g.hasDistanceTarget && g.plannedDistanceM > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (g.completedDistanceM / g.plannedDistanceM) * 100
                            )
                          )
                        : g.hasDurationTarget && g.plannedDurationSec > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (g.completedDurationSec / g.plannedDurationSec) * 100
                              )
                            )
                          : g.plannedSessions > 0
                            ? Math.min(
                                100,
                                Math.round(
                                  ((g.completedSessions + g.partialSessions * 0.5) /
                                    g.plannedSessions) *
                                    100
                                )
                              )
                            : 0;

                    return (
                      <div
                        key={g.activityType}
                        className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              PLAN_ACTIVITY_BADGE_STYLES[g.activityType] ??
                              PLAN_ACTIVITY_BADGE_STYLES.Other
                            }`}
                          >
                            {g.activityType}
                          </span>
                          <span className="text-xs font-semibold text-slate-600 tabular-nums">
                            {g.completedSessions}/{g.plannedSessions}x
                          </span>
                        </div>

                        <div className="text-xs font-bold text-slate-900 tabular-nums space-y-0.5">
                          {g.hasDistanceTarget && (
                            <div>
                              {metersToMiles(g.completedDistanceM).toFixed(1)} /{" "}
                              {metersToMiles(g.plannedDistanceM).toFixed(1)} mi
                            </div>
                          )}
                          {g.hasDurationTarget && (
                            <div>
                              {Math.round(g.completedDurationSec / 60)} /{" "}
                              {Math.round(g.plannedDurationSec / 60)} min
                            </div>
                          )}
                          {!g.hasDistanceTarget && !g.hasDurationTarget && (
                            <div>
                              {g.completedSessions} of {g.plannedSessions} completed
                            </div>
                          )}
                        </div>

                        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 7-Day Daily Schedule (Mon–Sun) */}
          <div className="space-y-3">
            {Array.from({ length: 7 }, (_, dayIdx) => {
              const dateIso = addDaysIso(selectedWeek.weekStartDate, dayIdx);
              const dayLabel = formatPlanDayLabel(dateIso);
              const isToday = dateIso === data.todayIso;
              const dayItems = selectedWeek.items.filter(
                (it) => it.scheduledDate === dateIso
              );

              return (
                <div
                  key={dateIso}
                  className={`rounded-2xl border bg-white shadow-sm overflow-hidden ${
                    isToday
                      ? "border-emerald-400 ring-1 ring-emerald-500/30"
                      : "border-slate-200/80"
                  }`}
                >
                  <div
                    className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${
                      isToday
                        ? "bg-emerald-50/70 border-emerald-200/80"
                        : "bg-slate-50/70 border-slate-100"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-900 w-9">
                        {dayLabel.dowShort}
                      </span>
                      <span className="text-xs font-medium text-slate-600 tabular-nums">
                        {dayLabel.monthDay}
                      </span>
                      {isToday && (
                        <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-950">
                          Today
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openNewItemEditor(dateIso)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:border-emerald-300 transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>

                  {dayItems.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-slate-400 italic">
                      Rest / unscheduled
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {dayItems.map((item) => {
                        const isLinking = linkingItemId === item.id;
                        const suggested = isLinking
                          ? getSuggestedWorkouts(item)
                          : [];

                        return (
                          <div key={item.id} className="p-4 space-y-3">
                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                      PLAN_ACTIVITY_BADGE_STYLES[item.activityType] ??
                                      PLAN_ACTIVITY_BADGE_STYLES.Other
                                    }`}
                                  >
                                    {item.activityType}
                                    {item.subtype ? ` · ${item.subtype}` : ""}
                                  </span>
                                  <h4
                                    className={`text-sm font-bold ${
                                      item.status === "skipped"
                                        ? "line-through text-slate-400"
                                        : "text-slate-900"
                                    }`}
                                  >
                                    {item.title}
                                  </h4>
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                      ITEM_STATUS_STYLES[item.status]
                                    }`}
                                  >
                                    {item.status}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                                  <span className="font-semibold text-slate-800 tabular-nums">
                                    Target: {formatPlanItemTarget(item)}
                                  </span>
                                  {item.targetIntensity && (
                                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                      {item.targetIntensity}
                                    </span>
                                  )}
                                </div>

                                {item.details && (
                                  <p className="text-xs text-slate-600 leading-relaxed">
                                    {item.details}
                                  </p>
                                )}

                                {item.actualNotes && (
                                  <p className="text-xs text-slate-700 bg-amber-50/70 border border-amber-200/70 rounded-lg px-2.5 py-1.5">
                                    <span className="font-semibold">Notes: </span>
                                    {item.actualNotes}
                                  </p>
                                )}
                              </div>

                              {/* Action Controls */}
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleStatusToggle(
                                      item.id,
                                      item.status === "completed"
                                        ? "planned"
                                        : "completed"
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                    item.status === "completed"
                                      ? "bg-emerald-500 border-emerald-500 text-slate-950"
                                      : "bg-white border-slate-200 text-slate-700 hover:border-emerald-400 hover:text-emerald-700"
                                  }`}
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Done</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleStatusToggle(
                                      item.id,
                                      item.status === "partial"
                                        ? "planned"
                                        : "partial"
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                    item.status === "partial"
                                      ? "bg-amber-400 border-amber-400 text-slate-950"
                                      : "bg-white border-slate-200 text-slate-600 hover:border-amber-400 hover:text-amber-700"
                                  }`}
                                >
                                  <CircleDashed className="h-3.5 w-3.5" />
                                  <span>Partial</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleStatusToggle(
                                      item.id,
                                      item.status === "skipped"
                                        ? "planned"
                                        : "skipped"
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                    item.status === "skipped"
                                      ? "bg-rose-600 border-rose-600 text-white"
                                      : "bg-white border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700"
                                  }`}
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Skip</span>
                                </button>

                                {item.status !== "planned" && (
                                  <button
                                    type="button"
                                    title="Reset to planned"
                                    disabled={isPending}
                                    onClick={() =>
                                      handleStatusToggle(item.id, "planned")
                                    }
                                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </button>
                                )}

                                {!item.linkedWorkout && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLinkingItemId(isLinking ? null : item.id);
                                      setShowAllWindowWorkouts(false);
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                      isLinking
                                        ? "border-sky-500 bg-sky-50 text-sky-700"
                                        : "border-slate-200 bg-white text-slate-600 hover:border-sky-400 hover:text-sky-700"
                                    }`}
                                  >
                                    <Link2 className="h-3.5 w-3.5" />
                                    <span>Link Log</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => openEditItemEditor(item)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-900 transition cursor-pointer"
                                  title="Edit or move activity"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>

                                {confirmDeleteItemId === item.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => handleDeleteItem(item.id)}
                                      className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteItemId(null)}
                                      className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteItemId(item.id)}
                                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-rose-600 hover:border-rose-200 transition cursor-pointer"
                                    title="Delete activity"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Linked Logged Workout Display */}
                            {item.linkedWorkout && (
                              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-2 text-emerald-950">
                                  <Link2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                  <span className="font-semibold">Logged Actual:</span>
                                  <span className="font-mono text-[11px] text-emerald-800">
                                    {item.linkedWorkout.workoutDate}
                                  </span>
                                  <span>
                                    {item.linkedWorkout.activityType}
                                    {item.linkedWorkout.subtype
                                      ? ` (${item.linkedWorkout.subtype})`
                                      : ""}
                                  </span>
                                  {item.linkedWorkout.distanceM != null && (
                                    <span className="font-semibold tabular-nums">
                                      {formatDistance(
                                        item.linkedWorkout.distanceM,
                                        item.linkedWorkout.displayDistance,
                                        item.linkedWorkout.displayUnit
                                      )}
                                    </span>
                                  )}
                                  {item.linkedWorkout.durationSec != null && (
                                    <span className="tabular-nums">
                                      {formatDuration(item.linkedWorkout.durationSec)}
                                    </span>
                                  )}
                                  {item.linkedWorkout.distanceM &&
                                    item.linkedWorkout.durationSec && (
                                      <span className="text-emerald-800 tabular-nums">
                                        (
                                        {formatPace(
                                          item.linkedWorkout.activityType,
                                          item.linkedWorkout.distanceM,
                                          item.linkedWorkout.durationSec
                                        )}
                                        )
                                      </span>
                                    )}
                                  {item.linkedWorkout.avgHr != null && (
                                    <span className="text-emerald-800 tabular-nums">
                                      · {item.linkedWorkout.avgHr} bpm
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  <Link
                                    href={`/workouts/${item.linkedWorkout.id}`}
                                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2"
                                  >
                                    <span>View Workout</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </Link>
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleLinkWorkout(item.id, null)}
                                    className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:text-rose-600 cursor-pointer"
                                  >
                                    <Unlink className="h-3 w-3" />
                                    <span>Unlink</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Workout Linker Picker */}
                            {isLinking && (
                              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-bold text-sky-950">
                                    Link a Logged Workout (
                                    {showAllWindowWorkouts
                                      ? "all workouts in plan window"
                                      : `within ±2 days of ${item.scheduledDate}`}
                                    )
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShowAllWindowWorkouts((v) => !v)
                                      }
                                      className="font-semibold text-sky-700 hover:text-sky-900 underline cursor-pointer"
                                    >
                                      {showAllWindowWorkouts
                                        ? "Show ±2 days only"
                                        : `Show all in plan (${data.linkableWorkouts.length})`}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setLinkingItemId(null)}
                                      className="text-slate-500 hover:text-slate-800 cursor-pointer"
                                    >
                                      <X className="h-4 w-4" />
                                    </button>
                                  </div>
                                </div>

                                {suggested.length === 0 ? (
                                  <p className="text-xs text-slate-600">
                                    No logged workouts found in this date range. Log or sync from Strava first, or toggle &ldquo;Show all in plan&rdquo;.
                                  </p>
                                ) : (
                                  <div className="max-h-52 overflow-y-auto space-y-1.5">
                                    {suggested.map((wk) => (
                                      <button
                                        key={wk.id}
                                        type="button"
                                        disabled={isPending}
                                        onClick={() =>
                                          handleLinkWorkout(item.id, wk.id)
                                        }
                                        className="w-full text-left rounded-lg border border-sky-200/80 bg-white hover:bg-emerald-50 hover:border-emerald-300 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 transition cursor-pointer"
                                      >
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono text-[11px] text-slate-500">
                                            {wk.workoutDate}
                                          </span>
                                          <span
                                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                              PLAN_ACTIVITY_BADGE_STYLES[
                                                wk.activityType
                                              ] ?? PLAN_ACTIVITY_BADGE_STYLES.Other
                                            }`}
                                          >
                                            {wk.activityType}
                                          </span>
                                          {wk.subtype && (
                                            <span className="text-slate-600">
                                              {wk.subtype}
                                            </span>
                                          )}
                                          {wk.distanceM != null && (
                                            <span className="font-semibold text-slate-900 tabular-nums">
                                              {formatDistance(
                                                wk.distanceM,
                                                wk.displayDistance,
                                                wk.displayUnit
                                              )}
                                            </span>
                                          )}
                                          {wk.durationSec != null && (
                                            <span className="text-slate-700 tabular-nums">
                                              {formatDuration(wk.durationSec)}
                                            </span>
                                          )}
                                          {wk.avgHr != null && (
                                            <span className="text-slate-500 tabular-nums">
                                              {wk.avgHr} bpm
                                            </span>
                                          )}
                                        </div>
                                        <span className="font-semibold text-emerald-700">
                                          Select
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: MULTI-WEEK ROADMAP */}
      {activeTab === "roadmap" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Weekly Volume Progression
                </h2>
                <p className="text-xs text-slate-500">
                  Compare planned weekly targets against completed/actual progress across the full block.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
                {(
                  [
                    { id: "hours", label: "Timed Hours" },
                    { id: "runMiles", label: "Run Miles" },
                    { id: "sessions", label: "Sessions" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setChartMetric(m.id)}
                    className={`rounded-lg px-3 py-1 transition cursor-pointer ${
                      chartMetric === m.id
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={roadmapChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {chartMetric === "hours" && (
                    <>
                      <Bar
                        dataKey="plannedHours"
                        name="Planned Hours"
                        fill="#cbd5e1"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="completedHours"
                        name="Completed / Actual Hours"
                        fill="#0ea5e9"
                        radius={[4, 4, 0, 0]}
                      />
                    </>
                  )}
                  {chartMetric === "runMiles" && (
                    <>
                      <Bar
                        dataKey="plannedRunMiles"
                        name="Planned Run Miles"
                        fill="#cbd5e1"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="completedRunMiles"
                        name="Completed / Actual Run Miles"
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                      />
                    </>
                  )}
                  {chartMetric === "sessions" && (
                    <>
                      <Bar
                        dataKey="plannedSessions"
                        name="Planned Sessions"
                        fill="#cbd5e1"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="completedSessions"
                        name="Completed Sessions"
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                      />
                    </>
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Week-by-Week Goals Table */}
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Week</th>
                    <th className="px-4 py-3 font-semibold">Phase</th>
                    <th className="px-4 py-3 font-semibold">Weekly Goals Breakdown</th>
                    <th className="px-4 py-3 font-semibold">Focus</th>
                    <th className="px-4 py-3 font-semibold text-right">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.weeks.map((w) => {
                    const isCurrent =
                      data.todayIso >= w.weekStartDate &&
                      data.todayIso <= w.weekEndDate;
                    return (
                      <tr
                        key={w.id}
                        onClick={() => {
                          setSelectedWeekNum(w.weekNumber);
                          setActiveTab("week");
                        }}
                        className={`hover:bg-slate-50 transition cursor-pointer ${
                          isCurrent ? "bg-emerald-50/40" : ""
                        }`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-bold text-slate-900">
                            Week {w.weekNumber}
                            {isCurrent && (
                              <span className="ml-1.5 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                                Now
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {formatPlanDateRange(w.weekStartDate, w.weekEndDate)}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {w.phase ? (
                            <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              {w.phase}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {w.rollup.byActivity.length === 0 ? (
                            <span className="text-slate-400">Empty</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {w.rollup.byActivity.map((g) => {
                                const summary = g.hasDistanceTarget
                                  ? `${metersToMiles(g.plannedDistanceM).toFixed(1)} mi`
                                  : g.hasDurationTarget
                                    ? `${Math.round(g.plannedDurationSec / 60)}m`
                                    : `${g.plannedSessions}x`;
                                return (
                                  <span
                                    key={g.activityType}
                                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                                      PLAN_ACTIVITY_BADGE_STYLES[g.activityType] ??
                                      PLAN_ACTIVITY_BADGE_STYLES.Other
                                    }`}
                                  >
                                    <span>{g.activityType}</span>
                                    <span className="tabular-nums font-bold">
                                      {summary}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-xs">
                          <span className="line-clamp-2">{w.focusNote ?? "—"}</span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                          <div className="font-bold text-slate-900">
                            {w.rollup.completedSessions}/{w.rollup.plannedSessions}
                          </div>
                          <div className="text-[11px] text-emerald-700 font-semibold">
                            {w.rollup.completionPct}%
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PLAN CALENDAR */}
      {activeTab === "calendar" && currentCalYm && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">
              {new Intl.DateTimeFormat("en-US", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              }).format(new Date(`${currentCalYm}-01T00:00:00Z`))}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={calendarMonthIdx <= 0}
                onClick={() => setCalendarMonthIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {calendarMonthIdx + 1} / {planMonths.length}
              </span>
              <button
                type="button"
                disabled={calendarMonthIdx >= planMonths.length - 1}
                onClick={() =>
                  setCalendarMonthIdx((i) =>
                    Math.min(planMonths.length - 1, i + 1)
                  )
                }
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell) => {
              const isToday = cell.iso === data.todayIso;
              return (
                <div
                  key={cell.iso}
                  onClick={() => {
                    const wk = data.weeks.find(
                      (w) =>
                        cell.iso >= w.weekStartDate && cell.iso <= w.weekEndDate
                    );
                    if (wk) {
                      setSelectedWeekNum(wk.weekNumber);
                      setActiveTab("week");
                    }
                  }}
                  className={`min-h-24 rounded-xl border p-1.5 text-left transition ${
                    cell.inPlan ? "cursor-pointer hover:border-emerald-400" : ""
                  } ${
                    isToday
                      ? "border-emerald-500 bg-emerald-50/40"
                      : cell.inMonth
                        ? "border-slate-200 bg-white"
                        : "border-slate-100 bg-slate-50/50 opacity-55"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums mb-1">
                    <span
                      className={
                        isToday ? "text-emerald-700 font-bold" : "text-slate-600"
                      }
                    >
                      {Number(cell.iso.slice(8, 10))}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {cell.entries.map(({ item }) => (
                      <div
                        key={item.id}
                        className={`rounded border px-1.5 py-0.5 text-[10px] leading-tight truncate ${
                          item.status === "skipped"
                            ? "opacity-50 line-through bg-slate-100 border-slate-200 text-slate-500"
                            : PLAN_ACTIVITY_BADGE_STYLES[item.activityType] ??
                              PLAN_ACTIVITY_BADGE_STYLES.Other
                        }`}
                        title={`${item.title} (${formatPlanItemTarget(item)})`}
                      >
                        {item.status === "completed" ? "✓ " : item.status === "partial" ? "◐ " : ""}
                        {item.activityType}
                        {item.targetDistanceM
                          ? ` ${metersToMiles(item.targetDistanceM).toFixed(1)}m`
                          : item.targetDurationSec
                            ? ` ${Math.round(item.targetDurationSec / 60)}m`
                            : ""}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ADD / EDIT / MOVE ITEM MODAL */}
      {editor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editor.itemId ? "Edit / Move Planned Activity" : "Add Planned Activity"}
              </h3>
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveItem}
              className="p-5 space-y-4 overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Scheduled Date
                  </label>
                  <input
                    type="date"
                    required
                    min={data.plan.startDate}
                    max={data.plan.endDate}
                    value={editor.scheduledDate}
                    onChange={(e) =>
                      setEditor((p) =>
                        p ? { ...p, scheduledDate: e.target.value } : p
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Activity Type
                  </label>
                  <select
                    value={editor.activityType}
                    onChange={(e) => {
                      const nextType = e.target.value as PlanActivityType;
                      setEditor((p) =>
                        p ? { ...p, activityType: nextType } : p
                      );
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {PLAN_ACTIVITY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Activity Title
                  </label>
                  <input
                    type="text"
                    required
                    value={editor.title}
                    onChange={(e) =>
                      setEditor((p) => (p ? { ...p, title: e.target.value } : p))
                    }
                    placeholder="e.g., Stationary Bike — Zone 2"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subtype
                  </label>
                  <input
                    type="text"
                    list="plan-subtype-options"
                    value={editor.subtype}
                    onChange={(e) =>
                      setEditor((p) => (p ? { ...p, subtype: e.target.value } : p))
                    }
                    placeholder="Easy, Intervals..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                  <datalist id="plan-subtype-options">
                    {(ACTIVITY_SUBTYPES[editor.activityType] ?? []).map((st) => (
                      <option key={st} value={st} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Scope
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "distance", label: "Distance" },
                      { id: "duration", label: "Duration" },
                      { id: "distance_and_duration", label: "Both" },
                      { id: "open", label: "Open / Check" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        setEditor((p) =>
                          p ? { ...p, targetMode: mode.id } : p
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        editor.targetMode === mode.id
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(editor.targetMode === "distance" ||
                  editor.targetMode === "distance_and_duration") && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Target Distance
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        required
                        value={editor.targetDistance}
                        onChange={(e) =>
                          setEditor((p) =>
                            p ? { ...p, targetDistance: e.target.value } : p
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Unit
                      </label>
                      <select
                        value={editor.targetUnit}
                        onChange={(e) =>
                          setEditor((p) =>
                            p ? { ...p, targetUnit: e.target.value } : p
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="mi">mi</option>
                        <option value="km">km</option>
                        <option value="yd">yd</option>
                        <option value="m">m</option>
                      </select>
                    </div>
                  </>
                )}

                {(editor.targetMode === "duration" ||
                  editor.targetMode === "distance_and_duration") && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Duration (minutes)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="1"
                      required
                      value={editor.targetDurationMin}
                      onChange={(e) =>
                        setEditor((p) =>
                          p ? { ...p, targetDurationMin: e.target.value } : p
                        )
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Intensity / Effort Target (optional)
                </label>
                <input
                  type="text"
                  value={editor.targetIntensity}
                  onChange={(e) =>
                    setEditor((p) =>
                      p ? { ...p, targetIntensity: e.target.value } : p
                    )
                  }
                  placeholder="e.g., Zone 2 / HR 130–142 / RPE 7"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Workout Details / Prescription
                </label>
                <textarea
                  rows={2}
                  value={editor.details}
                  onChange={(e) =>
                    setEditor((p) => (p ? { ...p, details: e.target.value } : p))
                  }
                  placeholder="Warmup, main set, cooldown, coaching cues..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Execution Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={editor.actualNotes}
                  onChange={(e) =>
                    setEditor((p) =>
                      p ? { ...p, actualNotes: e.target.value } : p
                    )
                  }
                  placeholder="How did it feel? Any modifications?"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditor(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition cursor-pointer"
                >
                  {isPending
                    ? "Saving..."
                    : editor.itemId
                      ? "Save Changes"
                      : "Add Activity"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
