import { NextResponse } from "next/server";
import { requireOwnerApi } from "@/lib/require-owner";
import { getFilteredWorkoutsForExport } from "@/lib/reports";
import { formatDuration, formatPace, metersToMiles } from "@/lib/units";

function csvEscape(val: unknown): string {
  if (val == null) return "";
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: Request) {
  const owner = await requireOwnerApi();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const { filters, rows } = await getFilteredWorkoutsForExport({
    preset: searchParams.get("preset") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
    activity: searchParams.get("activity") ?? undefined,
    subtype: searchParams.get("subtype") ?? undefined,
    courseId: searchParams.get("courseId") ?? undefined,
    equipmentId: searchParams.get("equipmentId") ?? undefined,
    personId: searchParams.get("personId") ?? undefined,
  });

  const header = [
    "Date",
    "Activity",
    "Subtype",
    "DistanceMiles",
    "Duration",
    "DurationSec",
    "Pace",
    "AvgHR",
    "MaxHR",
    "Effort",
    "Quality",
    "TempF",
    "Course",
    "Equipment",
    "ExercisedWith",
    "Notes",
  ];

  const lines = [header.join(",")];
  for (const w of rows) {
    lines.push(
      [
        w.workout_date,
        w.activity_type,
        w.subtype ?? "",
        w.distance_m != null ? metersToMiles(w.distance_m).toFixed(3) : "",
        formatDuration(w.duration_sec),
        w.duration_sec ?? "",
        formatPace(w.activity_type, w.distance_m, w.duration_sec),
        w.avg_hr ?? "",
        w.max_hr ?? "",
        w.effort ?? "",
        w.quality ?? "",
        w.temp_f ?? "",
        w.course_name ?? "",
        w.equipment_name ?? "",
        w.people_names ?? "",
        w.notes ?? "",
      ]
        .map(csvEscape)
        .join(",")
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const slug = `${filters.activity.toLowerCase()}-${filters.preset}`.replace(/[^a-z0-9_-]/g, "");

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="stridelog-report-${slug}-${today}.csv"`,
    },
  });
}
