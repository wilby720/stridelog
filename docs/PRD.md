# Product Requirements Document (PRD): StrideLog

| Field | Value |
| :--- | :--- |
| **Product Name** | StrideLog — Personal Exercise Archive |
| **Version** | 1.3.0 |
| **Document Status** | Baseline / Production Specification |
| **Target Deployment** | Vercel (Hobby / Free Tier) + Neon Serverless PostgreSQL (Free Tier) |
| **Default Timezone** | Central Time (`America/Chicago`, configurable via `APP_TIMEZONE`) |
| **Repository** | `wilby720/stridelog` |

---

## 1. Executive Summary & Product Vision

**StrideLog** is a private, ad-free, single-owner multi-sport training log and longitudinal fitness analytics platform built to replace legacy running log services (specifically RunningAhead). It consolidates nearly two decades of historical workouts (2008–present), automated GPS activity sync from Strava, and daily physiological recovery telemetry from Apple Health into an owner-controlled PostgreSQL database with zero vendor lock-in.

### Core Product Principles
1. **Complete Data Ownership:** Every workout, split, shoe, course, race placement, body weight, GPS polyline, and health metric resides in standard PostgreSQL and is downloadable at any time as JSON or CSV.
2. **Privacy by Default & Scoped Sharing:** Owned by a single verified Google account (`ALLOWED_GOOGLE_EMAIL` + optional `ALLOWED_GOOGLE_SUB` pinning) with optional invite-only read-only viewer accounts (`invited_users`). Viewers are strictly blocked from mutations, settings, exports, Body Weight, and Apple Health telemetry, and search-engine indexing is disabled globally.
3. **Zero-Cost Cloud Operation:** Architected to stay comfortably within Vercel and Neon Free Tier limits (HTTP-only stateless queries with atomic batch writes so Neon compute scales to zero cleanly when idle).
4. **Preserve Human Curation:** Automated Strava ingestion enriches the log with new sessions and telemetry while preserving manual edits (subtypes, notes, perceived effort, gear assignments, and custom splits).

---

## 2. Target Audience & User Personas

StrideLog serves two clearly separated roles (self-signup and multi-tenant logs remain out of scope):

- **Primary Persona — The Data-Conscious Endurance Athlete (Owner):**
  - Logs running, cycling, swimming, walking, strength, HIIT, stair-stepper, and elliptical sessions alongside body weight and Apple Health recovery signals.
  - Tracks shoe wear toward retirement thresholds (450 miles), compares season-over-season mileage, analyzes pace-to-heart-rate aerobic efficiency, and wants to preserve a multi-decade RunningAhead archive without ads, subscriptions, or platform shutdown risk.
  - Expects automatic sync from Strava immediately after finishing a workout, with full manual editing control afterward.
- **Secondary Persona — Invited Read-Only Viewer (Coach / Partner / Friend):**
  - Signs in with an invited Google account via a shared sign-in link and browses training volume, calendar, workouts, routes, gear, courses, people, and Report Builder / Training Trends in read-only mode.
  - Never sees private health/weight telemetry (Body Weight, Apple Health tab), never has access to CSV/JSON exports, and cannot create, edit, or delete data.

---

## 3. System Architecture

The application runs as a unified Next.js 15 App Router deployment on Vercel, combining Server Components, Server Actions, and Route Handlers behind an Auth.js middleware gate. Production traffic communicates with Neon Serverless PostgreSQL over pooled HTTPS (`drizzle-orm/neon-http`) using single-round-trip transactional `.batch()` calls for multi-table mutations; local development runs seamlessly against an embedded PGlite database (`.data/pglite`) with zero external database setup.

