"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Save, Users, X } from "lucide-react";
import { saveWorkoutAction, type WorkoutPayload } from "@/app/actions";
import {
  ACTIVITY_SUBTYPES,
  ACTIVITY_TYPES,
  formatPace,
  normalizeUnit,
  parseDurationToSeconds,
  toMeters,
} from "@/lib/units";

const WEATHER_OPTIONS = ["Sunny", "PartlyCloudy", "Overcast", "Rain", "Humid", "Windy"];

interface FormOptions {
  equipment: Array<{ id: string; name: string; activityType: string; retired: boolean }>;
  courses: Array<{ id: string; name: string; count: number }>;
  companions: Array<{ id: string; name: string; count: number }>;
}

export function WorkoutForm({
  initial,
  options,
}: {
  initial?: Partial<WorkoutPayload>;
  options: FormOptions;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const nextRowKeyRef = useRef(0);
  const makeRowKey = () => `row_${++nextRowKeyRef.current}`;

  const [activityType, setActivityType] = useState(initial?.activityType || "Run");
  const [subtype, setSubtype] = useState(initial?.subtype || "Easy");
  const [workoutDate, setWorkoutDate] = useState(initial?.workoutDate || "");
  const [distance, setDistance] = useState(initial?.distance || "");
  const [unit, setUnit] = useState(initial?.unit || "mi");
  const [duration, setDuration] = useState(initial?.duration || "");
  const [avgHr, setAvgHr] = useState(initial?.avgHr || "");
  const [maxHr, setMaxHr] = useState(initial?.maxHr || "");
  const [restHr, setRestHr] = useState(initial?.restHr || "");
  const [effort, setEffort] = useState(initial?.effort || "");
  const [quality, setQuality] = useState(initial?.quality || "");
  const [excludeFromPr, setExcludeFromPr] = useState(Boolean(initial?.excludeFromPr));
  const [tempF, setTempF] = useState(initial?.tempF || "");
  const [weatherConditions, setWeatherConditions] = useState<string[]>(
    initial?.weatherConditions || []
  );
  const [courseId, setCourseId] = useState(initial?.courseId || "");
  const [newCourseName, setNewCourseName] = useState("");
  const [equipmentId, setEquipmentId] = useState(initial?.equipmentId || "");
  const [bodyWeightLbs, setBodyWeightLbs] = useState(initial?.bodyWeightLbs || "");
  const [companions, setCompanions] = useState<string[]>(initial?.companions || []);
  const [companionInput, setCompanionInput] = useState("");
  const [intervalGroupName, setIntervalGroupName] = useState(initial?.intervalGroupName || "");
  const [notes, setNotes] = useState(initial?.notes || "");
  const [externalUrl, setExternalUrl] = useState(initial?.externalUrl || "");

  const [fieldPlacement, setFieldPlacement] = useState(initial?.fieldPlacement || "");
  const [fieldSize, setFieldSize] = useState(initial?.fieldSize || "");
  const [genderPlacement, setGenderPlacement] = useState(initial?.genderPlacement || "");
  const [genderSize, setGenderSize] = useState(initial?.genderSize || "");
  const [groupPlacement, setGroupPlacement] = useState(initial?.groupPlacement || "");
  const [groupSize, setGroupSize] = useState(initial?.groupSize || "");
  const [groupMinAge, setGroupMinAge] = useState(initial?.groupMinAge || "");
  const [groupMaxAge, setGroupMaxAge] = useState(initial?.groupMaxAge || "");

  const [intervals, setIntervals] = useState(() =>
    (initial?.intervals || []).map((iv) => ({ ...iv, _key: makeRowKey() }))
  );
  const [exercises, setExercises] = useState(() =>
    (initial?.exercises || []).map((ex) => ({ ...ex, _key: makeRowKey() }))
  );

  // Live pace preview
  const distNum = Number(distance);
  const durSec = parseDurationToSeconds(duration);
  const livePace =
    Number.isFinite(distNum) && distNum > 0 && durSec
      ? formatPace(activityType, toMeters(distNum, normalizeUnit(unit)), durSec)
      : "—";

  const baseSubtypes = ACTIVITY_SUBTYPES[activityType] ?? ["Default"];
  const subtypes =
    subtype && !baseSubtypes.includes(subtype) ? [subtype, ...baseSubtypes] : baseSubtypes;
  const activeGear = options.equipment.filter((e) => !e.retired);
  const retiredGear = options.equipment.filter((e) => e.retired);

  function handleActivityChange(nextType: string) {
    setActivityType(nextType);
    const nextSubs = ACTIVITY_SUBTYPES[nextType] ?? ["Default"];
    setSubtype(nextSubs[0]);
    if (nextType === "Swim") setUnit("yd");
    else if (
      nextType === "Run" ||
      nextType === "Bike" ||
      nextType === "Walk" ||
      nextType === "Stair-Stepper" ||
      nextType === "Elliptical"
    ) {
      setUnit("mi");
    }
  }

  function toggleWeather(cond: string) {
    setWeatherConditions((prev) =>
      prev.includes(cond) ? prev.filter((c) => c !== cond) : [...prev, cond]
    );
  }

  function addCompanion(rawName: string) {
    const parts = rawName
      .split(",")
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setCompanions((prev) => {
      const existingLower = new Set(prev.map((p) => p.toLowerCase()));
      const next = [...prev];
      for (const part of parts) {
        if (!existingLower.has(part.toLowerCase())) {
          existingLower.add(part.toLowerCase());
          next.push(part);
        }
      }
      return next;
    });
    setCompanionInput("");
  }

  function removeCompanion(name: string) {
    setCompanions((prev) => prev.filter((p) => p.toLowerCase() !== name.toLowerCase()));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Include any name typed into the Exercised With box even if Enter wasn't pressed
    const finalCompanions = [...companions];
    if (companionInput.trim()) {
      const existingLower = new Set(finalCompanions.map((p) => p.toLowerCase()));
      for (const part of companionInput
        .split(",")
        .map((s) => s.replace(/\s+/g, " ").trim())
        .filter(Boolean)) {
        if (!existingLower.has(part.toLowerCase())) {
          existingLower.add(part.toLowerCase());
          finalCompanions.push(part);
        }
      }
    }

    startTransition(async () => {
      try {
        const res = await saveWorkoutAction({
          id: initial?.id,
          workoutDate,
          activityType,
          subtype,
          distance,
          unit,
          duration,
          avgHr,
          maxHr,
          restHr,
          effort,
          quality,
          excludeFromPr,
          tempF,
          weatherConditions,
          courseId,
          newCourseName,
          equipmentId,
          bodyWeightLbs,
          companions: finalCompanions,
          intervalGroupName,
          notes,
          externalUrl,
          fieldPlacement,
          fieldSize,
          genderPlacement,
          genderSize,
          groupPlacement,
          groupSize,
          groupMinAge,
          groupMaxAge,
          intervals: intervals.map(({ _key: _unused, ...rest }) => rest),
          exercises: exercises.map(({ _key: _unused, ...rest }) => rest),
        });
        router.push(`/workouts/${res.id}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save workout.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Core Fields */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Workout Basics</h2>
          <div className="text-sm font-semibold tabular-nums text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg">
            Pace: {livePace}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Date
            </label>
            <input
              type="date"
              required
              value={workoutDate}
              onChange={(e) => setWorkoutDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Activity
            </label>
            <select
              value={activityType}
              onChange={(e) => handleActivityChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {ACTIVITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Subtype
            </label>
            <select
              value={subtype}
              onChange={(e) => setSubtype(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {subtypes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="sm:col-span-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Distance
            </label>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="0.01"
                min="0"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
                placeholder="e.g. 6.20"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
              />
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="rounded-xl border border-slate-200 px-2.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="mi">mi</option>
                <option value="km">km</option>
                <option value="yd">yd</option>
                <option value="m">m</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Duration (H:MM:SS or MM:SS)
            </label>
            <input
              type="text"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="e.g. 48:30 or 1:25:10"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Body Weight (lbs)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              value={bodyWeightLbs}
              onChange={(e) => setBodyWeightLbs(e.target.value)}
              placeholder="e.g. 162.0"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Equipment / Shoe
            </label>
            <select
              value={equipmentId}
              onChange={(e) => setEquipmentId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">None</option>
              <optgroup label="Active Gear">
                {activeGear.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.activityType})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Retired Gear">
                {retiredGear.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} [Retired]
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        </div>

        {/* Course */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Existing Course / Route
            </label>
            <select
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                if (e.target.value) setNewCourseName("");
              }}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">— Select course —</option>
              {options.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Or Create New Course
            </label>
            <input
              type="text"
              value={newCourseName}
              onChange={(e) => {
                setNewCourseName(e.target.value);
                if (e.target.value) setCourseId("");
              }}
              placeholder="New route or workout title..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {/* HR, Effort, Quality, Temp */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Avg HR
            </label>
            <input
              type="number"
              value={avgHr}
              onChange={(e) => setAvgHr(e.target.value)}
              placeholder="bpm"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Max HR
            </label>
            <input
              type="number"
              value={maxHr}
              onChange={(e) => setMaxHr(e.target.value)}
              placeholder="bpm"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Rest HR
            </label>
            <input
              type="number"
              value={restHr}
              onChange={(e) => setRestHr(e.target.value)}
              placeholder="bpm"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Effort (1-10)
            </label>
            <input
              type="number"
              min="1"
              max="10"
              value={effort}
              onChange={(e) => setEffort(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Quality (1-10)
            </label>
            <input
              type="number"
              min="1"
              max="10"
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Temp (°F)
            </label>
            <input
              type="number"
              value={tempF}
              onChange={(e) => setTempF(e.target.value)}
              placeholder="°F"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Weather & Exclude PR */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-semibold text-slate-500 mr-1">Weather:</span>
            {WEATHER_OPTIONS.map((cond) => (
              <button
                key={cond}
                type="button"
                onClick={() => toggleWeather(cond)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  weatherConditions.includes(cond)
                    ? "bg-sky-500/15 border-sky-500/40 text-sky-800"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {cond}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={excludeFromPr}
              onChange={(e) => setExcludeFromPr(e.target.checked)}
              className="rounded border-slate-300"
            />
            Exclude from Personal Records
          </label>
        </div>

        {/* Exercised With */}
        <div className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Users className="h-3.5 w-3.5 text-emerald-600" />
            Exercised With
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {companions.map((person) => (
              <span
                key={person}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"
              >
                <span>{person}</span>
                <button
                  type="button"
                  onClick={() => removeCompanion(person)}
                  aria-label={`Remove ${person}`}
                  className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              list="companion-suggestions"
              value={companionInput}
              onChange={(e) => setCompanionInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addCompanion(companionInput);
                }
              }}
              placeholder="Add name(s) — press Enter or comma (e.g. Sarah, Mike)"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => addCompanion(companionInput)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
          <datalist id="companion-suggestions">
            {options.companions.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          {options.companions.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <span className="text-[11px] text-slate-400">Quick add:</span>
              {options.companions
                .filter(
                  (c) => !companions.some((p) => p.toLowerCase() === c.name.toLowerCase())
                )
                .slice(0, 8)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => addCompanion(c.name)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 transition cursor-pointer"
                  >
                    + {c.name}
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* Notes & URL */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="How did the workout feel, splits, shoes, terrain..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              External Link (Optional)
            </label>
            <input
              type="url"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Race Placement (auto-shown when subtype === Race or has placement data) */}
      {(subtype === "Race" ||
        fieldPlacement ||
        genderPlacement ||
        groupPlacement ||
        groupMinAge ||
        groupMaxAge) && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Race Placement</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Overall Place
              </label>
              <input
                type="number"
                value={fieldPlacement}
                onChange={(e) => setFieldPlacement(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Field Size
              </label>
              <input
                type="number"
                value={fieldSize}
                onChange={(e) => setFieldSize(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Gender Place
              </label>
              <input
                type="number"
                value={genderPlacement}
                onChange={(e) => setGenderPlacement(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Gender Size
              </label>
              <input
                type="number"
                value={genderSize}
                onChange={(e) => setGenderSize(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Age Group Place
              </label>
              <input
                type="number"
                value={groupPlacement}
                onChange={(e) => setGroupPlacement(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Age Group Size
              </label>
              <input
                type="number"
                value={groupSize}
                onChange={(e) => setGroupSize(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Age Group Min
              </label>
              <input
                type="number"
                min="0"
                max="120"
                value={groupMinAge}
                onChange={(e) => setGroupMinAge(e.target.value)}
                placeholder="e.g. 40"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Age Group Max
              </label>
              <input
                type="number"
                min="0"
                max="120"
                value={groupMaxAge}
                onChange={(e) => setGroupMaxAge(e.target.value)}
                placeholder="e.g. 44"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
        </section>
      )}

      {/* Intervals / Laps */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Intervals / Splits</h2>
            <p className="text-xs text-slate-500">Optional laps, track repeats, or mile splits</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={intervalGroupName}
              onChange={(e) => setIntervalGroupName(e.target.value)}
              placeholder="Workout label (e.g. 10x400m)"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() =>
                setIntervals((prev) => [
                  ...prev,
                  {
                    _key: makeRowKey(),
                    intervalType: "Interval",
                    distance: "",
                    unit: "mi",
                    duration: "",
                    avgHr: "",
                    maxHr: "",
                    notes: "",
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Split
            </button>
          </div>
        </div>

        {intervals.length > 0 && (
          <div className="space-y-2">
            {intervals.map((iv) => (
              <div
                key={iv._key}
                className="grid grid-cols-2 sm:grid-cols-8 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200/70"
              >
                <select
                  value={iv.intervalType}
                  onChange={(e) =>
                    setIntervals((prev) =>
                      prev.map((row) =>
                        row._key === iv._key ? { ...row, intervalType: e.target.value } : row
                      )
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="Interval">Interval</option>
                  <option value="Recovery">Recovery</option>
                  <option value="Rest">Rest</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  value={iv.distance}
                  onChange={(e) =>
                    setIntervals((prev) =>
                      prev.map((row) =>
                        row._key === iv._key ? { ...row, distance: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Dist"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
                />
                <select
                  value={iv.unit}
                  onChange={(e) =>
                    setIntervals((prev) =>
                      prev.map((row) =>
                        row._key === iv._key ? { ...row, unit: e.target.value } : row
                      )
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="mi">mi</option>
                  <option value="m">m</option>
                  <option value="km">km</option>
                  <option value="yd">yd</option>
                </select>
                <input
                  type="text"
                  value={iv.duration}
                  onChange={(e) =>
                    setIntervals((prev) =>
                      prev.map((row) =>
                        row._key === iv._key ? { ...row, duration: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Time (MM:SS)"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
                />
                <input
                  type="number"
                  value={iv.avgHr}
                  onChange={(e) =>
                    setIntervals((prev) =>
                      prev.map((row) =>
                        row._key === iv._key ? { ...row, avgHr: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Avg HR"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
                />
                <input
                  type="number"
                  value={iv.maxHr}
                  onChange={(e) =>
                    setIntervals((prev) =>
                      prev.map((row) =>
                        row._key === iv._key ? { ...row, maxHr: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Max HR"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
                />
                <input
                  type="text"
                  value={iv.notes}
                  onChange={(e) =>
                    setIntervals((prev) =>
                      prev.map((row) =>
                        row._key === iv._key ? { ...row, notes: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Note"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setIntervals((prev) => prev.filter((row) => row._key !== iv._key))}
                  aria-label="Remove split"
                  className="justify-self-end p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Strength Exercises */}
      {(activityType === "Weights" || activityType === "HIIT" || exercises.length > 0) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Strength Exercises</h2>
              <p className="text-xs text-slate-500">Log sets, reps, and weights</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setExercises((prev) => [
                  ...prev,
                  { _key: makeRowKey(), name: "", sets: "", reps: "", weightLbs: "", notes: "" },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Exercise
            </button>
          </div>
          {exercises.map((ex) => (
            <div
              key={ex._key}
              className="grid grid-cols-2 sm:grid-cols-7 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200/70"
            >
              <input
                type="text"
                value={ex.name}
                onChange={(e) =>
                  setExercises((prev) =>
                    prev.map((row) =>
                      row._key === ex._key ? { ...row, name: e.target.value } : row
                    )
                  )
                }
                placeholder="Exercise name"
                className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                value={ex.sets}
                onChange={(e) =>
                  setExercises((prev) =>
                    prev.map((row) =>
                      row._key === ex._key ? { ...row, sets: e.target.value } : row
                    )
                  )
                }
                placeholder="Sets"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
              />
              <input
                type="number"
                value={ex.reps}
                onChange={(e) =>
                  setExercises((prev) =>
                    prev.map((row) =>
                      row._key === ex._key ? { ...row, reps: e.target.value } : row
                    )
                  )
                }
                placeholder="Reps"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
              />
              <input
                type="number"
                step="0.5"
                value={ex.weightLbs}
                onChange={(e) =>
                  setExercises((prev) =>
                    prev.map((row) =>
                      row._key === ex._key ? { ...row, weightLbs: e.target.value } : row
                    )
                  )
                }
                placeholder="Weight (lbs)"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs tabular-nums"
              />
              <input
                type="text"
                value={ex.notes}
                onChange={(e) =>
                  setExercises((prev) =>
                    prev.map((row) =>
                      row._key === ex._key ? { ...row, notes: e.target.value } : row
                    )
                  )
                }
                placeholder="Note"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => setExercises((prev) => prev.filter((row) => row._key !== ex._key))}
                aria-label="Remove exercise"
                className="justify-self-end p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Submit */}
      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={() => router.push(initial?.id ? `/workouts/${initial.id}` : "/log")}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition cursor-pointer"
        >
          <Save className="h-4 w-4" />
          {isPending ? "Saving..." : initial?.id ? "Update Workout" : "Save Workout"}
        </button>
      </div>
    </form>
  );
}
