import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowLeft, Database, FileText, Layers, ShieldCheck } from "lucide-react";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Product Requirements Document — StrideLog",
  description: "Product Requirements Document and System Architecture for StrideLog v1.3.0.",
  robots: { index: false, follow: false },
};

const ARCHITECTURE_MERMAID = `flowchart TB
    subgraph Client["Owner Browser (Desktop & Mobile)"]
        UI["Next.js App Router UI\\n(React 19, Tailwind CSS, Recharts)"]
        Maps["Interactive GPS Maps\\n(Leaflet Canvas + Route Views)"]
    end

    subgraph ExternalServices["External Services & Data Sources"]
        Google["Google OAuth 2.0\\n(Identity Provider)"]
        StravaAPI["Strava API v3 & OAuth\\n(Activities, Laps, Gear, Polylines)"]
        StravaHook["Strava Push Webhooks\\n(create / update / delete)"]
        TileServers["Map Tile Providers\\n(OpenStreetMap & Esri Imagery)"]
        LocalExports["Historical Archives\\n(RunningAhead XML, Strava CSV,\\nApple Health Telemetry)"]
    end

    subgraph Vercel["Vercel Serverless Hosting (Next.js 15)"]
        MW["Edge Middleware (auth.config.ts)\\n(JWT Role Check + Owner-Only Path Gate)"]
        RSC["Server Components & Pages\\n(/, /plans, /calendar, /log, /reports,\\n/map, /equipment, /courses,\\n/people, /settings, /workouts)"]
        Actions["Server Actions (actions.ts,\\nplans/actions.ts)\\n(Zod Validation + Atomic Writes)"]
        ExportAPI["Export Route Handlers\\n(/api/export, /api/reports/export)"]
        StravaAPIH["Strava Route Handlers\\n(/api/strava/connect, /callback,\\n/webhook, /cron)"]
        VercelCron["Vercel Daily Cron\\n(05:00 UTC Backstop)"]
    end

    subgraph DataLayer["Data & Persistence Layer (Drizzle ORM)"]
        DBRouter["DB Abstraction (src/db/index.ts)\\n(Queries + runAtomicBatch)"]
        Neon[("Neon Serverless PostgreSQL\\n(Production — Pooled HTTP\\nwith Scale-to-Zero)")]
        PGlite[("Local PGlite\\n(.data/pglite — Local Dev)")]
        CLIScripts["CLI Migration & Import Scripts\\n(scripts/migrate, import-runningahead,\\nreconcile-strava-export, verify-import)"]
    end

    UI <-->|"HTTPS (SSR + RSC + Actions)"| MW
    Maps -->|"Map Tiles (HTTPS)"| TileServers
    MW -->|"Unauthenticated -> /signin"| Google
    MW --> RSC
    MW --> Actions
    MW --> ExportAPI
    MW --> StravaAPIH

    StravaHook -->|"POST Event (owner_id +\\nsubscription_id check)"| StravaAPIH
    VercelCron -->|"GET + Bearer CRON_SECRET"| StravaAPIH
    StravaAPIH <-->|"OAuth / Activity / Lap /\\nGear / 404 Delete Verify"| StravaAPI

    RSC --> DBRouter
    Actions --> DBRouter
    ExportAPI --> DBRouter
    StravaAPIH --> DBRouter

    DBRouter -->|"Prod (DATABASE_URL)"| Neon
    DBRouter -->|"Dev (Unset URL)"| PGlite

    LocalExports -->|"One-time / Idempotent CLI"| CLIScripts
    CLIScripts --> DBRouter`;

const ER_MERMAID = `erDiagram
    courses ||--o{ workouts : "course_id (set null)"
    equipment ||--o{ workouts : "equipment_id (set null)"
    workouts ||--o{ workout_intervals : "workout_id (cascade)"
    workouts ||--o{ workout_exercises : "workout_id (cascade)"
    workouts ||--o| race_results : "workout_id (cascade)"
    workouts ||--o| body_weights : "workout_id (cascade)"
    workouts ||--o| workout_routes : "workout_id (cascade)"
    workouts ||--o{ workout_people : "workout_id (cascade)"
    people ||--o{ workout_people : "person_id (cascade)"
    training_plans ||--o{ training_plan_weeks : "plan_id (cascade)"
    training_plans ||--o{ training_plan_items : "plan_id (cascade)"
    training_plan_weeks ||--o{ training_plan_items : "week_id (cascade)"
    workouts ||--o{ training_plan_items : "linked_workout_id (set null)"
    invited_users {
        uuid id PK
        text email UK
        text role
        text google_sub UK
        text status
    }
    training_plans {
        uuid id PK
        text title
        date start_date
        date end_date
        text status
    }
    training_plan_weeks {
        uuid id PK
        uuid plan_id FK
        int week_number
        date week_start_date
        text phase
    }
    training_plan_items {
        uuid id PK
        uuid plan_id FK
        uuid week_id FK
        date scheduled_date
        text activity_type
        text title
        text target_mode
        text status
        uuid linked_workout_id FK
    }`;

const TOC = [
  { id: "summary", label: "1. Vision" },
  { id: "personas", label: "2. Personas" },
  { id: "architecture", label: "3. Architecture" },
  { id: "functional", label: "4. Functional Specs" },
  { id: "data-model", label: "5. Data Model" },
  { id: "nfr", label: "6. NFRs" },
  { id: "constraints", label: "7. Scope & Constraints" },
  { id: "roadmap", label: "8. Roadmap" },
];

