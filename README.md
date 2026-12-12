# StrideLog — Personal Exercise Archive

A private, ad-free Next.js + PostgreSQL web application built to replace RunningAhead, backed by your 2008–present training archive and secured behind single-user Google OAuth 2.0.

## Stack
- **Framework**: Next.js 15 (App Router, TypeScript, Tailwind CSS v4)
- **Database**: PostgreSQL via Drizzle ORM
  - **Production**: Neon Serverless PostgreSQL (`DATABASE_URL`)
  - **Local Dev**: Embedded local PostgreSQL via PGlite (`.data/pglite`) — zero Docker/Postgres install needed
- **Authentication**: Auth.js v5 (Google OAuth 2.0) + strict `ALLOWED_GOOGLE_EMAIL` allowlist & optional `ALLOWED_GOOGLE_SUB` pinning

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Initialize local PostgreSQL schema
npm run db:migrate

# 3. Import RunningAhead XML export (idempotent — safe to re-run with newer exports)
npm run import:xml

# 4. Verify row counts & exact shoe/bike mileage totals
npm run verify:xml

# 5. Start development server
npm run dev
```

Open `http://localhost:3000`. In local development with `DEV_BYPASS_AUTH="true"` in `.env.local` (and no `AUTH_GOOGLE_ID`), you can explore immediately; in production (`NODE_ENV=production`), dev bypass is unconditionally disabled and Google OAuth is strictly enforced.

## Publishing to Vercel + Neon ($0/month)

1. **Create a Neon PostgreSQL database** at https://neon.tech and copy your pooled connection string (`DATABASE_URL`).
2. **Create a Google OAuth 2.0 Client** in Google Cloud Console:
   - APIs & Services → OAuth consent screen → **External** → **Testing** → add **only your Gmail address** under Test Users.
   - Credentials → Create OAuth Client ID → **Web application**.
   - Authorized redirect URI: `https://<your-domain>/api/auth/callback/google`.
3. **Migrate & import your data into Neon**:
   ```bash
   DATABASE_URL="postgresql://..." npm run db:migrate
   DATABASE_URL="postgresql://..." npm run import:xml
   DATABASE_URL="postgresql://..." npm run verify:xml
   ```
4. **Deploy to Vercel** (connect a private GitHub repo — `*.xml`, `.data/`, and `.env.local` are gitignored) and configure these Environment Variables:
   - `DATABASE_URL`
   - `AUTH_SECRET` (`openssl rand -base64 32`)
   - `AUTH_GOOGLE_ID`
   - `AUTH_GOOGLE_SECRET`
   - `ALLOWED_GOOGLE_EMAIL`
   - `ALLOWED_GOOGLE_SUB` *(optional — pin after first sign-in)*

## Automatic Strava Sync (Optional)

1. Go to https://www.strava.com/settings/api and create a personal API application:
   - Set **Authorization Callback Domain** to `localhost` (for local testing) or your Vercel domain (for production).
2. Add these environment variables (in `.env.local` and/or Vercel):
   - `STRAVA_CLIENT_ID`
   - `STRAVA_CLIENT_SECRET`
   - `STRAVA_WEBHOOK_VERIFY_TOKEN` (any random secret string)
   - `CRON_SECRET` *(optional — secures the daily 05:00 UTC backstop cron in `vercel.json`)*
3. Open `/settings` in StrideLog and click **Connect Strava Account**.
   - Click **Sync Now** anytime to pull activities after your cutoff date (defaults to your latest imported workout date to avoid duplicating RunningAhead history).
   - Once deployed on HTTPS (Vercel), click **Enable Real-Time Webhook** in `/settings` so Strava pushes new/updated/deleted workouts to `/api/strava/webhook` automatically.