```mermaid
flowchart TB
    subgraph Client["Owner Browser (Desktop & Mobile)"]
        UI["Next.js App Router UI\n(React 19, Tailwind CSS, Recharts)"]
        Maps["Interactive GPS Maps\n(Leaflet Canvas + Route Views)"]
    end

    subgraph ExternalServices["External Services & Data Sources"]
        Google["Google OAuth 2.0\n(Identity Provider)"]
        StravaAPI["Strava API v3 & OAuth\n(Activities, Laps, Gear, Polylines)"]
        StravaHook["Strava Push Webhooks\n(create / update / delete)"]
        TileServers["Map Tile Providers\n(OpenStreetMap & Esri Imagery)"]
        LocalExports["Historical Archives\n(RunningAhead XML, Strava CSV,\nApple Health Telemetry)"]
    end

    subgraph Vercel["Vercel Serverless Hosting (Next.js 15)"]
        MW["Edge Middleware (auth.config.ts)\n(JWT Role Check + Owner-Only Path Gate)"]
        RSC["Server Components & Pages\n(/, /plans, /calendar, /log, /reports,\n/map, /equipment, /courses,\n/people, /settings, /workouts)"]
        Actions["Server Actions (actions.ts,\nplans/actions.ts)\n(Zod Validation + Atomic Writes)"]
        ExportAPI["Export Route Handlers\n(/api/export, /api/reports/export)"]
        StravaAPIH["Strava Route Handlers\n(/api/strava/connect, /callback,\n/webhook, /cron)"]
        VercelCron["Vercel Daily Cron\n(05:00 UTC Backstop)"]
    end

    subgraph DataLayer["Data & Persistence Layer (Drizzle ORM)"]
        DBRouter["DB Abstraction (src/db/index.ts)\n(Queries + runAtomicBatch)"]
        Neon[("Neon Serverless PostgreSQL\n(Production — Pooled HTTP\nwith Scale-to-Zero)")]
        PGlite[("Local PGlite\n(.data/pglite — Local Dev)")]
        CLIScripts["CLI Migration & Import Scripts\n(scripts/migrate, import-runningahead,\nreconcile-strava-export, verify-import)"]
    end

    UI <-->|"HTTPS (SSR + RSC + Actions)"| MW
    Maps -->|"Map Tiles (HTTPS)"| TileServers
    MW -->|"Unauthenticated -> /signin"| Google
    MW --> RSC
    MW --> Actions
    MW --> ExportAPI
    MW --> StravaAPIH

    StravaHook -->|"POST Event (owner_id +\nsubscription_id check)"| StravaAPIH
    VercelCron -->|"GET + Bearer CRON_SECRET"| StravaAPIH
    StravaAPIH <-->|"OAuth / Activity / Lap /\nGear / 404 Delete Verify"| StravaAPI

    RSC --> DBRouter
    Actions --> DBRouter
    ExportAPI --> DBRouter
    StravaAPIH --> DBRouter

    DBRouter -->|"Prod (DATABASE_URL)"| Neon
    DBRouter -->|"Dev (Unset URL)"| PGlite

    LocalExports -->|"One-time / Idempotent CLI"| CLIScripts
    CLIScripts --> DBRouter
```

### Key Architectural Decisions
- **Defense-in-Depth RBAC & Edge/Node Auth Split:** Edge middleware (`src/middleware.ts` + `src/auth.config.ts`) verifies JWT role (`owner` | `viewer`) and blocks viewers from owner-only paths (`/settings`, `/plans`, `/plans/*`, `/workouts/new`, `/workouts/*/edit`, `/api/export`, `/api/reports/export`, `/api/strava/*`) with zero DB calls. Node-side `src/auth.ts` verifies `invited_users` and pins `google_sub` on first sign-in, while request-memoized (`React.cache`) guards (`requireViewer()`, `requireOwner()`, `requireOwnerAction()`) enforce instant DB-backed revocation and strip private fields before rendering.
- **Stateless HTTP + Atomic Batches on Neon:** Production queries use `@neondatabase/serverless` over HTTP with `runAtomicBatch()` wrapping multi-table mutations in a single PostgreSQL `BEGIN…COMMIT` batch request. This avoids persistent WebSocket/TCP pools that prevent Neon Free Tier from scaling to zero while still guaranteeing full transactional atomicity.
- **Timezone Consistency:** All server-side date boundaries ("today", YTD cutoffs, rolling 7d/30d windows, Mon–Sun calendar weeks, and default form dates) resolve through `src/lib/dates.ts` using `APP_TIMEZONE` (`America/Chicago`), eliminating UTC midnight drift for evening workouts.

