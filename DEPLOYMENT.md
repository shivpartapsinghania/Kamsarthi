# KaamSaathi AI — Production Deployment Runbook

## 1. Prerequisites
- Node.js 20+
- Supabase project (PostgreSQL + PostGIS + Auth + Private Storage)
- Official `.env` populated from `.env.example` (`NODE_ENV=production`, `ENABLE_DEMO_MODE=false`)

## 2. Database Migrations & Reference Seeding
Run SQL migrations in order (`001` through `005`) before starting the production server:
```bash
npm run db:migrate
npm run db:seed
```
`npm run db:seed` in production inserts public reference records and never inserts demo user accounts. Seeded news and government information are not automatically trusted: notices remain pending review and government-information entries require explicit administrator verification before being labelled verified.

## 3. Build & Start
Compile both the Vite frontend (`dist/`) and the Node.js server entrypoint (`server.js`):
```bash
npm run build
NODE_ENV=production npm start
```
In production, `server.js` validates required secrets at startup (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `PII_HASH_SALT`), refuses `ENABLE_DEMO_MODE=true`, verifies `dist/index.html` exists, and shuts down cleanly on `SIGINT` and `SIGTERM`. The production API must keep the service-role key server-side only.

## 4. External Cron Scheduling (Multi-Instance Safe)
In production, in-process `setInterval` timers are disabled so multiple replicas never duplicate work or lose schedules on restart.
Configure your platform scheduler (e.g. Cloud Scheduler, GitHub Actions cron, or pg_cron/Edge Function) to call:
- `POST /api/cron/run/job_match_evaluator` (every 10–15 min)
- `POST /api/cron/run/news_sync_service` (hourly)
- `POST /api/cron/run/db_backup_scheduler` (every 12 hours)
- Or `POST /api/cron/run-all`

Authenticate webhook requests with header:
```http
x-cron-secret: <CRON_SECRET>
x-idempotency-key: <unique-run-id>
```
Distributed locks (`public.background_job_locks`) ensure only one server instance executes a given job at a time.

## 5. Official Government RSS Feeds
Set `ENABLE_LIVE_GOVT_FEEDS=true` and optionally customize `GOVT_NEWS_FEEDS_JSON` with authorized `.gov.in` / `.nic.in` RSS or Atom feed URLs. Newly ingested items default to `pending_admin_review` until approved via the Admin Welfare Console (`POST /api/news/:id/verify`). When disabled, `/api/news` clearly reports `feedStatus: "integration_pending"`.

## 6. Database Backup & Recovery
- If `DATABASE_URL` and `pg_dump` are installed on the host/container, `BackupService.createBackup` generates a custom-format compressed archive in `BACKUP_DIR` (default `.backups/`) with a SHA-256 checksum. Restore via:
  ```bash
  pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" /path/to/archive.dump
  ```
- On managed Supabase without local `pg_dump`, use **Supabase Dashboard -> Database -> Backups (Point-in-Time Recovery)**. Hot overwrite via HTTP is intentionally disabled in production.


## 7. WebSocket Origin & Authentication
- Set `APP_URL` to the canonical public application origin (for example `https://app.example.com`).
- Add any additional trusted browser origins to `WS_ALLOWED_ORIGINS` as a comma-separated list. `WEBSITE_URL` is also accepted for compatibility.
- Browser `Origin` headers are checked against this allowlist. Configure the exact origins; do not use wildcard origins.
- WebSocket bearer tokens are sent in the authenticated `IDENTIFY` message, never in query strings, to avoid leaking credentials through URL logs and telemetry.

## 8. Reverse Proxy & Rate-Limit Notes
- `TRUST_PROXY_HOPS` defaults to `0`. Set it only to the exact number of trusted reverse-proxy hops used by your deployment so Express can derive the client IP correctly. Do not enable broad proxy trust without confirming the hosting topology; otherwise forwarded IP headers may be spoofed.
- The included in-process rate limiter now prunes expired entries and caps its memory usage. It is a single-instance fallback only. For horizontally scaled production deployments, replace it with a shared rate-limit store (for example, Redis/Upstash) before relying on global per-IP or per-account limits.
- Rate limiting should be tested behind the actual production proxy because all users may otherwise appear to share one proxy IP.
