export const MILE_METERS = 1609.344;
export const KM_METERS = 1000;
export const YARD_METERS = 0.9144;

export type DistanceUnit = "mi" | "km" | "yd" | "m";

export function normalizeUnit(raw?: string | null): DistanceUnit {
  if (!raw) return "mi";
  const lower = raw.trim().toLowerCase();
  if (lower === "mi" || lower === "mile" || lower === "miles") return "mi";
  if (lower === "km" || lower === "kilometer" || lower === "kilometers") return "km";
  if (lower === "yd" || lower === "yard" || lower === "yards") return "yd";
  if (lower === "m" || lower === "meter" || lower === "meters") return "m";
  return "mi";
}

export function toMeters(value: number, unit: DistanceUnit): number {
  switch (unit) {
    case "mi":
      return value * MILE_METERS;
    case "km":
      return value * KM_METERS;
    case "yd":
      return value * YARD_METERS;
    case "m":
      return value;
  }
}

export function metersToMiles(meters: number | null | undefined): number {
  if (!meters) return 0;
  return meters / MILE_METERS;
}

export function metersToUnit(meters: number, unit: DistanceUnit): number {
  switch (unit) {
    case "mi":
      return meters / MILE_METERS;
    case "km":
      return meters / KM_METERS;
    case "yd":
      return meters / YARD_METERS;
    case "m":
      return meters;
  }
}

export function formatDistance(
  distanceM: number | null | undefined,
  displayDistance?: string | number | null,
  displayUnit?: string | null
): string {
  if (distanceM == null && displayDistance == null) return "—";
  const unit = normalizeUnit(displayUnit);
  const num =
    displayDistance != null
      ? Number(displayDistance)
      : distanceM != null
        ? metersToUnit(distanceM, unit)
        : 0;
  if (!Number.isFinite(num)) return "—";
  if (unit === "yd" || unit === "m") {
    return `${Math.round(num).toLocaleString()} ${unit}`;
  }
  return `${num.toFixed(2)} ${unit}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function parseDurationToSeconds(input: string): number | null {
  const cleaned = input.trim();
  if (!cleaned) return null;
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    return Number(cleaned) * 60;
  }
  const parts = cleaned.split(":").map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

export function formatPace(
  activityType: string,
  distanceM: number | null | undefined,
  durationSec: number | null | undefined
): string {
  if (!distanceM || !durationSec || distanceM <= 0 || durationSec <= 0) return "—";

  if (activityType === "Bike") {
    const miles = distanceM / MILE_METERS;
    const hours = durationSec / 3600;
    const mph = miles / hours;
    return `${mph.toFixed(1)} mph`;
  }

  if (activityType === "Swim") {
    const yards = distanceM / YARD_METERS;
    const secPer100Yd = durationSec / (yards / 100);
    const mins = Math.floor(secPer100Yd / 60);
    const secs = Math.round(secPer100Yd % 60);
    if (secs === 60) return `${mins + 1}:00 /100yd`;
    return `${mins}:${String(secs).padStart(2, "0")} /100yd`;
  }

  const miles = distanceM / MILE_METERS;
  const secPerMile = durationSec / miles;
  const mins = Math.floor(secPerMile / 60);
  const secs = Math.round(secPerMile % 60);
  if (secs === 60) return `${mins + 1}:00 /mi`;
  return `${mins}:${String(secs).padStart(2, "0")} /mi`;
}

export const ACTIVITY_TYPES = [
  "Run",
  "Bike",
  "Swim",
  "Walk",
  "Weights",
  "Stair-Stepper",
  "Elliptical",
  "HIIT",
  "Other",
  "Health",
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ACTIVITY_SUBTYPES: Record<string, string[]> = {
  Run: [
    "Easy",
    "Long",
    "Tempo",
    "Intervals",
    "Race",
    "Hills",
    "Fartlek",
    "WU/CD",
    "Progression",
    "Strength",
    "Cruise Intervals",
    "Leg Speed",
    "Default",
  ],
  Bike: ["Easy", "Long", "Interval", "Tempo", "Race", "Default"],
  Swim: ["Free Style", "Mixed", "Intervals", "Default"],
  Walk: ["Default", "Easy", "Long"],
  Weights: ["Default", "Strength", "Core", "Mobility"],
  "Stair-Stepper": ["Default", "Easy", "Intervals", "Tempo", "Long"],
  Elliptical: ["Default", "Easy", "Intervals", "Tempo", "Long"],
  HIIT: ["Default", "Intervals", "Circuit", "Tabata", "Strength"],
  Other: ["Default"],
  Health: ["Default"],
};

export const ACTIVITY_BADGE_STYLES: Record<string, string> = {
  Run: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300",
  Bike: "bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-300",
  Swim: "bg-cyan-500/15 text-cyan-700 border-cyan-500/30 dark:text-cyan-300",
  Walk: "bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300",
  Weights: "bg-violet-500/15 text-violet-700 border-violet-500/30 dark:text-violet-300",
  "Stair-Stepper": "bg-orange-500/15 text-orange-700 border-orange-500/30 dark:text-orange-300",
  Elliptical: "bg-teal-500/15 text-teal-700 border-teal-500/30 dark:text-teal-300",
  HIIT: "bg-fuchsia-500/15 text-fuchsia-700 border-fuchsia-500/30 dark:text-fuchsia-300",
  Other: "bg-slate-500/15 text-slate-700 border-slate-500/30 dark:text-slate-300",
  Health: "bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300",
};

export const ACTIVITY_COLORS: Record<string, string> = {
  Run: "#10b981",
  Bike: "#0ea5e9",
  Swim: "#06b6d4",
  Walk: "#f59e0b",
  Weights: "#8b5cf6",
  "Stair-Stepper": "#f97316",
  Elliptical: "#14b8a6",
  HIIT: "#d946ef",
  Other: "#64748b",
  Health: "#f43f5e",
};