---

## 4. Functional Requirements

### 4.1 Authentication & Access Control
| ID | Requirement | Implementation Notes |
| :--- | :--- | :--- |
| **AUTH-1** | Owner + invited viewer Google OAuth 2.0. | Owner email must match `ALLOWED_GOOGLE_EMAIL` (+ optional `ALLOWED_GOOGLE_SUB`). Invited viewers must match an active/invited row in `invited_users`, with their immutable `google_sub` pinned on first sign-in. |
| **AUTH-2** | Safe local development bypass. | `DEV_BYPASS_AUTH="true"` is strictly ignored unless `NODE_ENV === "development"` **and** `AUTH_GOOGLE_ID` is unset. Optional `DEV_VIEW_AS="viewer"` previews read-only mode locally. |
| **AUTH-3** | Role separation & viewer privacy. | Viewers cannot access `/settings`, `/plans`, workout create/edit routes, Server Actions, `/api/export`, `/api/reports/export`, `/api/strava/*`, Body Weight data, or the `/reports?tab=health` Apple Health tab. Revoking a viewer in `/settings` blocks them on their very next request. |
| **AUTH-4** | Safe post-login redirects & HTTP hardening. | `callbackUrl` on `/signin` is restricted to same-origin relative paths (`^\/(?!\/)`). `robots.ts` disallows all crawlers; `next.config.ts` enforces `X-Robots-Tag: noindex, nofollow, noarchive`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, HSTS, and CSP. |

### 4.2 Training Dashboard (`/`)
- **Season Selector & KPIs:** Year selector across all years in the archive; displays selected-year Run Miles, Run Count, Weighted Average Pace, Total Training Time (hours), Cross-Training summary (bike miles, weights, swims, rides), and Lifetime Running/Cycling totals.
- **Rolling & Weekly Run Summaries:**
  - Rolling **Last 7 Days** and **Last 30 Days** run counts, distance, duration, and weighted pace (Central time).
  - **Weekly Run Stats** table covering the last 6 Mon–Sun calendar weeks with relative volume bars and drilldown links to `/calendar`.
- **Interactive Charts (`src/components/DashboardCharts.tsx`):**
  - Monthly Running Mileage comparing selected year vs. prior year (with pace tooltips).
  - All-Time Annual Running Volume bar chart (click any year bar to switch season).
  - Trailing 365-day Body Weight trend line chart.
- **Active Gear, PRs & Recent Activity:**
  - Active shoes & bikes with progress bars (450 mi shoe wear target with amber ≥300 mi / rose ≥400 mi warnings).
  - Running Personal Records across standard race distances (**5K, 10K, 10 Mile, Half Marathon, Marathon**) respecting `exclude_from_pr`.
  - 10 most recent workouts with direct links to workout detail pages.

### 4.3 Calendar (`/calendar`) & Training Log (`/log`)
- **Monthly Calendar (`/calendar`):** RunningAhead-inspired Mon–Sun padded month grid displaying color-coded activity cards per day, quick-log `+` links pre-filled with the clicked date, Prev/Today/Next navigation, and a right-hand **Week Total** rail (run miles, bike miles, total duration, workout count).
- **Training Log (`/log`):** Paginated (30 rows/page) searchable workout table supporting simultaneous filters for:
  - Activity Type (`Run`, `Bike`, `Swim`, `Walk`, `Weights`, `Stair-Stepper`, `Elliptical`, `HIIT`, `Other`, `Health`)
  - Year, Course, Equipment, Tagged Person, and full-text `ILIKE` search across notes, subtypes, courses, gear, interval group names, and companion names.

