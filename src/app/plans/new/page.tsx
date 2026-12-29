import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PlanStudio } from "@/components/PlanStudio";
import { getAthleteDossier } from "@/lib/plan-queries";
import { requireOwner } from "@/lib/require-owner";

export const dynamic = "force-dynamic";

export default async function NewPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const owner = await requireOwner();
  const [dossier, sp] = await Promise.all([getAthleteDossier(), searchParams]);
  const initialTab =
    sp.tab === "import" || sp.tab === "blank" ? sp.tab : "prompt";

  return (
    <AppShell owner={owner} activePath="/plans">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/plans"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Training Plans
            </Link>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-600" />
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Create Training Plan
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Export your holistic StrideLog dossier to collaborate with Gemini, import a validated JSON plan, or start blank.
            </p>
          </div>
        </div>

        <PlanStudio dossier={dossier} initialTab={initialTab} />
      </div>
    </AppShell>
  );
}
