import Link from "next/link";
import {
  Activity,
  BarChart3,
  CalendarDays,
  ClipboardList,
  Eye,
  Footprints,
  ListFilter,
  Map as MapIcon,
  MapPin,
  Plus,
  Settings,
  Users,
  LogOut,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { signOut } from "@/auth";
import type { AuthenticatedOwner } from "@/lib/require-owner";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: Activity, ownerOnly: false },
  { href: "/plans", label: "Training Plans", icon: ClipboardList, ownerOnly: true },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, ownerOnly: false },
  { href: "/log", label: "Training Log", icon: ListFilter, ownerOnly: false },
  { href: "/reports", label: "Reports", icon: BarChart3, ownerOnly: false },
  { href: "/map", label: "Route Map", icon: MapIcon, ownerOnly: false },
  { href: "/equipment", label: "Gear & Shoes", icon: Footprints, ownerOnly: false },
  { href: "/courses", label: "Courses & Races", icon: MapPin, ownerOnly: false },
  { href: "/people", label: "People", icon: Users, ownerOnly: false },
  { href: "/settings", label: "Backup & Security", icon: Settings, ownerOnly: true },
];

export function AppShell({
  owner,
  activePath,
  children,
}: {
  owner: AuthenticatedOwner;
  activePath: string;
  children: React.ReactNode;
}) {
  const visibleNav = NAV_ITEMS.filter((item) => !item.ownerOnly || owner.isOwner);
  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      {/* Sidebar (Desktop) / Topbar (Mobile) */}
      <aside className="lg:w-64 lg:shrink-0 bg-slate-950 text-slate-100 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col">
        <div className="p-4 lg:p-5 flex items-center justify-between lg:block">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="h-9 w-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center font-bold shadow-sm shadow-emerald-500/25">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-white">StrideLog</div>
              <div className="text-[11px] text-slate-400">Personal Archive · 2008–Present</div>
            </div>
          </Link>

          {owner.isOwner ? (
            <Link
              href="/workouts/new"
              className="lg:mt-4 inline-flex lg:w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition shadow-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Log Workout</span>
            </Link>
          ) : (
            <div className="lg:mt-4 inline-flex lg:w-full items-center justify-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300">
              <Eye className="h-3.5 w-3.5" />
              <span>Read-Only View</span>
            </div>
          )}
        </div>

        <nav className="px-3 pb-3 lg:px-3 lg:py-2 flex lg:flex-col gap-1 overflow-x-auto lg:flex-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? activePath === "/"
                : activePath.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${
                  isActive
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden lg:block p-4 border-t border-slate-800/80">
          {owner.isDevBypass ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200 mb-3">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>Local Dev Auth Bypass</span>
              </div>
              <p className="mt-1 text-[11px] text-amber-200/80">
                Disabled automatically in production. Configure Google OAuth in Settings.
              </p>
            </div>
          ) : owner.isOwner ? (
            <div className="flex items-center gap-2 text-xs text-emerald-400 mb-2">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Google Auth Active</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-sky-400 mb-2">
              <Eye className="h-3.5 w-3.5 shrink-0" />
              <span>Read-Only Viewer</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white truncate">{owner.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{owner.email}</div>
            </div>
            {!owner.isDevBypass && (
              <form
                action={async () => {
                  "use server";
                  await signOut({ redirectTo: "/signin" });
                }}
              >
                <button
                  type="submit"
                  title="Sign out"
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}