### 4.4 Workout Management (`/workouts/new`, `/workouts/[id]`, `/workouts/[id]/edit`)
- **Supported Metrics:** Date, Activity Type, Subtype (activity-specific + custom preservation), Distance & Unit (`mi`, `km`, `yd`, `m`), Duration (`H:MM:SS`, `MM:SS`, or decimal minutes), live calculated Pace/Speed (`/mi`, `mph`, `/100yd`), Avg/Max/Rest HR, Effort (1–10), Quality (1–10), Exclude from PR flag, Temperature (°F), Weather Conditions, Course (select existing or create inline with case-insensitive deduplication), Equipment, Body Weight (lbs), Exercised With companions (multi-tag with autocomplete & quick-add chips), Notes, and validated `http(s)://` External Link.
- **Structured Sub-Records:**
  - **Intervals / Splits:** Ordered splits (`Interval`, `Recovery`, `Rest`) with distance, unit, duration, avg HR, max HR, notes, and an interval group label.
  - **Strength Exercises:** Ordered exercises with sets, reps, weight (lbs), and notes (auto-shown for `Weights`/`HIIT` or when present).
  - **Race Results:** Overall, Gender, and Age Group placement/field sizes plus Age Group Min/Max age bounds.
  - **GPS Route & Elevation Profile (`src/components/WorkoutRouteMap.tsx`):** Interactive Leaflet map with Start/Finish markers, Streets/Minimal/Satellite basemaps, elevation gain badge, and interactive Recharts elevation area chart.
- **Safety & Atomicity:** All creates/updates commit atomically via `runAtomicBatch()`, preserve original `source_channel`, and require two-step inline confirmation before deletion.

### 4.5 Reports & Analytics (`/reports`)
Three tabbed analytical modules backed by URL-addressable state:
1. **Report Builder (`?tab=builder`):**
   - Quick presets (e.g., *YTD Weekly Running*, *Top Courses 12m*, *By Person All-Time*).
   - Filters: Date presets (`30d`, `90d`, `ytd`, `12m`, `last_year`, `all`, `custom` range), Activity, Subtype, Course, Gear, Person.
   - 9 Grouping dimensions: `week` (Mon–Sun), `month`, `year`, `dow`, `activity`, `subtype`, `course`, `equipment`, `person`.
   - 5 Chart metrics: `miles`, `hours`, `workouts`, `pace` (inverted Y-axis for running), `hr` (duration-weighted).
   - Deduplicated KPI summary strip, sortable breakdown table with drilldown links to `/log` or `/calendar`, client-side **Summary CSV**, and server-generated **Workouts CSV** (`/api/reports/export`).
2. **Training Trends (`?tab=trends`):**
   - **Cumulative Year-over-Year Mileage:** Compares selected year against prior 2 years and all-time peak year with leap-year-aligned calendar days and YoY delta badge.
   - **Pace vs. Heart Rate Efficiency:** Monthly dual-axis chart showing weighted pace, duration-weighted HR, and aerobic efficiency (meters per heartbeat) over `12m`, `24m`, or `all`.
   - **Consistency Heatmap:** Trailing 52-week or full-year Mon–Sun calendar grid with active days, avg days/week, active weeks, and current/longest streak KPIs.
   - **Day-of-Week Volume & Subtype Balance** for the selected season.
3. **Health & Readiness (`?tab=health`):**
   - Apple Health daily telemetry KPIs (latest + 30-day averages + peak VO2 Max) and weekly/monthly charts over `90d`, `12m`, `24m`, or `all`:
     - VO2 Max overlaid with Run Miles (including run-only weeks).
     - Resting HR & HRV (SDNN).
     - Nightly Sleep Duration vs. 7.5h target line.
     - 1-Minute Heart Rate Recovery & Daily Steps.

### 4.6 Personal Route Heatmap (`/map`)
- Renders all stored GPS tracks simultaneously onto a single shared Leaflet Canvas renderer (`src/components/PersonalHeatmap.tsx`).
- Supports filtering by Activity Type and Year, **Heat Glow** vs. **By Activity** coloring, Dark / Streets / Satellite basemaps, automatic geographic region clustering (~0.6° cells) for 1-click travel jumps, live mileage/climb counters, and clickable route popups linking directly to `/workouts/[id]`.

