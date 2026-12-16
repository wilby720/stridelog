import { requireViewer } from "@/lib/require-owner";
import { getPeopleList } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { PeopleManager } from "@/components/PeopleManager";

export const dynamic = "force-dynamic";

export default async function PeoplePage() {
  const owner = await requireViewer();
  const people = await getPeopleList();

  const totalTags = people.reduce((acc, p) => acc + p.workoutCount, 0);
  const totalMiles = people.reduce((acc, p) => acc + p.totalMiles, 0);

  return (
    <AppShell owner={owner} activePath="/people">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">People</h1>
          <p className="text-sm text-slate-500 tabular-nums">
            {people.length} tracked {people.length === 1 ? "person" : "people"} ·{" "}
            {totalTags.toLocaleString()} tagged {totalTags === 1 ? "session" : "sessions"}
            {totalMiles > 0 ? ` · ${totalMiles.toFixed(1)} mi logged together` : ""}
          </p>
        </div>

        <PeopleManager people={people} readOnly={!owner.isOwner} />
      </div>
    </AppShell>
  );
}
