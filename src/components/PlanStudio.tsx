"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileJson,
  FilePlus2,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  createBlankPlanAction,
  importTrainingPlanAction,
} from "@/app/plans/actions";
import { addDaysIso } from "@/lib/dates";
import {
  PLAN_ACTIVITY_BADGE_STYLES,
  buildGeminiCoachingPrompt,
  formatPlanDateRange,
  getIsoDayOfWeek,
  getNextMondayIso,
  parsePlanJson,
  type AthleteDossier,
  type PlanIntakeForm,
} from "@/lib/plan-schema";
import { formatDuration, metersToMiles, toMeters } from "@/lib/units";

const EQUIPMENT_CHOICES = [
  "Outdoor Running",
  "Treadmill",
  "Stationary Bike",
  "Outdoor Cycling",
  "HIIT / Circuits",
  "Stair Climber",
  "Weights / Strength",
  "Extended Walks",
  "Elliptical",
  "Swimming",
  "Mobility / Stretching",
];

const WEEK_PRESETS = [
  { weeks: 4, label: "4w (1 mo)" },
  { weeks: 8, label: "8w (2 mo)" },
  { weeks: 12, label: "12w (3 mo)" },
  { weeks: 16, label: "16w (4 mo)" },
  { weeks: 20, label: "20w (5 mo)" },
  { weeks: 26, label: "26w (6 mo)" },
];

type StudioTab = "prompt" | "import" | "blank";

function buildSamplePlanJson(startMonday: string): string {
  const weeks = [1, 2, 3, 4].map((wk) => {
    const ws = addDaysIso(startMonday, (wk - 1) * 7);
    const isCutback = wk === 4;
    const baseRun = isCutback ? 3 : 3.5 + (wk - 1) * 0.5;
    const longRun = isCutback ? 5 : 6 + (wk - 1);
    return {
      weekNumber: wk,
      phase: isCutback ? "Cutback" : "Base",
      focusNote: isCutback
        ? "Absorption week: lower volume ~25% while maintaining rhythm."
        : `Week ${wk} aerobic build with mixed low-impact cross-training.`,
      items: [
        {
          scheduledDate: ws,
          activityType: "Run",
          subtype: "Easy",
          title: "Easy Aerobic Run",
          targetMode: "distance",
          targetDistance: Number(baseRun.toFixed(1)),
          targetUnit: "mi",
          targetIntensity: "Zone 2 / Conversational",
          details: "Relaxed cadence, easy breathing throughout.",
        },
        {
          scheduledDate: addDaysIso(ws, 1),
          activityType: "Bike",
          subtype: "Easy",
          title: "Stationary Bike — Zone 2",
          targetMode: "duration",
          targetDurationMin: isCutback ? 35 : 45,
          targetIntensity: "HR 125–140 bpm",
          details: "Steady 85–90 RPM spin, moderate resistance.",
        },
        {
          scheduledDate: addDaysIso(ws, 2),
          activityType: "HIIT",
          subtype: "Intervals",
          title: "HIIT Conditioning Session",
          targetMode: "duration",
          targetDurationMin: 25,
          targetIntensity: "RPE 8/10",
          details: "5m warmup, 15m 40s work / 20s rest circuit, 5m cooldown.",
        },
        {
          scheduledDate: addDaysIso(ws, 3),
          activityType: "Run",
          subtype: "Tempo",
          title: "Controlled Tempo Run",
          targetMode: "distance",
          targetDistance: Number((baseRun + 0.5).toFixed(1)),
          targetUnit: "mi",
          targetIntensity: "Threshold / Comfortably Hard",
          details: "1 mi warmup, steady tempo middle, 1 mi cooldown.",
        },
        {
          scheduledDate: addDaysIso(ws, 4),
          activityType: "Stair-Stepper",
          subtype: "Tempo",
          title: "Stair Climber Aerobic Climb",
          targetMode: "duration",
          targetDurationMin: isCutback ? 20 : 30,
          targetIntensity: "Moderate / Zone 3",
          details: "Steady climb without leaning on rails.",
        },
        {
          scheduledDate: addDaysIso(ws, 5),
          activityType: "Run",
          subtype: "Long",
          title: "Weekend Long Run",
          targetMode: "distance",
          targetDistance: longRun,
          targetUnit: "mi",
          targetIntensity: "Easy / Zone 2",
          details: "Unrushed aerobic endurance builder.",
        },
      ],
    };
  });

  return JSON.stringify(
    {
      schemaVersion: 1,
      title: "4-Week Sample Aerobic & Conditioning Block",
      goalSummary:
        "Progressive multi-sport block combining running, stationary bike, HIIT, and stair climber.",
      startDate: startMonday,
      coachRationale:
        "3-weeks-on, 1-week-cutback cadence pairing 3 runs/week with low-impact aerobic volume on the stationary bike and stair climber plus one weekly HIIT session.",
      weeks,
    },
    null,
    2
  );
}

