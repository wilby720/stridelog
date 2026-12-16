import { requireViewer } from "@/lib/require-owner";
import { getHeatmapRoutes } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { PersonalHeatmap } from "@/components/PersonalHeatmap";

export const dynamic = "force-dynamic";

export default async function RouteMapPage() {
  const owner = await requireViewer();
  const routes = await getHeatmapRoutes();

  return (
    <AppShell owner={owner} activePath="/map">
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Personal Route Heatmap
          </h1>
          <p className="text-sm text-slate-500">
            Every GPS-tracked run, ride, and walk overlaid on one interactive map.
          </p>
        </div>

        <PersonalHeatmap routes={routes} />
      </div>
    </AppShell>
  );
}
