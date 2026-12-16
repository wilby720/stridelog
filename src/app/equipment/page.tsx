import { requireViewer } from "@/lib/require-owner";
import { getLocalTodayIso } from "@/lib/dates";
import { getEquipmentList } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { EquipmentManager } from "@/components/EquipmentManager";

export const dynamic = "force-dynamic";

export default async function EquipmentPage() {
  const owner = await requireViewer();
  const items = await getEquipmentList();

  const totalRunGearMiles = items
    .filter((i) => i.activityType === "Run")
    .reduce((acc, i) => acc + i.totalMiles, 0);

  return (
    <AppShell owner={owner} activePath="/equipment">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Gear & Shoes</h1>
          <p className="text-sm text-slate-500 tabular-nums">
            {items.length} tracked items · {Math.round(totalRunGearMiles).toLocaleString()} miles
            logged across running shoes
          </p>
        </div>

        <EquipmentManager
          items={items}
          defaultDate={getLocalTodayIso()}
          readOnly={!owner.isOwner}
        />
      </div>
    </AppShell>
  );
}
