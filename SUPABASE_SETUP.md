# KaamSaathi AI — Supabase & Production Setup Guide

This guide covers configuring **Supabase PostgreSQL (PostGIS + RLS)**, **Supabase Auth (Email/Password + Optional Phone OTP)**, **Supabase Private Storage**, and **Production Environment Variables** for KaamSaathi AI.

---

## 1. Create Your Supabase Project

1. Sign in to [Supabase](https://supabase.com/dashboard) and create a new project.
2. Collect the following credentials from **Project Settings -> API** and **Project Settings -> Database**:
   - `SUPABASE_URL` / `VITE_SUPABASE_URL` (Project URL)
   - `SUPABASE_ANON_KEY` / `VITE_SUPABASE_ANON_KEY` (`anon` public key — safe for browser use with RLS)
   - `SUPABASE_SERVICE_ROLE_KEY` (**server-only**, NEVER prefix with `VITE_` or expose to the browser)
   - `SUPABASE_JWT_SECRET` (JWT Secret from Project Settings -> API)
   - `DATABASE_URL` (PostgreSQL connection URI)

---

## 2. Run Database Migrations & RLS Policies

Migrations live in `/supabase/migrations/`:
- `001_initial_schema.sql`: All 20 normalized tables, enums, PostGIS geometry columns, and GIST/GIN/B-Tree indexes (`users.auth_user_id` maps securely to Supabase `auth.uid()`).
- `002_rls_policies.sql`: `public.current_app_user_id()` and `public.current_app_user_role()` `SECURITY DEFINER` helpers + strict Row Level Security across all tables.
- `003_transactions.sql`: Atomic PL/pgSQL RPCs (`apply_to_job_tx`, `record_diary_payment_tx`, `search_nearby_jobs`).
- `004_scheduler_rss_and_financial_hardening.sql`: Distributed scheduler locks & execution history (`background_job_locks`, `background_job_executions`), RSS sync runs & news verification (`feed_sync_runs`, `news_articles`), payment idempotency & overpayment checks (`record_diary_payment_tx`), `confirm_work_diary_tx`, and composite listing indexes.
- `005_security_and_content_integrity.sql`: Removes custom-GUC identity fallbacks, restricts privileged transaction RPC execution to trusted server roles, pins privileged function search paths, and withdraws seeded content that was not independently verified.

### Option A — Automated CLI Migration Runner (Recommended)
Ensure `DATABASE_URL` is set in `.env`, then run:
```bash
npm run db:migrate
```

### Option B — Supabase SQL Editor
Open **SQL Editor** in your Supabase Dashboard and execute the five files in numerical order:
1. `/supabase/migrations/001_initial_schema.sql`
2. `/supabase/migrations/002_rls_policies.sql`
3. `/supabase/migrations/003_transactions.sql`
4. `/supabase/migrations/004_scheduler_rss_and_financial_hardening.sql`
5. `/supabase/migrations/005_security_and_content_integrity.sql`

### Seed Public Reference Government Schemes & Content
Once tables exist, populate official central/state schemes, circulars, news, and learning resources:
```bash
npm run db:seed
```
*(In production, `npm run db:seed` seeds public reference content and never creates demo user accounts. Seeded news stays pending review; seeded government-information claims are not labelled verified until an administrator independently checks the official notice.)*

---

## 3. Configure Supabase Storage (Private Document Vault)

1. In Supabase Dashboard -> **Storage**, create a **Private** bucket named `documents` (Public = OFF).
2. Add Storage RLS policies so users can only access objects inside their own `<app_user_id>/...` folder (or via server-issued 60-second signed URLs generated after `checkDocumentAccess` authorization):
   ```sql
   CREATE POLICY "Users manage own folder in documents"
   ON storage.objects FOR ALL TO authenticated
   USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = public.current_app_user_id())
   WITH CHECK (bucket_id = 'documents' AND (storage.foldername(name))[1] = public.current_app_user_id());
   ```

---

## 4. Configure Authentication & Optional SMS OTP

### Email & Password Auth (Active Immediately with Supabase Auth)
1. In Supabase Dashboard -> **Authentication -> Providers -> Email**, verify Email Auth is enabled.
2. Users can register and sign in using `/api/auth/signup` and `/api/auth/login`.

### Mobile Phone OTP (Twilio / MSG91 via Supabase Phone Auth)
KaamSaathi AI never generates or returns fake/demo OTP codes.
- When `OTP_PROVIDER=none` (default), `/api/auth/send-otp` honestly returns HTTP `503` (`status: otp_setup_pending`).
- To enable real SMS OTP delivery:
  1. In Supabase Dashboard -> **Authentication -> Providers -> Phone**, enable **Phone** and configure your Twilio or MSG91 SMS credentials.
  2. Set `OTP_PROVIDER=supabase_phone` in `.env`.

### Granting Admin / Welfare Officer Access
New sign-ups always default to `'worker'` (or `'employer'`). Admin privileges can only be elevated directly in PostgreSQL:
```sql
UPDATE public.users SET role = 'admin' WHERE email = 'welfare.officer@yourdomain.gov.in';
```

---

## 5. Production Environment Variables Checklist

Copy `.env.example` to `.env` and fill in required values:

| Variable | Scope | Required in Production | Purpose |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Server | `production` | Enforces fail-fast secret checks & disables dev personas |
| `SUPABASE_URL` | Server | Yes | Supabase project REST/Auth endpoint |
| `SUPABASE_ANON_KEY` | Server | Yes | Creates user-scoped RLS Supabase clients (`req.userClient`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server Only | Yes | Server admin operations (never exposed to browser) |
| `SUPABASE_JWT_SECRET` | Server Only | Recommended | Local/fast HS256 JWT signature verification |
| `DATABASE_URL` | Server Only | Yes (if direct PG) | Direct `pg.Pool` connection & SQL migrations |
| `JWT_SECRET` | Server Only | Yes (min 32 chars) | Server session token signing & verification |
| `PII_HASH_SALT` | Server Only | Yes (min 32 chars) | Privacy-preserving HMAC-SHA256 duplicate/Aadhaar/phone hashing |
| `OTP_PROVIDER` | Server | Optional (`none` / `supabase_phone`) | Controls real SMS OTP provider vs honest `503` setup-pending |
| `ENABLE_DEMO_MODE` | Server | Must be `false` | Strictly rejected if `true` in production |
| `CRON_SECRET` | Server Only | Recommended | Timing-safe shared secret (`x-cron-secret`) for `/api/cron/run/:jobId` webhooks |
| `ENABLE_LIVE_GOVT_FEEDS` | Server | Optional (`false`/`true`) | Enables authorized `.gov.in` RSS/Atom XML fetching |
| `GOVT_NEWS_FEEDS_JSON` | Server | Optional | JSON array of `{ key, name, url, state, category, isOfficialPib }` RSS feeds |
| `BACKUP_DIR` | Server Only | Optional | Output folder for `pg_dump` archives or local dev JSON snapshots |
| `GEMINI_API_KEY` | Server Only | Optional | Server-side KaamSaathi Dost & Scam AI Scanner |
| `YOUTUBE_API_KEY` | Server Only | Optional | Server-side YouTube Data API v3 educational video metadata lookup |
| `VITE_SUPABASE_URL` | Browser | Recommended | Client-side Supabase Auth initialization |
| `VITE_SUPABASE_ANON_KEY` | Browser | Recommended | Client-side public anon key (strictly RLS-protected) |
| `VITE_GOOGLE_MAPS_API_KEY` | Browser | Optional | Interactive Google Maps job radar |

---

## 6. Verification & Automated Security Tests

Run the automated TypeScript build, lint check, and live HTTP + WebSocket API security test suite:

```bash
npm run lint
npm run build
npm run test:security
```

`npm run test:security` spins up live Express + WebSocket server instances and verifies:
1. Unauthenticated access to private routes is rejected (`401`).
2. Forged JWTs & raw user ID bearer tokens are rejected (`401`).
3. Workers cannot read/update another worker's Work Diary (`403 RLS_VIOLATION`).
4. Employers cannot read/update another employer's applicants (`403 RLS_VIOLATION`).
5. Workers cannot invoke Admin or Employer endpoints (`403 ROLE_FORBIDDEN`).
6. Unauthorized document downloads & complaint evidence access are blocked (`403 RLS_VIOLATION`).
7. WebSocket raw-ID claims and user impersonation are blocked (`4401` / `4403`).
8. OTP endpoint returns honest `503` (never `123456`) and `/api/auth/switch-user` is locked when `ENABLE_DEMO_MODE=false`.
9. Sensitive auth endpoints enforce HTTP `429` rate limits.
10. Written records survive persistent store reload / fresh server instances.
11. Multi-instance consistency across concurrent server instances (`serverA` -> `serverB`).
12. Financial validation, overpayment rejection, payment idempotency (`409`), and employer confirmation RBAC (`PATCH /api/diary/:id/confirm`).
13. Official RSS/Atom XML parsing, domain allowlist validation, deduplication, and `integration_pending` status without fabricated news.
14. External cron webhook authentication (`401`/`403` vs valid `x-cron-secret`) and distributed execution logging.
