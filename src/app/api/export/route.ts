import { NextResponse } from "next/server";
import { requireOwnerApi } from "@/lib/require-owner";
import { getAllExportData } from "@/lib/queries";
import { formatDuration, metersToMiles } from "@/lib/units";

function csvEscape(val: unknown): string {
  if (val == null) return "";
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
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
  const format = searchParams.get("format") || "json";
  const data = await getAllExportData();
  const today = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    const courseMap = new Map(data.courses.map((c) => [c.id, c.name]));
    const gearMap = new Map(data.equipment.map((e) => [e.id, e.name]));
    const personMap = new Map(data.people.map((p) => [p.id, p.name]));
    const workoutPeopleMap = new Map<string, string[]>();
    for (const wp of data.workoutPeople) {
      const personName = personMap.get(wp.personId);
      if (!personName) continue;
      const list = workoutPeopleMap.get(wp.workoutId) ?? [];
      list.push(personName);
      workoutPeopleMap.set(wp.workoutId, list);
    }
    for (const names of workoutPeopleMap.values()) {
      names.sort((a, b) => a.localeCompare(b));
    }
    const weightMap = new Map(
      data.bodyWeights
        .filter((w) => w.workoutId)
        .map((w) => [w.workoutId!, w.weightLbs])
    );

    const header = [
      "Date",
      "Activity",
      "Subtype",
      "Distance",
      "Unit",
      "DistanceMiles",
      "Duration",
      "DurationSec",
      "AvgHR",
      "MaxHR",
      "Course",
      "Equipment",
      "ExercisedWith",
      "WeightLbs",
      "TempF",
      "Notes",
    ];
    const lines = [header.join(",")];
    for (const w of data.workouts) {
      lines.push(
        [
          w.workoutDate,
          w.activityType,
          w.subtype ?? "",
          w.displayDistance ?? "",
          w.displayUnit ?? "",
          w.distanceM ? metersToMiles(w.distanceM).toFixed(3) : "",
          formatDuration(w.durationSec),
          w.durationSec ?? "",
          w.avgHr ?? "",
          w.maxHr ?? "",
          w.courseId ? courseMap.get(w.courseId) ?? "" : "",
          w.equipmentId ? gearMap.get(w.equipmentId) ?? "" : "",
          (workoutPeopleMap.get(w.id) ?? []).join("; "),
          weightMap.get(w.id) ?? "",
          w.tempF ?? "",
          w.notes ?? "",
        ]
          .map(csvEscape)
          .join(",")
      );
    }

    return new NextResponse(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="exercise-log-${today}.csv"`,
      },
    });
  }

  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="exercise-log-backup-${today}.json"`,
    },
  });
}