export function PlanStudio({
  dossier,
  initialTab = "prompt",
}: {
  dossier: AthleteDossier;
  initialTab?: StudioTab;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<StudioTab>(initialTab);
  const [isPending, startTransition] = useTransition();

  const defaultMonday = useMemo(
    () => getNextMondayIso(dossier.todayIso),
    [dossier.todayIso]
  );

  // Tab 1: Gemini Prompt Builder state
  const [intake, setIntake] = useState<PlanIntakeForm>({
    primaryGoal:
      "Build consistent aerobic fitness, improve running stamina, and support gradual fat loss without burnout.",
    planWeeks: 12,
    startDate: defaultMonday,
    targetWeightLbs: "",
    targetEvent: "",
    daysPerWeek: 5,
    preferredLongDay: "Saturday",
    preferredRestDays: "Sunday",
    availableEquipment: [
      "Outdoor Running",
      "Stationary Bike",
      "HIIT / Circuits",
      "Stair Climber",
      "Extended Walks",
    ],
    injuriesOrConstraints: "",
    age: "",
    extraNotes: "",
    includeRecentLoad: true,
    includeHistoricalPrs: true,
    includeBodyWeight: true,
    includeHealthMetrics: true,
  });

  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showPromptText, setShowPromptText] = useState(false);

  const generatedPrompt = useMemo(
    () => buildGeminiCoachingPrompt(dossier, intake),
    [dossier, intake]
  );

  // Tab 2: JSON Import state
  const [rawJson, setRawJson] = useState("");
  const [copiedFix, setCopiedFix] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [previewWeekNum, setPreviewWeekNum] = useState<number>(1);

  const parsedImport = useMemo(() => {
    if (!rawJson.trim()) return null;
    return parsePlanJson(rawJson);
  }, [rawJson]);

  const importChartData = useMemo(() => {
    if (!parsedImport || !parsedImport.ok) return [];
    return parsedImport.plan.weeks.map((w) => {
      let runM = 0;
      let durMin = 0;
      let sessions = 0;
      for (const it of w.items) {
        if (it.activityType === "Rest") continue;
        sessions += 1;
        if (it.activityType === "Run" && it.targetDistance != null) {
          runM += toMeters(it.targetDistance, it.targetUnit ?? "mi");
        }
        if (it.targetDurationMin != null) {
          durMin += it.targetDurationMin;
        }
      }
      return {
        week: `W${w.weekNumber}`,
        weekNumber: w.weekNumber,
        phase: w.phase ?? "",
        runMiles: Number(metersToMiles(runM).toFixed(1)),
        hours: Number((durMin / 60).toFixed(2)),
        sessions,
      };
    });
  }, [parsedImport]);

  // Tab 3: Blank Plan state
  const [blankTitle, setBlankTitle] = useState("");
  const [blankGoal, setBlankGoal] = useState("");
  const [blankStartDate, setBlankStartDate] = useState(defaultMonday);
  const [blankWeeks, setBlankWeeks] = useState(12);
  const [blankError, setBlankError] = useState<string | null>(null);

  function toggleEquipment(label: string) {
    setIntake((prev) => ({
      ...prev,
      availableEquipment: prev.availableEquipment.includes(label)
        ? prev.availableEquipment.filter((e) => e !== label)
        : [...prev.availableEquipment, label],
    }));
  }

  async function handleCopyPrompt() {
    await navigator.clipboard.writeText(generatedPrompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2500);
  }

  function handleDownloadPrompt() {
    const blob = new Blob([generatedPrompt], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stridelog-gemini-prompt-${dossier.todayIso}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyFixPrompt(text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedFix(true);
    setTimeout(() => setCopiedFix(false), 2500);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawJson(reader.result);
        setImportError(null);
      }
    };
    reader.readAsText(file);
  }

  function handleCommitImport(initialStatus: "draft" | "active") {
    if (!parsedImport || !parsedImport.ok) return;
    setImportError(null);
    startTransition(async () => {
      const res = await importTrainingPlanAction({
        rawJson,
        initialStatus,
        athleteContextJson: {
          dossierDate: dossier.todayIso,
          intakeGoal: intake.primaryGoal,
          bodyWeightLbs: dossier.bodyWeight.latestLbs,
          vo2Max: dossier.healthReadiness.vo2MaxLatest,
          restingHr: dossier.healthReadiness.restingHrLatest,
        },
      });
      if (!res.ok) {
        setImportError(res.error);
      } else {
        router.push(`/plans/${res.planId}`);
      }
    });
  }

  function handleCreateBlank(initialStatus: "draft" | "active") {
    setBlankError(null);
    startTransition(async () => {
      const res = await createBlankPlanAction({
        title: blankTitle,
        goalSummary: blankGoal,
        startDate: blankStartDate,
        weeksCount: blankWeeks,
        initialStatus,
      });
      if (!res.ok) {
        setBlankError(res.error);
      } else {
        router.push(`/plans/${res.planId}`);
      }
    });
  }

  const run4w = dossier.window4w.find((w) => w.activityType === "Run");
  const totalSessions12w = dossier.window12w.reduce((acc, w) => acc + w.sessions, 0);
  const startIsMonday = getIsoDayOfWeek(intake.startDate) === 1;

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("prompt")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === "prompt"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span>1. Prepare Gemini Prompt</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("import")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === "import"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <FileJson className="h-4 w-4" />
          <span>2. Import Plan JSON</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("blank")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === "blank"
              ? "bg-slate-900 text-white shadow-sm"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <FilePlus2 className="h-4 w-4" />
          <span>Start Blank</span>
        </button>
      </div>

      {/* TAB 1: GEMINI PROMPT BUILDER */}
      {activeTab === "prompt" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Goals & Constraints Intake */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Your Goals & Plan Parameters
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  These inputs are combined with your StrideLog dossier and JSON schema rules into a single prompt for Gemini.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Primary Goal
                </label>
                <textarea
                  rows={3}
                  value={intake.primaryGoal}
                  onChange={(e) =>
                    setIntake((p) => ({ ...p, primaryGoal: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  placeholder="e.g., Build to a comfortable half marathon while dropping 10 lbs and keeping joint stress low..."
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Plan Duration (1 to 6 months)
                  </label>
                  <span className="text-xs font-bold text-emerald-700 tabular-nums">
                    {intake.planWeeks} weeks ({formatPlanDateRange(intake.startDate, addDaysIso(intake.startDate, intake.planWeeks * 7 - 1))})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {WEEK_PRESETS.map((preset) => (
                    <button
                      key={preset.weeks}
                      type="button"
                      onClick={() =>
                        setIntake((p) => ({ ...p, planWeeks: preset.weeks }))
                      }
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                        intake.planWeeks === preset.weeks
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={4}
                  max={26}
                  value={intake.planWeeks}
                  onChange={(e) =>
                    setIntake((p) => ({ ...p, planWeeks: Number(e.target.value) }))
                  }
                  className="w-full accent-emerald-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Start Date (Monday)
                  </label>
                  <input
                    type="date"
                    value={intake.startDate}
                    onChange={(e) =>
                      setIntake((p) => ({ ...p, startDate: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                  {!startIsMonday && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Tip: Starting on a Monday keeps Mon–Sun weekly goals aligned.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Training Days / Week
                  </label>
                  <select
                    value={intake.daysPerWeek}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        daysPerWeek: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  >
                    {[3, 4, 5, 6, 7].map((d) => (
                      <option key={d} value={d}>
                        {d} days / week
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Age (optional)
                  </label>
                  <input
                    type="text"
                    value={intake.age}
                    onChange={(e) =>
                      setIntake((p) => ({ ...p, age: e.target.value }))
                    }
                    placeholder="e.g., 42"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Event / Milestone (optional)
                  </label>
                  <input
                    type="text"
                    value={intake.targetEvent}
                    onChange={(e) =>
                      setIntake((p) => ({ ...p, targetEvent: e.target.value }))
                    }
                    placeholder="e.g., Spring 10K on May 15"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Weight (lbs, optional)
                  </label>
                  <input
                    type="text"
                    value={intake.targetWeightLbs}
                    onChange={(e) =>
                      setIntake((p) => ({ ...p, targetWeightLbs: e.target.value }))
                    }
                    placeholder="e.g., 175"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Preferred Long Session Day
                  </label>
                  <input
                    type="text"
                    value={intake.preferredLongDay}
                    onChange={(e) =>
                      setIntake((p) => ({ ...p, preferredLongDay: e.target.value }))
                    }
                    placeholder="e.g., Saturday"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Preferred Rest Day(s)
                  </label>
                  <input
                    type="text"
                    value={intake.preferredRestDays}
                    onChange={(e) =>
                      setIntake((p) => ({ ...p, preferredRestDays: e.target.value }))
                    }
                    placeholder="e.g., Sunday, Wednesday"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Available Activities & Equipment
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EQUIPMENT_CHOICES.map((eq) => {
                    const active = intake.availableEquipment.includes(eq);
                    return (
                      <button
                        key={eq}
                        type="button"
                        onClick={() => toggleEquipment(eq)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                          active
                            ? "border-emerald-500 bg-emerald-500/15 text-emerald-800 font-semibold"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {eq}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Current Physical Condition / Injuries / Constraints
                </label>
                <textarea
                  rows={2}
                  value={intake.injuriesOrConstraints}
                  onChange={(e) =>
                    setIntake((p) => ({
                      ...p,
                      injuriesOrConstraints: e.target.value,
                    }))
                  }
                  placeholder="e.g., Mild left calf tightness on hills; weekday sessions capped at 45 min..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Additional Coaching Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={intake.extraNotes}
                  onChange={(e) =>
                    setIntake((p) => ({ ...p, extraNotes: e.target.value }))
                  }
                  placeholder="Anything else Gemini should know (travel weeks, preference for morning sessions, etc.)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Right: Live Holistic Dossier Snapshot & Copy Action */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Holistic Athlete Dossier
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Auto-compiled from StrideLog as of {dossier.todayIso}. Toggle any section on or off.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-slate-500">4-Week Run Avg</div>
                  <div className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                    {run4w ? `${run4w.weeklyAvgMiles.toFixed(1)} mi/wk` : "0 mi/wk"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-slate-500">12-Week Activity</div>
                  <div className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                    {(totalSessions12w / 12).toFixed(1)}x / wk
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-slate-500">Body Weight</div>
                  <div className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                    {dossier.bodyWeight.latestLbs != null
                      ? `${dossier.bodyWeight.latestLbs.toFixed(1)} lbs`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-slate-500">VO2 Max / RHR</div>
                  <div className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                    {dossier.healthReadiness.vo2MaxLatest?.toFixed(1) ?? "—"} /{" "}
                    {dossier.healthReadiness.restingHrLatest ?? "—"}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1 text-xs">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={intake.includeRecentLoad}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        includeRecentLoad: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="font-medium text-slate-800">
                    Include Recent Training Load (6-week breakdown + 4w/12w/52w stats)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={intake.includeHistoricalPrs}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        includeHistoricalPrs: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="font-medium text-slate-800">
                    Include Historical PRs ({dossier.personalRecords.length} distances) & Peak Annual Mileage
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={intake.includeBodyWeight}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        includeBodyWeight: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="font-medium text-slate-800">
                    Include Body Weight & 30d/90d/365d Trend
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={intake.includeHealthMetrics}
                    onChange={(e) =>
                      setIntake((p) => ({
                        ...p,
                        includeHealthMetrics: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="font-medium text-slate-800">
                    Include Apple Health Readiness (VO2, RHR, HRV, Sleep, HRR, Steps)
                  </span>
                </label>
              </div>

              <div className="pt-2 space-y-2.5">
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition shadow-sm cursor-pointer"
                >
                  {copiedPrompt ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Copied Full Coaching Prompt!</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="h-4 w-4" />
                      <span>Copy Prompt for Gemini</span>
                    </>
                  )}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadPrompt}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download .md</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("import")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
                  >
                    <span>Next: Import JSON</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPromptText((v) => !v)}
                  className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800 transition pt-1 cursor-pointer"
                >
                  {showPromptText ? "Hide Prompt Preview" : "Inspect Full Generated Prompt"}
                </button>
              </div>
            </div>

            {showPromptText && (
              <div className="rounded-2xl border border-slate-200 bg-slate-950 p-4 text-slate-100">
                <pre className="text-[11px] leading-relaxed whitespace-pre-wrap font-mono max-h-96 overflow-y-auto">
                  {generatedPrompt}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: IMPORT PLAN JSON */}
      {activeTab === "import" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Import StrideLog Plan JSON (Schema v1)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Paste Gemini&apos;s JSON response directly (markdown code fences are stripped automatically) or upload a `.json` file.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload .json</span>
                  <input
                    type="file"
                    accept=".json,application/json,text/plain"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRawJson(buildSamplePlanJson(defaultMonday));
                    setImportError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <span>Load Sample 4-Week JSON</span>
                </button>
              </div>
            </div>

            <textarea
              rows={10}
              value={rawJson}
              onChange={(e) => {
                setRawJson(e.target.value);
                setImportError(null);
              }}
              placeholder='Paste Gemini JSON here (e.g. ```json { "schemaVersion": 1, "title": "...", "startDate": "2027-01-04", "weeks": [...] } ```)'
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-3 text-xs font-mono text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />

            {importError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {importError}
              </div>
            )}

            {/* Validation Errors */}
            {parsedImport && !parsedImport.ok && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-rose-800">
                    <AlertCircle className="h-4 w-4" />
                    <span>Validation Issues Found ({parsedImport.errors.length})</span>
                  </div>
                  {parsedImport.fixPrompt && (
                    <button
                      type="button"
                      onClick={() => handleCopyFixPrompt(parsedImport.fixPrompt)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 transition cursor-pointer"
                    >
                      {copiedFix ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Copied Fix Message</span>
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="h-3.5 w-3.5" />
                          <span>Copy Fix Message for Gemini</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <ul className="list-disc list-inside space-y-1 text-xs text-rose-700 font-mono">
                  {parsedImport.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Validated Preview */}
            {parsedImport && parsedImport.ok && (
              <div className="space-y-5 pt-2">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-bold text-emerald-950">
                        Valid Plan: {parsedImport.plan.title}
                      </div>
                      <div className="text-xs text-emerald-800 mt-0.5">
                        {parsedImport.plan.weeks.length} weeks ·{" "}
                        {formatPlanDateRange(
                          parsedImport.plan.startDate,
                          parsedImport.endDate
                        )}{" "}
                        · {parsedImport.totalItems} sessions ·{" "}
                        {parsedImport.totalRunMiles.toFixed(1)} planned run mi ·{" "}
                        {parsedImport.totalPlannedHours.toFixed(1)} timed hrs
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleCommitImport("draft")}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition cursor-pointer"
                    >
                      {isPending ? "Saving..." : "Save as Draft"}
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleCommitImport("active")}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition shadow-sm cursor-pointer"
                    >
                      {isPending ? "Saving..." : "Save & Activate Plan"}
                    </button>
                  </div>
                </div>

                {parsedImport.plan.coachRationale && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-700 leading-relaxed">
                    <span className="font-bold text-slate-900">Coach Rationale: </span>
                    {parsedImport.plan.coachRationale}
                  </div>
                )}

                {/* Weekly Volume Progression Preview Chart */}
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs font-bold text-slate-800 mb-3">
                    Planned Weekly Progression Preview (Run Miles & Timed Hours)
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={importChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                        <YAxis
                          yAxisId="left"
                          tick={{ fontSize: 11 }}
                          label={{
                            value: "Run mi",
                            angle: -90,
                            position: "insideLeft",
                            style: { fontSize: 10, fill: "#64748b" },
                          }}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          tick={{ fontSize: 11 }}
                          label={{
                            value: "Hours",
                            angle: 90,
                            position: "insideRight",
                            style: { fontSize: 10, fill: "#64748b" },
                          }}
                        />
                        <Tooltip />
                        <Bar
                          yAxisId="left"
                          dataKey="runMiles"
                          name="Planned Run Miles"
                          fill="#10b981"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          yAxisId="right"
                          dataKey="hours"
                          name="Planned Timed Hours"
                          fill="#0ea5e9"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Sample Week Inspector */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-800">
                      Inspect Week Details Before Saving
                    </div>
                    <select
                      value={previewWeekNum}
                      onChange={(e) => setPreviewWeekNum(Number(e.target.value))}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      {parsedImport.plan.weeks.map((w) => (
                        <option key={w.weekNumber} value={w.weekNumber}>
                          Week {w.weekNumber}
                          {w.phase ? ` · ${w.phase}` : ""} ({w.items.length} items)
                        </option>
                      ))}
                    </select>
                  </div>

                  {(() => {
                    const wk =
                      parsedImport.plan.weeks.find(
                        (w) => w.weekNumber === previewWeekNum
                      ) ?? parsedImport.plan.weeks[0];
                    if (!wk) return null;
                    return (
                      <div className="space-y-2">
                        {wk.focusNote && (
                          <p className="text-xs text-slate-600 italic">
                            {wk.focusNote}
                          </p>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {wk.items.map((it, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] text-slate-500">
                                  {it.scheduledDate}
                                </span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                    PLAN_ACTIVITY_BADGE_STYLES[it.activityType] ??
                                    PLAN_ACTIVITY_BADGE_STYLES.Other
                                  }`}
                                >
                                  {it.activityType}
                                </span>
                              </div>
                              <div className="mt-1 font-semibold text-slate-900">
                                {it.title}
                              </div>
                              <div className="text-slate-500 mt-0.5">
                                {it.targetDistance != null
                                  ? `${it.targetDistance} ${it.targetUnit ?? "mi"}`
                                  : ""}
                                {it.targetDistance != null && it.targetDurationMin != null
                                  ? " · "
                                  : ""}
                                {it.targetDurationMin != null
                                  ? `${it.targetDurationMin} min`
                                  : ""}
                                {it.targetIntensity ? ` · ${it.targetIntensity}` : ""}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: START BLANK */}
      {activeTab === "blank" && (
        <div className="max-w-2xl rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Start a Blank Training Plan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Creates a 4–26 week scaffold so you can add daily activities manually.
            </p>
          </div>

          {blankError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {blankError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Plan Title
            </label>
            <input
              type="text"
              value={blankTitle}
              onChange={(e) => setBlankTitle(e.target.value)}
              placeholder="e.g., Summer 12-Week Conditioning Block"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Goal Summary (optional)
            </label>
            <textarea
              rows={2}
              value={blankGoal}
              onChange={(e) => setBlankGoal(e.target.value)}
              placeholder="What are you aiming to achieve?"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Start Date (Monday)
              </label>
              <input
                type="date"
                value={blankStartDate}
                onChange={(e) => setBlankStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Duration ({blankWeeks} weeks)
              </label>
              <select
                value={blankWeeks}
                onChange={(e) => setBlankWeeks(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              >
                {Array.from({ length: 23 }, (_, i) => i + 4).map((w) => (
                  <option key={w} value={w}>
                    {w} weeks
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleCreateBlank("draft")}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              {isPending ? "Creating..." : "Create Draft"}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleCreateBlank("active")}
              className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition shadow-sm cursor-pointer"
            >
              {isPending ? "Creating..." : "Create & Activate"}
            </button>
          </div>
        </div>
      )}

      {/* Helpful quick note */}
      {dossier.personalRecords.length > 0 && activeTab === "prompt" && (
        <div className="text-xs text-slate-500">
          PRs detected in dossier:{" "}
          {dossier.personalRecords
            .map((p) => `${p.label} ${formatDuration(p.allTimeDurationSec)}`)
            .join(" · ")}
        </div>
      )}
    </div>
  );
}