export default function PrdPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Dashboard
            </Link>
            <div className="flex items-center gap-2">
              <span className="h-7 w-7 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center">
                <Activity className="h-4 w-4" />
              </span>
              <span className="text-sm font-bold tracking-tight text-slate-900">
                StrideLog PRD
              </span>
              <span className="rounded-md bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                v1.3.0
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 overflow-x-auto max-w-full">
            {TOC.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="px-2 py-1 rounded-md text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 whitespace-nowrap transition"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Title & Metadata */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Product Requirements Document (PRD): StrideLog
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Personal Exercise Archive — Baseline &amp; Production Specification
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Product &amp; Version
              </div>
              <div className="font-semibold text-slate-800 mt-0.5">
                StrideLog v1.3.0 (Production Baseline)
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Target Hosting
              </div>
              <div className="font-semibold text-slate-800 mt-0.5">
                Vercel Hobby + Neon Free Tier ($0/mo)
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Default Timezone
              </div>
              <div className="font-semibold text-slate-800 mt-0.5">
                Central US (<code className="font-mono">America/Chicago</code>)
              </div>
            </div>
          </div>
        </section>

        {/* 1. Executive Summary */}
        <section id="summary" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-20">
          <h2 className="text-xl font-bold text-slate-900">
            1. Executive Summary &amp; Product Vision
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            <strong>StrideLog</strong> is a private, ad-free, single-owner multi-sport training log
            and longitudinal fitness analytics platform built to replace legacy running log services
            (specifically RunningAhead). It consolidates nearly two decades of historical workouts
            (2008–present), automated GPS activity sync from Strava, and daily physiological
            recovery telemetry from Apple Health into an owner-controlled PostgreSQL database with
            zero vendor lock-in.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {[
              {
                title: "Complete Data Ownership",
                body: "Every workout, split, shoe, course, race placement, body weight, GPS polyline, and health metric lives in standard PostgreSQL and exports anytime as JSON or CSV.",
              },
              {
                title: "Privacy by Default & Scoped Sharing",
                body: "Owned by a single verified Google account with optional invite-only read-only viewer accounts (invited_users). Viewers cannot edit data, export CSV/JSON, or see Body Weight and Apple Health metrics.",
              },
              {
                title: "Zero-Cost Cloud Operation",
                body: "Architected for Vercel Hobby and Neon Free Tier quotas using stateless HTTP queries and atomic batch writes so Neon compute scales to zero cleanly when idle.",
              },
              {
                title: "Preserve Human Curation",
                body: "Automated Strava ingestion enriches the log with new sessions and telemetry while preserving manual edits (subtypes, notes, effort, gear, and custom splits).",
              },
            ].map((p) => (
              <div
                key={p.title}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4"
              >
                <div className="text-sm font-semibold text-slate-900">{p.title}</div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{p.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Personas */}
        <section id="personas" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-3 scroll-mt-20">
          <h2 className="text-xl font-bold text-slate-900">
            2. Target Audience &amp; User Personas
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            StrideLog serves <strong>two clearly separated roles</strong> (self-signup and
            multi-tenant training logs remain out of scope):
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-2 text-sm text-slate-700">
              <div className="font-semibold text-slate-900">
                Primary Persona — Endurance Athlete (Owner)
              </div>
              <ul className="list-disc list-inside space-y-1 text-xs text-slate-600">
                <li>
                  Logs multi-sport sessions alongside body weight and Apple Health recovery signals.
                </li>
                <li>
                  Tracks 450-mile shoe wear, compares YoY mileage, analyzes pace/HR efficiency, and
                  controls Strava sync, backups, and viewer invitations.
                </li>
              </ul>
            </div>
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 space-y-2 text-sm text-slate-700">
              <div className="font-semibold text-slate-900">
                Secondary Persona — Invited Read-Only Viewer
              </div>
              <ul className="list-disc list-inside space-y-1 text-xs text-slate-600">
                <li>
                  Signs in with an invited Google account to browse workouts, calendar, maps, gear,
                  courses, people, and Report Builder / Training Trends in read-only mode.
                </li>
                <li>
                  Never sees Body Weight, Apple Health telemetry, Settings, or CSV/JSON exports, and
                  can be revoked instantaneously.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* 3. System Architecture */}
        <section id="architecture" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5 scroll-mt-20">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">3. System Architecture</h2>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">
            StrideLog runs as a unified Next.js 15 App Router deployment on Vercel, combining Server
            Components, Server Actions, and Route Handlers behind an Auth.js middleware gate.
            Production communicates with Neon Serverless PostgreSQL over pooled HTTPS (
            <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">drizzle-orm/neon-http</code>
            ) using single-round-trip transactional{" "}
            <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">runAtomicBatch()</code>{" "}
            calls; local development runs against embedded PGlite (
            <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">.data/pglite</code>).
          </p>

          {/* Responsive Vector Architecture Diagram */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 overflow-x-auto">
            <svg
              viewBox="0 0 960 560"
              className="w-full min-w-[740px] h-auto"
              role="img"
              aria-label="StrideLog Overall Solution Architecture Diagram"
            >
              <defs>
                <marker
                  id="arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
                </marker>
                <marker
                  id="arrow-emerald"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
                </marker>
              </defs>

              {/* Layer 1: Client */}
              <rect x="20" y="16" width="440" height="106" rx="12" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
              <text x="36" y="38" fontSize="11" fontWeight="700" fill="#475569">OWNER BROWSER (DESKTOP &amp; MOBILE)</text>
              <rect x="36" y="50" width="194" height="58" rx="8" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.2" />
              <text x="133" y="74" textAnchor="middle" fontSize="11" fontWeight="700" fill="#065f46">Next.js App Router UI</text>
              <text x="133" y="92" textAnchor="middle" fontSize="10" fill="#047857">React 19 · Tailwind · Recharts</text>

              <rect x="248" y="50" width="196" height="58" rx="8" fill="#f0f9ff" stroke="#0ea5e9" strokeWidth="1.2" />
              <text x="346" y="74" textAnchor="middle" fontSize="11" fontWeight="700" fill="#075985">Interactive GPS Maps</text>
              <text x="346" y="92" textAnchor="middle" fontSize="10" fill="#0369a1">Leaflet Canvas + Route Views</text>

              {/* Layer 1 Right: External Services */}
              <rect x="490" y="16" width="450" height="196" rx="12" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
              <text x="506" y="38" fontSize="11" fontWeight="700" fill="#475569">EXTERNAL SERVICES &amp; DATA SOURCES</text>

              <rect x="506" y="50" width="132" height="58" rx="8" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" />
              <text x="572" y="74" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">Google OAuth 2.0</text>
              <text x="572" y="91" textAnchor="middle" fontSize="9.5" fill="#475569">Identity Provider</text>

              <rect x="650" y="50" width="134" height="58" rx="8" fill="#fff7ed" stroke="#f97316" strokeWidth="1.2" />
              <text x="717" y="74" textAnchor="middle" fontSize="11" fontWeight="700" fill="#9a3412">Strava API v3</text>
              <text x="717" y="91" textAnchor="middle" fontSize="9.5" fill="#c2410c">OAuth · Laps · Gear</text>

              <rect x="796" y="50" width="128" height="58" rx="8" fill="#fff7ed" stroke="#f97316" strokeWidth="1.2" />
              <text x="860" y="74" textAnchor="middle" fontSize="11" fontWeight="700" fill="#9a3412">Strava Webhooks</text>
              <text x="860" y="91" textAnchor="middle" fontSize="9.5" fill="#c2410c">Push Events</text>

              <rect x="506" y="126" width="196" height="68" rx="8" fill="#f0f9ff" stroke="#38bdf8" strokeWidth="1.2" />
              <text x="604" y="152" textAnchor="middle" fontSize="11" fontWeight="700" fill="#075985">Map Tile Providers</text>
              <text x="604" y="169" textAnchor="middle" fontSize="9.5" fill="#0369a1">OpenStreetMap &amp; Esri Imagery</text>

              <rect x="716" y="126" width="208" height="68" rx="8" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" />
              <text x="820" y="150" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">Historical Archives</text>
              <text x="820" y="166" textAnchor="middle" fontSize="9.5" fill="#475569">RunningAhead XML · Strava CSV</text>
              <text x="820" y="180" textAnchor="middle" fontSize="9.5" fill="#475569">Apple Health Telemetry</text>

              {/* Layer 2: Vercel Serverless */}
              <rect x="20" y="156" width="440" height="222" rx="12" fill="#0f172a" stroke="#334155" strokeWidth="1.5" />
              <text x="36" y="178" fontSize="11" fontWeight="700" fill="#34d399">VERCEL SERVERLESS HOSTING (NEXT.JS 15 APP ROUTER)</text>

              <rect x="36" y="190" width="408" height="40" rx="8" fill="#1e293b" stroke="#10b981" strokeWidth="1.2" />
              <text x="240" y="214" textAnchor="middle" fontSize="11" fontWeight="700" fill="#f8fafc">Edge Auth.js Middleware (JWT Role + Owner-Only Route Gate)</text>

              <rect x="36" y="244" width="196" height="54" rx="8" fill="#1e293b" stroke="#475569" strokeWidth="1.2" />
              <text x="134" y="266" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">Server Components &amp; Pages</text>
              <text x="134" y="283" textAnchor="middle" fontSize="9.5" fill="#94a3b8">/, /plans, /calendar, /log, /reports, ...</text>

              <rect x="248" y="244" width="196" height="54" rx="8" fill="#1e293b" stroke="#475569" strokeWidth="1.2" />
              <text x="346" y="266" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">Server Actions (actions.ts)</text>
              <text x="346" y="283" textAnchor="middle" fontSize="9.5" fill="#94a3b8">Zod Validation + Atomic Writes</text>

              <rect x="36" y="310" width="196" height="54" rx="8" fill="#1e293b" stroke="#475569" strokeWidth="1.2" />
              <text x="134" y="332" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">Export Route Handlers</text>
              <text x="134" y="349" textAnchor="middle" fontSize="9.5" fill="#94a3b8">/api/export · /api/reports/export</text>

              <rect x="248" y="310" width="196" height="54" rx="8" fill="#1e293b" stroke="#f97316" strokeWidth="1.2" />
              <text x="346" y="332" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">Strava Sync &amp; Cron API</text>
              <text x="346" y="349" textAnchor="middle" fontSize="9.5" fill="#fdba74">/webhook · /cron (05:00 UTC) · OAuth</text>

              {/* Layer 3: Data & Persistence */}
              <rect x="20" y="410" width="920" height="134" rx="12" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
              <text x="36" y="432" fontSize="11" fontWeight="700" fill="#475569">DATA &amp; PERSISTENCE LAYER (DRIZZLE ORM)</text>

              <rect x="36" y="446" width="224" height="80" rx="8" fill="#f8fafc" stroke="#64748b" strokeWidth="1.3" />
              <text x="148" y="476" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">DB Abstraction (src/db)</text>
              <text x="148" y="494" textAnchor="middle" fontSize="9.5" fill="#475569">Parameterized Queries +</text>
              <text x="148" y="508" textAnchor="middle" fontSize="9.5" fill="#475569">runAtomicBatch() Transactions</text>

              <rect x="296" y="446" width="214" height="80" rx="8" fill="#ecfdf5" stroke="#059669" strokeWidth="1.5" />
              <text x="403" y="474" textAnchor="middle" fontSize="11" fontWeight="700" fill="#065f46">Neon Serverless PostgreSQL</text>
              <text x="403" y="492" textAnchor="middle" fontSize="9.5" fill="#047857">Production · Pooled HTTP</text>
              <text x="403" y="507" textAnchor="middle" fontSize="9.5" fill="#047857">Auto Scale-to-Zero ($0/mo)</text>

              <rect x="530" y="446" width="176" height="80" rx="8" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1.2" />
              <text x="618" y="476" textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">Local PGlite</text>
              <text x="618" y="494" textAnchor="middle" fontSize="9.5" fill="#475569">.data/pglite</text>
              <text x="618" y="508" textAnchor="middle" fontSize="9.5" fill="#475569">Zero-Setup Local Dev</text>

              <rect x="726" y="446" width="198" height="80" rx="8" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" />
              <text x="825" y="474" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">CLI Migration &amp; Import</text>
              <text x="825" y="491" textAnchor="middle" fontSize="9.5" fill="#475569">migrate · import-runningahead</text>
              <text x="825" y="506" textAnchor="middle" fontSize="9.5" fill="#475569">reconcile-strava · verify</text>

              {/* Connecting Arrows */}
              {/* Browser UI <-> Middleware */}
              <line x1="133" y1="108" x2="133" y2="188" stroke="#059669" strokeWidth="1.8" markerEnd="url(#arrow-emerald)" markerStart="url(#arrow-emerald)" />
              <text x="142" y="146" fontSize="9.5" fontWeight="600" fill="#047857">HTTPS (SSR + Actions)</text>

              {/* Maps -> Tile Servers */}
              <path d="M 444 79 L 474 79 L 474 160 L 504 160" fill="none" stroke="#0284c7" strokeWidth="1.5" markerEnd="url(#arrow)" />

              {/* Middleware -> Google OAuth */}
              <path d="M 444 210 L 478 210 L 478 228 L 572 228 L 572 110" fill="none" stroke="#475569" strokeWidth="1.4" strokeDasharray="4 3" markerEnd="url(#arrow)" />

              {/* Strava API & Webhooks <-> Strava Handlers */}
              <path d="M 444 337 L 717 337 L 717 110" fill="none" stroke="#ea580c" strokeWidth="1.6" markerEnd="url(#arrow)" markerStart="url(#arrow)" />
              <text x="580" y="328" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#c2410c">OAuth · Activity/Laps · 404 Delete Verify</text>
              <path d="M 860 108 L 860 356 L 446 356" fill="none" stroke="#ea580c" strokeWidth="1.4" strokeDasharray="4 3" markerEnd="url(#arrow)" />
              <text x="690" y="370" textAnchor="middle" fontSize="9.5" fill="#9a3412">Push Events (owner_id + subscription_id)</text>

              {/* Vercel -> DB Abstraction */}
              <line x1="148" y1="378" x2="148" y2="444" stroke="#059669" strokeWidth="1.8" markerEnd="url(#arrow-emerald)" />

              {/* DB Abstraction -> Neon & PGlite */}
              <line x1="260" y1="486" x2="294" y2="486" stroke="#059669" strokeWidth="1.8" markerEnd="url(#arrow-emerald)" />
              <path d="M 260 510 L 278 510 L 278 536 L 618 536 L 618 528" fill="none" stroke="#64748b" strokeWidth="1.4" strokeDasharray="4 3" markerEnd="url(#arrow)" />

              {/* Archives -> CLI -> DB */}
              <line x1="825" y1="194" x2="825" y2="444" stroke="#64748b" strokeWidth="1.5" markerEnd="url(#arrow)" />
              <path d="M 726 462 L 714 462 L 714 434 L 220 434 L 220 444" fill="none" stroke="#64748b" strokeWidth="1.3" strokeDasharray="3 3" markerEnd="url(#arrow)" />
            </svg>
          </div>

          <details className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
            <summary className="cursor-pointer font-semibold text-slate-700 hover:text-slate-900">
              View Mermaid Architecture Source (flowchart TB)
            </summary>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-[11px] text-emerald-300 leading-relaxed">
              {ARCHITECTURE_MERMAID}
            </pre>
          </details>

          <div className="space-y-2 text-sm text-slate-700 pt-1">
            <h3 className="text-sm font-bold text-slate-900">Key Architectural Decisions</h3>
            <ul className="list-disc list-inside space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>
                <strong>Defense-in-Depth RBAC &amp; Edge/Node Auth Split:</strong>{" "}
                <code className="font-mono text-xs bg-slate-100 px-1 rounded">src/middleware.ts</code>{" "}
                uses Edge-safe{" "}
                <code className="font-mono text-xs bg-slate-100 px-1 rounded">src/auth.config.ts</code>{" "}
                to enforce JWT roles at the edge, while Node-side{" "}
                <code className="font-mono text-xs bg-slate-100 px-1 rounded">src/auth.ts</code>{" "}
                and request-memoized{" "}
                <code className="font-mono text-xs bg-slate-100 px-1 rounded">requireViewer()</code> /{" "}
                <code className="font-mono text-xs bg-slate-100 px-1 rounded">requireOwner()</code>{" "}
                enforce live DB revocation and redact private fields.
              </li>
              <li>
                <strong>Stateless HTTP + Atomic Batches on Neon:</strong> Multi-table mutations
                execute inside{" "}
                <code className="font-mono text-xs bg-slate-100 px-1 rounded">runAtomicBatch()</code>{" "}
                (single-request Postgres transaction on Neon HTTP), guaranteeing atomicity without
                open connection pools that prevent scale-to-zero.
              </li>
              <li>
                <strong>Central US Timezone Consistency:</strong> All server-side date boundaries
                resolve through{" "}
                <code className="font-mono text-xs bg-slate-100 px-1 rounded">src/lib/dates.ts</code>{" "}
                using <code className="font-mono text-xs bg-slate-100 px-1 rounded">America/Chicago</code>.
              </li>
            </ul>
          </div>
        </section>

        {/* 4. Functional Requirements */}
        <section id="functional" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6 scroll-mt-20">
          <h2 className="text-xl font-bold text-slate-900">4. Functional Requirements</h2>

          <div className="space-y-2">
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              4.1 Authentication &amp; Access Control
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">ID</th>
                    <th className="py-2.5 px-3 font-semibold">Requirement</th>
                    <th className="py-2.5 px-3 font-semibold">Implementation Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  <tr>
                    <td className="py-2.5 px-3 font-mono font-semibold">AUTH-1</td>
                    <td className="py-2.5 px-3 font-medium">Owner + invited viewer OAuth</td>
                    <td className="py-2.5 px-3">
                      Owner matches <code className="font-mono">ALLOWED_GOOGLE_EMAIL</code> (+ optional{" "}
                      <code className="font-mono">ALLOWED_GOOGLE_SUB</code>); invited viewers match{" "}
                      <code className="font-mono">invited_users</code> with immutable{" "}
                      <code className="font-mono">google_sub</code> pinned on first sign-in.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-mono font-semibold">AUTH-2</td>
                    <td className="py-2.5 px-3 font-medium">Dev-only bypass &amp; preview</td>
                    <td className="py-2.5 px-3">
                      <code className="font-mono">DEV_BYPASS_AUTH=&quot;true&quot;</code> requires{" "}
                      <code className="font-mono">NODE_ENV=development</code> and unset{" "}
                      <code className="font-mono">AUTH_GOOGLE_ID</code>; optional{" "}
                      <code className="font-mono">DEV_VIEW_AS=&quot;viewer&quot;</code> previews read-only mode.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-mono font-semibold">AUTH-3</td>
                    <td className="py-2.5 px-3 font-medium">Role separation &amp; privacy</td>
                    <td className="py-2.5 px-3">
                      Viewers are blocked from <code className="font-mono">/settings</code>,{" "}
                      <code className="font-mono">/plans</code>, workout
                      create/edit, Server Actions, CSV/JSON exports, Body Weight, and the Apple Health
                      tab; revoking a viewer takes effect immediately.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-mono font-semibold">AUTH-4</td>
                    <td className="py-2.5 px-3 font-medium">Safe redirects &amp; headers</td>
                    <td className="py-2.5 px-3">
                      Relative-only <code className="font-mono">callbackUrl</code>,{" "}
                      <code className="font-mono">Disallow: /</code> robots.txt, CSP, HSTS,{" "}
                      <code className="font-mono">X-Frame-Options: DENY</code>,{" "}
                      <code className="font-mono">X-Robots-Tag: noindex</code>.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
            {[
              {
                title: "4.2 Training Dashboard (/)",
                items: [
                  "Season selector with KPI cards (Run Miles, Weighted Pace, Training Hours, Cross-Training, Lifetime Totals).",
                  "Rolling 7-day & 30-day Run Totals and 6-week Mon–Sun Weekly Run Stats rail.",
                  "Monthly YoY Mileage, Annual Volume (click-to-filter), and 365-day Body Weight charts.",
                  "Active Gear wear bars (450 mi shoe target), Running PRs (5K to Marathon), and 10 Recent Workouts.",
                ],
              },
              {
                title: "4.3 Calendar (/calendar) & Log (/log)",
                items: [
                  "Mon–Sun padded monthly calendar grid with activity badges, quick-log '+' links, and Weekly Totals column.",
                  "Paginated (30/page) Training Log with activity pills (10 sport types), year, person, course, equipment, and full-text search.",
                ],
              },
              {
                title: "4.4 Workout CRUD (/workouts/*)",
                items: [
                  "Full telemetry form with live pace preview, weather tags, body weight, inline course creation, and multi-person tagging.",
                  "Structured intervals/splits (avg & max HR), strength exercises (sets/reps/weight/notes), race placements (incl. age-group min/max), and interactive GPS map + elevation profile.",
                  "Atomic saves preserving source_channel and two-step delete confirmation.",
                ],
              },
              {
                title: "4.5 Reports & Analytics (/reports)",
                items: [
                  "Report Builder: 7 date presets, multi-dimension filters, 9 group-by dimensions, 5 chart metrics, sortable drilldown table, Summary & Workouts CSV export.",
                  "Training Trends: Leap-year-aligned YoY cumulative mileage, monthly Pace vs. weighted HR & aerobic efficiency, 52-week consistency heatmap with streaks, Day-of-Week & Subtype balance.",
                  "Health & Readiness: Apple Health VO2 Max vs. run mileage, Resting HR & HRV, Sleep vs. 7.5h target, 1-Min HR Recovery & Daily Steps.",
                ],
              },
              {
                title: "4.6 Personal Route Heatmap (/map)",
                items: [
                  "Single Canvas Leaflet overlay of all GPS tracks with Activity & Year filters.",
                  "Heat Glow vs. By Activity coloring, Dark / Streets / Satellite basemaps, auto-clustered regional travel quick-jumps, and workout popups.",
                ],
              },
              {
                title: "4.7 Libraries, Shared Access & Backups",
                items: [
                  "Gear & Shoes (/equipment), Race History & Courses (/courses), and People (/people) with owner inline edit, atomic merge, and delete confirmation (read-only for viewers).",
                  "Shared Access in /settings: invite Google emails as read-only viewers, copy sign-in link, and instantly revoke/restore access.",
                  "Strava OAuth, real-time webhooks with 404 delete verification, 05:00 UTC daily cron backstop, manual-edit preservation, and clean token/webhook revoke on disconnect.",
                  "Owner-only 14-table JSON backup (including training plans, excluding OAuth tokens) and RFC-4180 formula-safe CSV export.",
                ],
              },
              {
                title: "4.8 Training Plans (/plans, Owner-Only)",
                items: [
                  "Standalone 1–6 month (4–26 week) training plan workspace with zero overlap on existing screens.",
                  "Holistic Athlete Dossier & Gemini Coaching Prompt Builder pulling recent 6-week/4w/12w/52w load, PRs, body weight trends, and Apple Health readiness paired with the schemaVersion 1 Plan JSON contract.",
                  "Zod-validated Plan JSON import (auto-strips markdown fences, field-level errors + Copy Fix Prompt, Recharts volume preview), JSON export, and Blank Plan builder.",
                  "Daily activities (Run, Bike, HIIT, Stair-Stepper, Walk, Weights, etc. scoped by distance/duration/both/open) rolling up live into Weekly Goals, with manual check-off, 1:1 logged workout linkage, Roadmap chart, and Plan Calendar.",
                ],
              },
            ].map((mod) => (
              <div
                key={mod.title}
                className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-2"
              >
                <h3 className="text-sm font-semibold text-slate-900">{mod.title}</h3>
                <ul className="list-disc list-inside space-y-1 text-xs text-slate-600 leading-relaxed">
                  {mod.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Data Model */}
        <section id="data-model" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5 scroll-mt-20">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">5. Data Model (16 PostgreSQL Tables)</h2>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 overflow-x-auto">
            <svg
              viewBox="0 0 920 420"
              className="w-full min-w-[700px] h-auto"
              role="img"
              aria-label="StrideLog PostgreSQL Entity-Relationship Diagram"
            >
              {/* Left Parents */}
              <rect x="20" y="34" width="190" height="82" rx="8" fill="#ffffff" stroke="#0ea5e9" strokeWidth="1.4" />
              <text x="115" y="56" textAnchor="middle" fontSize="11" fontWeight="700" fill="#075985">courses</text>
              <text x="115" y="74" textAnchor="middle" fontSize="9.5" fill="#475569">id (PK) · legacy_id (UK)</text>
              <text x="115" y="89" textAnchor="middle" fontSize="9.5" fill="#475569">name · surface · route_geojson</text>
              <text x="115" y="104" textAnchor="middle" fontSize="9.5" fill="#475569">default_distance_m</text>

              <rect x="20" y="138" width="190" height="82" rx="8" fill="#ffffff" stroke="#0ea5e9" strokeWidth="1.4" />
              <text x="115" y="160" textAnchor="middle" fontSize="11" fontWeight="700" fill="#075985">equipment</text>
              <text x="115" y="178" textAnchor="middle" fontSize="9.5" fill="#475569">id (PK) · strava_gear_id (UK)</text>
              <text x="115" y="193" textAnchor="middle" fontSize="9.5" fill="#475569">activity_type · name · retired</text>
              <text x="115" y="208" textAnchor="middle" fontSize="9.5" fill="#475569">initial_distance_m · price_usd</text>

              <rect x="20" y="242" width="190" height="72" rx="8" fill="#ffffff" stroke="#8b5cf6" strokeWidth="1.4" />
              <text x="115" y="264" textAnchor="middle" fontSize="11" fontWeight="700" fill="#5b21b6">people</text>
              <text x="115" y="282" textAnchor="middle" fontSize="9.5" fill="#475569">id (PK) · name</text>
              <text x="115" y="297" textAnchor="middle" fontSize="9.5" fill="#475569">normalized_name (UK) · notes</text>

              {/* Center Core Table */}
              <rect x="290" y="42" width="230" height="196" rx="10" fill="#ecfdf5" stroke="#059669" strokeWidth="2" />
              <text x="405" y="66" textAnchor="middle" fontSize="12" fontWeight="700" fill="#065f46">workouts (Core Fact)</text>
              <line x1="306" y1="76" x2="504" y2="76" stroke="#a7f3d0" strokeWidth="1" />
              <text x="405" y="95" textAnchor="middle" fontSize="9.5" fill="#064e3b">id (PK) · legacy_id (UK)</text>
              <text x="405" y="111" textAnchor="middle" fontSize="9.5" fill="#064e3b">workout_date · started_at</text>
              <text x="405" y="127" textAnchor="middle" fontSize="9.5" fill="#064e3b">activity_type · subtype</text>
              <text x="405" y="143" textAnchor="middle" fontSize="9.5" fill="#064e3b">distance_m · duration_sec</text>
              <text x="405" y="159" textAnchor="middle" fontSize="9.5" fill="#064e3b">avg_hr · max_hr · rest_hr</text>
              <text x="405" y="175" textAnchor="middle" fontSize="9.5" fill="#064e3b">effort · quality · exclude_from_pr</text>
              <text x="405" y="191" textAnchor="middle" fontSize="9.5" fill="#064e3b">course_id (FK) · equipment_id (FK)</text>
              <text x="405" y="207" textAnchor="middle" fontSize="9.5" fill="#064e3b">notes · external_url · source_channel</text>

              {/* Join table */}
              <rect x="290" y="256" width="230" height="58" rx="8" fill="#f5f3ff" stroke="#8b5cf6" strokeWidth="1.3" />
              <text x="405" y="278" textAnchor="middle" fontSize="11" fontWeight="700" fill="#5b21b6">workout_people (M:N)</text>
              <text x="405" y="296" textAnchor="middle" fontSize="9.5" fill="#6d28d9">(workout_id, person_id) PK · cascade</text>

              {/* Right Child Tables */}
              {[
                { y: 18, name: "workout_intervals (1:N)", desc: "seq_order · type · dist · dur · HR" },
                { y: 74, name: "workout_exercises (1:N)", desc: "seq_order · name · sets · reps · lbs" },
                { y: 130, name: "race_results (1:1)", desc: "field / gender / age-group place & range" },
                { y: 186, name: "body_weights (1:1 / opt)", desc: "measured_date · weight_lbs · workout_id" },
                { y: 242, name: "workout_routes (1:1)", desc: "polyline · elevations · gain_ft · bounds" },
              ].map((t) => (
                <g key={t.name}>
                  <rect x="596" y={t.y} width="304" height="44" rx="7" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.2" />
                  <text x="610" y={t.y + 18} fontSize="10.5" fontWeight="700" fill="#0f172a">{t.name}</text>
                  <text x="610" y={t.y + 34} fontSize="9.2" fill="#64748b">{t.desc}</text>
                  <line x1="520" y1={Math.min(220, Math.max(60, t.y + 22))} x2="596" y2={t.y + 22} stroke="#64748b" strokeWidth="1.2" />
                </g>
              ))}

              {/* Standalone tables */}
              <rect x="596" y="296" width="96" height="34" rx="7" fill="#fff1f2" stroke="#f43f5e" strokeWidth="1.2" />
              <text x="644" y="317" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#9f1239">daily_health</text>

              <rect x="700" y="296" width="96" height="34" rx="7" fill="#fff7ed" stroke="#f97316" strokeWidth="1.2" />
              <text x="748" y="317" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#9a3412">strava_conn</text>

              <rect x="804" y="296" width="96" height="34" rx="7" fill="#f0f9ff" stroke="#0284c7" strokeWidth="1.2" />
              <text x="852" y="317" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#075985">invited_users</text>

              {/* Left connectors */}
              <line x1="210" y1="75" x2="290" y2="115" stroke="#0284c7" strokeWidth="1.4" />
              <line x1="210" y1="179" x2="290" y2="165" stroke="#0284c7" strokeWidth="1.4" />
              <line x1="210" y1="284" x2="290" y2="284" stroke="#8b5cf6" strokeWidth="1.4" />
              <line x1="405" y1="238" x2="405" y2="256" stroke="#8b5cf6" strokeWidth="1.4" />

              {/* Training Plans Subsystem */}
              <rect x="20" y="346" width="230" height="58" rx="8" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.3" />
              <text x="135" y="368" textAnchor="middle" fontSize="11" fontWeight="700" fill="#065f46">training_plans</text>
              <text x="135" y="386" textAnchor="middle" fontSize="9.2" fill="#047857">id · title · start/end · status · rationale</text>

              <rect x="290" y="346" width="230" height="58" rx="8" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.3" />
              <text x="405" y="368" textAnchor="middle" fontSize="11" fontWeight="700" fill="#065f46">training_plan_weeks (1:N)</text>
              <text x="405" y="386" textAnchor="middle" fontSize="9.2" fill="#047857">plan_id · week_number · phase · focus</text>

              <rect x="596" y="346" width="304" height="58" rx="8" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.3" />
              <text x="748" y="368" textAnchor="middle" fontSize="11" fontWeight="700" fill="#065f46">training_plan_items (1:N)</text>
              <text x="748" y="386" textAnchor="middle" fontSize="9.2" fill="#047857">date · activity · target · status · linked_workout_id</text>

              <line x1="250" y1="375" x2="290" y2="375" stroke="#10b981" strokeWidth="1.4" />
              <line x1="520" y1="375" x2="596" y2="375" stroke="#10b981" strokeWidth="1.4" />
            </svg>
          </div>

          <details className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
            <summary className="cursor-pointer font-semibold text-slate-700 hover:text-slate-900">
              View Mermaid ER Source (erDiagram)
            </summary>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-[11px] text-emerald-300 leading-relaxed">
              {ER_MERMAID}
            </pre>
          </details>
        </section>

        {/* 6. Non-Functional Requirements */}
        <section id="nfr" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-20">
          <h2 className="text-xl font-bold text-slate-900">6. Non-Functional Requirements</h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold">Requirement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="py-2.5 px-3 font-semibold whitespace-nowrap">Hosting &amp; Cost</td>
                  <td className="py-2.5 px-3">
                    Operate within Vercel Hobby and Neon Free Tier quotas ($0/month) via pooled HTTP
                    queries, parallelized SQL batches, sargable date predicates, and skipping
                    already-synced Strava activities.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold whitespace-nowrap">Performance</td>
                  <td className="py-2.5 px-3">
                    Dashboard loads in 2 database round-trips (1 rollup + 1 parallel batch);
                    Leaflet heatmap reuses a single Canvas renderer and avoids redundant tile
                    refetches.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold whitespace-nowrap">Security</td>
                  <td className="py-2.5 px-3">
                    Owner + invited viewer Google OAuth 2.0 (with <code className="font-mono">google_sub</code>{" "}
                    pinning &amp; instant DB revocation); Edge + Node RBAC; viewer redaction of Body
                    Weight, Apple Health, and CSV/JSON exports; constant-time webhook/cron/OAuth
                    checks; Strava 404 verification before webhook deletes; parameterized SQL; CSP
                    &amp; HSTS.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold whitespace-nowrap">Data Integrity</td>
                  <td className="py-2.5 px-3">
                    Atomic PostgreSQL transactions via <code className="font-mono">runAtomicBatch()</code>{" "}
                    for multi-table writes; strict Zod validation for UUIDs, calendar dates, and
                    numeric bounds.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold whitespace-nowrap">Portability</td>
                  <td className="py-2.5 px-3">
                    14-table JSON backup (including GPS routes and training plans) and zero-dependency local PGlite
                    development parity.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 7. Constraints & Out of Scope */}
        <section id="constraints" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-20">
          <h2 className="text-xl font-bold text-slate-900">
            7. Constraints, Assumptions &amp; Out of Scope
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Constraints &amp; Assumptions</h3>
              <ul className="list-disc list-inside space-y-1 text-xs text-slate-600">
                <li>Single archive owner + invited read-only viewers; no self-signup or public URLs.</li>
                <li>Strava API v3 rate limits: 100 requests / 15 min, 1,000 requests / day.</li>
                <li>OpenStreetMap &amp; Esri public tile layers sized for personal &amp; small-circle traffic.</li>
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Out of Scope (v1.3)</h3>
              <ul className="list-disc list-inside space-y-1 text-xs text-slate-600">
                <li>Multi-tenant training logs, self-service public signup, or social feeds.</li>
                <li>Live Garmin Connect or HealthKit API sync (Apple Health is offline-imported).</li>
                <li>In-app LLM execution (v1.3 exports dossier prompts for external Gemini coaching and imports validated JSON) or native mobile apps.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* 8. Future Roadmap */}
        <section id="roadmap" className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-3 scroll-mt-20">
          <h2 className="text-xl font-bold text-slate-900">8. Future Roadmap (Phase 4 &amp; Beyond)</h2>
          <ol className="list-decimal list-inside space-y-2 text-xs sm:text-sm text-slate-700 leading-relaxed">
            <li>
              <strong>Automated Quality Gates:</strong> ESLint flat config, Vitest unit tests
              (units, polyline, dates, CSV, Strava dedupe, report filters), and Next.js{" "}
              <code className="font-mono text-xs bg-slate-100 px-1 rounded">error.tsx</code> /{" "}
              <code className="font-mono text-xs bg-slate-100 px-1 rounded">loading.tsx</code>{" "}
              boundaries.
            </li>
            <li>
              <strong>At-Rest Token Encryption &amp; Unified Migrations:</strong> Encrypt{" "}
              <code className="font-mono text-xs bg-slate-100 px-1 rounded">strava_connections</code>{" "}
              tokens with AES-256-GCM and unify schema + DDL under Drizzle Kit migrations.
            </li>
            <li>
              <strong>In-App Gemini Coaching &amp; Re-Planning:</strong> Optionally wire direct
              Gemini API calls onto the existing <code className="font-mono text-xs bg-slate-100 px-1 rounded">schemaVersion: 1</code>{" "}
              contract for in-app generation and adaptive re-planning of remaining weeks.
            </li>
            <li>
              <strong>Scalable Heatmap Delivery:</strong> Serve compressed/simplified GPS tracks as
              the archive grows beyond several thousand routes.
            </li>
            <li>
              <strong>In-App Apple Health Upload:</strong> Upload Apple Health exports directly from{" "}
              <code className="font-mono text-xs bg-slate-100 px-1 rounded">/settings</code>.
            </li>
            <li>
              <strong>Module Decomposition:</strong> Split large query and analytics components into
              domain-focused modules as reporting expands.
            </li>
          </ol>
        </section>

        <footer className="pt-2 pb-6 flex items-center justify-between text-xs text-slate-400">
          <span>StrideLog v1.3.0 · Static Product Requirements Document</span>
          <Link href="/" className="font-medium text-emerald-700 hover:underline">
            Return to Dashboard →
          </Link>
        </footer>
      </main>
    </div>
  );
}
