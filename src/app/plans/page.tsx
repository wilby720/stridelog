import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PlanHubClient } from "@/components/PlanHubClient";
import { getPlansList } from "@/lib/plan-queries";
import { requireOwner } from "@/lib/require-owner";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  const owner = await requireOwner();
  const { todayIso, plans } = await getPlansList();

  return (
    <AppShell owner={owner} activePath="/plans">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
              <ClipboardList className="h-4 w-4" />
              <span>Owner-Only Planner</span>
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Training Plans
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Multi-month training blocks built with Gemini or by hand, summarizing daily sessions into weekly goals.
            </p>
          </div>
          <Link
            href="/plans/new"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>New Plan</span>
          </Link>
        </div>

        <PlanHubClient plans={plans} todayIso={todayIso} />
      </div>
    </AppShell>
  );
}
