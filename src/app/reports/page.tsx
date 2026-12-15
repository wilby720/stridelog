import Link from "next/link";
import { BarChart3, HeartPulse, TrendingUp } from "lucide-react";
import { requireOwner } from "@/lib/require-owner";
import { getFormOptions } from "@/lib/queries";
import {
  getHealthTrendsData,
  getReportBuilderData,
  getTrainingTrendsData,
} from "@/lib/reports";
import { AppShell } from "@/components/AppShell";
import { ReportBuilder } from "@/components/ReportBuilder";
import { TrainingTrends } from "@/components/TrainingTrends";
import { HealthTrends } from "@/components/HealthTrends";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    preset?: string;
    from?: string;
    to?: string;
    activity?: string;
    subtype?: string;
    courseId?: string;
    equipmentId?: string;
    personId?: string;
    groupBy?: string;
    metric?: string;
    year?: string;
    window?: string;
  }>;
}) {
  const owner = await requireOwner();
  const params = await searchParams;
  const activeTab =
    params.tab === "trends"
      ? "trends"
      : params.tab === "health"
        ? "health"
        : "builder";
  const activityParam = params.activity || "Run";

  const builderHref = `/reports?tab=builder&activity=${encodeURIComponent(activityParam)}`;
  const trendsHref = `/reports?tab=trends&activity=${encodeURIComponent(activityParam)}`;
  const healthHref = `/reports?tab=health`;

  const tabSwitcher = (
    <div className="inline-flex rounded-xl bg-slate-200/70 p-1 self-start flex-wrap">
      <Link
        href={builderHref}
        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
          activeTab === "builder"
            ? "bg-white text-slate-900 shadow-sm"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        <BarChart3 className={`h-3.5 w-3.5 ${activeTab === "builder" ? "text-emerald-600" : ""}`} />
        Report Builder
      </Link>
      <Link
        href={trendsHref}
        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
          activeTab === "trends"
            ? "bg-white text-slate-900 shadow-sm"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        <TrendingUp className={`h-3.5 w-3.5 ${activeTab === "trends" ? "text-emerald-600" : ""}`} />
        Training Trends
      </Link>
      <Link
        href={healthHref}
        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
          activeTab === "health"
            ? "bg-white text-slate-900 shadow-sm"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        <HeartPulse className={`h-3.5 w-3.5 ${activeTab === "health" ? "text-rose-500" : ""}`} />
        Health &amp; Readiness
      </Link>
    </div>
  );

  if (activeTab === "health") {
    const healthData = await getHealthTrendsData(params.window);
    return (
      <AppShell owner={owner} activePath="/reports">
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Reports &amp; Analytics
              </h1>
              <p className="text-sm text-slate-500">
                Explore custom slices of your training archive, fitness trends, and Apple Health recovery signals.
              </p>
            </div>
            {tabSwitcher}
          </div>

          <HealthTrends data={healthData} />
        </div>
      </AppShell>
    );
  }

  if (activeTab === "trends") {
    const parsedYear =
      params.year && Number.isFinite(Number(params.year))
        ? Number(params.year)
        : undefined;
    const trendsData = await getTrainingTrendsData({
      activity: activityParam,
      year: parsedYear,
      window: params.window,
    });

    return (
      <AppShell owner={owner} activePath="/reports">
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Reports &amp; Analytics
              </h1>
              <p className="text-sm text-slate-500">
                Explore custom slices of your training archive, fitness trends, and Apple Health recovery signals.
              </p>
            </div>
            {tabSwitcher}
          </div>

          <TrainingTrends data={trendsData} />
        </div>
      </AppShell>
    );
  }

  const [report, options] = await Promise.all([
    getReportBuilderData({
      preset: params.preset,
      from: params.from,
      to: params.to,
      activity: params.activity,
      subtype: params.subtype,
      courseId: params.courseId,
      equipmentId: params.equipmentId,
      personId: params.personId,
      groupBy: params.groupBy,
      metric: params.metric,
    }),
    getFormOptions(),
  ]);

  return (
    <AppShell owner={owner} activePath="/reports">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Reports &amp; Analytics
            </h1>
            <p className="text-sm text-slate-500">
              Explore custom slices of your training archive, fitness trends, and Apple Health recovery signals.
            </p>
          </div>
          {tabSwitcher}
        </div>

        <ReportBuilder report={report} options={options} />
      </div>
    </AppShell>
  );
}