### 4.7 Libraries: Gear & Shoes (`/equipment`), Courses & Races (`/courses`), People (`/people`)
- **Gear & Shoes (`/equipment`):** Active and Retired tabs; add, inline edit (`make`, `model`, `serial`, `purchaseDate`, `priceUsd`, `size`, `initialMiles`, `notes`), and retire/reactivate gear; displays total miles (`initial_distance_m + logged`), 450 mi wear progress bar, cost per mile, and last-used date.
- **Courses & Races (`/courses`):** Chronological Race History table (activity-aware pace formatting and overall/age-group placements) paired with a searchable Course Library supporting All/Unused tabs, GPS badges, and inline Add, Edit, Merge (preserving metadata and reassigning workouts atomically), and Delete.
- **People (`/people`):** Normalized training companion cards showing workout count, shared miles/time, activity badges, date span, and inline Add, Edit, Merge (re-linking `workout_people` and combining notes atomically), and Delete.

### 4.8 Integrations, Backups & Settings (`/settings`)
- **Shared Access — Invited Read-Only Viewers (`/settings`, Owner-only):**
  - Invite Google accounts by email (+ optional label), copy the `/signin` link to share manually ($0/mo, no external email service), view status (`invited`, `active`, `revoked`, Google ID pinned badge, last-seen date), and revoke, restore, or remove access with immediate enforcement.
- **Strava Automatic Sync:**
  - OAuth 2.0 connection (`/api/strava/connect` → `/api/strava/callback`) requesting `read,activity:read_all,profile:read_all`.
  - Configurable `sync_after_date` cutoff (defaults to latest existing workout date on initial connect) to prevent re-importing historical RunningAhead sessions.
  - **Real-time Webhooks (`/api/strava/webhook`):** Processes Strava `create`, `update`, and verified `delete` events asynchronously via Next.js `after()` within Strava's 2-second response SLA.
  - **Daily Cron Backstop (`/api/strava/cron`):** Runs daily at `05:00 UTC` via `vercel.json` to catch any missed webhook deliveries.
  - **Manual Sync & Rate-Limit Protection:** Batch-skips already-imported `strava:*` IDs, monitors `X-RateLimit-Usage`, and applies 12 s request timeouts.
  - **Gear Auto-Linking:** Matches Strava gear by stored `strava_gear_id`, exact case-insensitive name, or unique active substring match; supports manual `strava_gear_id` override per active item.
  - **Clean Disconnect:** Revokes Strava OAuth token and deletes the registered push webhook subscription before clearing `strava_connections`.
- **Full Data Export (`/api/export`):**
  - **Full JSON Backup (`?format=json`):** Exports all 14 user data tables (`courses`, `equipment`, `people`, `workout_people`, `workouts`, `workout_intervals`, `workout_exercises`, `race_results`, `body_weights`, `workout_routes`, `daily_health_metrics`, `training_plans`, `training_plan_weeks`, `training_plan_items`) while excluding `strava_connections` credentials.
  - **Workouts CSV (`?format=csv`):** RFC-4180 escaped CSV with spreadsheet formula-injection neutralization.
- **CLI Archive Ingestion (`scripts/`):**
  - `db:migrate` (applies DDL & legacy companions migration), `import:xml` (idempotent RunningAhead XML importer), `verify:xml` (row count & shoe mileage reconciliation), and `reconcile-strava-export.ts` (dry-run / `--apply` historical Strava CSV reconciliation).

