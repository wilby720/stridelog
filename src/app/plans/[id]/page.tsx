import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PlanWorkspace } from "@/components/PlanWorkspace";
import { getPlanDetail } from "@/lib/plan-queries";
import { requireOwner } from "@/lib/require-owner";

export const dynamic = "force-dynamic";

export default async function PlanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const owner = await requireOwner();
  const { id } = await params;
  const detail = await getPlanDetail(id);

  if (!detail) {
    notFound();
  }

  return (
    <AppShell owner={owner} activePath="/plans">
      <PlanWorkspace data={detail} />
    </AppShell>
  );
}