### 4.9 Training Plans (`/plans`, `/plans/new`, `/plans/[id]`, Owner-Only)
Standalone owner-only multi-month (4–26 week / 1–6 month) training plan system with zero overlap on existing screens:
- **Plan Hub (`/plans`):** Active Plan hero card (current week phase, today's scheduled sessions, live weekly goal progress bars, overall completion %) alongside Draft, Completed, and Archived plans with status management and two-step delete confirmation.
- **Holistic Athlete Dossier & Gemini Coaching Prompt Builder (`/plans/new`):** Compiles a structured baseline from PostgreSQL (last 6 calendar weeks + 4w/12w/52w activity load, running PRs & peak annual volume, `body_weights` 30d/90d/365d trends, and `daily_health_metrics` VO2 Max, RHR, HRV, Sleep, HRR, and Steps) combined with owner goals/constraints and StrideLog's canonical `schemaVersion: 1` Plan JSON contract into a copyable/downloadable `.md` prompt for external coaching in Gemini.
- **Validated Plan JSON Import & Export:** Paste or upload `schemaVersion: 1` JSON (auto-strips markdown code fences), validates via Zod with field-level diagnostics and a 1-click "Copy Fix Message for Gemini" helper, previews weekly volume progression in Recharts before committing atomically via `runAtomicBatch()`, and supports exporting any stored plan back to canonical JSON. Also includes a Blank Plan scaffold builder.
- **Plan Workspace (`/plans/[id]`):**
  - **Weekly Execution:** Mon–Sun daily activity cards (supporting `Run`, `Bike`, `HIIT`, `Stair-Stepper`, `Walk`, `Weights`, `Elliptical`, `Swim`, `Mobility`, `Rest`, `Other` scoped by `distance`, `duration`, `distance_and_duration`, or `open` target) that automatically roll up into live per-activity **Weekly Goals** progress bars. Supports manual check-off (`planned` | `completed` | `partial` | `skipped`), **1:1 linkage to logged workouts** (suggesting workouts within ±2 days or across the plan window and displaying actual distance/duration/pace/HR inline), and full inline editing/rescheduling across days and weeks.
  - **Multi-Week Roadmap:** Recharts progression chart (Planned vs. Completed/Actual Timed Hours, Run Miles, and Sessions across all 4–26 weeks) plus a week-by-week summary table.
  - **Plan Calendar:** Plan-scoped month grid showing daily sessions and completion states with click-to-jump week navigation.

---

## 5. Data Model

All entities are modeled in PostgreSQL via Drizzle ORM (`src/db/schema.ts`):

```mermaid
erDiagram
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

    workouts {
        uuid id PK
        text legacy_id UK
        date workout_date
        timestamptz started_at
        text activity_type
        text subtype
        double distance_m
        double duration_sec
        int avg_hr
        int max_hr
        smallint effort
        smallint quality
        bool exclude_from_pr
        text source_channel
    }
    courses {
        uuid id PK
        text legacy_id UK
        text name
        text surface
        double default_distance_m
        jsonb route_geojson
    }
    equipment {
        uuid id PK
        text legacy_id UK
        text activity_type
        text name
        double initial_distance_m
        bool retired
        text strava_gear_id UK
    }
    people {
        uuid id PK
        text name
        text normalized_name UK
        text notes
    }
    workout_routes {
        uuid workout_id PK
        text polyline
        jsonb elevations
        double elevation_gain_ft
        int point_count
    }
    daily_health_metrics {
        date metric_date PK
        double vo2_max
        int resting_hr
        double hrv_sdnn_ms
        double sleep_hours
        int hr_recovery_1min
        int steps
    }
    strava_connections {
        text athlete_id PK
        text access_token
        text refresh_token
        timestamptz expires_at
        date sync_after_date
        text webhook_subscription_id
    }
    invited_users {
        uuid id PK
        text email UK
        text name
        text role
        text google_sub UK
        text status
        timestamptz invited_at
        timestamptz last_seen_at
        timestamptz revoked_at
    }
    training_plans {
        uuid id PK
        text title
        text goal_summary
        date start_date
        date end_date
        text status
        text coach_rationale
        jsonb athlete_context_json
    }
    training_plan_weeks {
        uuid id PK
        uuid plan_id FK
        int week_number
        date week_start_date
        text phase
        text focus_note
    }
    training_plan_items {
        uuid id PK
        uuid plan_id FK
        uuid week_id FK
        date scheduled_date
        text activity_type
        text title
        text target_mode
        double target_distance_m
        double target_duration_sec
        text status
        uuid linked_workout_id FK
    }
```

---

## 6. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Hosting & Cost** | Operate within Vercel Hobby and Neon Free Tier quotas ($0/month). Minimize Neon compute active time and egress via pooled HTTP connections, parallelized SQL batches, sargable date predicates, and skipping unchanged Strava activities. |
| **Performance** | Dashboard (`/`) loads in 2 database round-trips (1 rollup + 1 parallel batch). Map interactions reuse a single Leaflet Canvas layer and avoid redundant tile refetches. |
| **Security** | Owner + invited viewer Google OAuth 2.0 (`ALLOWED_GOOGLE_EMAIL`/`ALLOWED_GOOGLE_SUB` + `invited_users` with `google_sub` pinning & instant revocation); Edge + Node RBAC separation; viewer redaction of Body Weight, Apple Health, and CSV/JSON exports; timing-safe webhook/cron/OAuth state checks; verified Strava `404` before webhook deletes; parameterized SQL everywhere; `http(s):` URL sanitization; CSV formula neutralization; strict CSP & HSTS headers. |
| **Data Integrity** | Multi-table mutations (workout save, people merge, course merge, lap replacement) execute atomically inside PostgreSQL transactions. Calendar dates, UUIDs, and numeric ranges are validated via Zod before reaching Postgres. |
| **Portability & Recovery** | Full JSON backup covers all 14 training/health/route/plan tables; local development runs identically on embedded PGlite with zero external dependencies. |
| **Browser & Responsive Support** | Responsive desktop sidebar and mobile topbar layout; light-theme-consistent styling immune to OS dark-mode contrast regressions. |

---

## 7. Constraints, Assumptions & Out of Scope

### Constraints & Assumptions
- **Single Archive Owner + Invited Viewers:** Only the owner writes data; viewers are invited read-only accounts with no self-signup or public sharing URLs.
- **External API Limits:** Strava API v3 enforces 100 requests per 15 minutes and 1,000 requests per day; sync logic must budget calls conservatively.
- **Map Tiles:** OpenStreetMap and Esri World Imagery public tile endpoints are suitable for private personal + small-circle viewer volume; commercial tile hosting would be required for broad public traffic.

### Out of Scope (v1.3)
- Multi-tenant training logs (multiple independent athletes logging workouts) or self-service public signup.
- Direct Garmin Connect or Apple HealthKit live API sync (Apple Health is currently populated via offline import into `daily_health_metrics`).
- In-app LLM / Gemini API execution (v1.3 uses external Gemini coaching with holistic dossier prompt export and validated JSON import), social kudos/comments, or native mobile apps.

---

## 8. Future Roadmap (Phase 4 & Beyond)

1. **Automated Quality Gates:** Add ESLint flat configuration (`eslint.config.mjs`), Vitest unit test suite (units, polyline, dates, CSV, Strava dedupe, report filters, plan JSON validation), and Next.js `error.tsx` / `loading.tsx` boundaries.
2. **At-Rest Token Encryption & Schema Automation:** Encrypt `strava_connections` OAuth tokens with AES-256-GCM at the application layer and unify `schema.ts` + `ddl.ts` under Drizzle Kit migrations.
3. **In-App Gemini Plan Generation & Mid-Plan Re-Planning:** Optionally wire direct Gemini API calls (`@google/genai`) onto the existing `schemaVersion: 1` plan contract for in-app generation and adaptive re-planning of remaining weeks.
4. **Scalable Heatmap Loading:** Serve `/map` polylines from a compressed/paginated endpoint or store simplified heatmap polylines as the archive grows past several thousand GPS tracks.
5. **Apple Health Upload UI:** Allow uploading Apple Health XML/CSV exports directly from `/settings` rather than running an offline script.
6. **Module Decomposition:** Split large query/UI modules (`reports.ts`, `queries.ts`, `ReportBuilder.tsx`, `WorkoutForm.tsx`) into smaller domain-focused files as analytics expand.
