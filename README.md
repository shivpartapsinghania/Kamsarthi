<div align="center">
  <img src="public/logo-horizontal.svg" alt="KaamSaathi AI" width="320" />
  <h1>KaamSaathi AI</h1>
  <p><strong>Find Work. Track Earnings. Build a Better Future.</strong></p>
  <p>An employment and worker-welfare platform designed for India's informal and skilled workforce.</p>
</div>

## What the platform includes

- **Worker experience:** profile, nearby job discovery, applications, notifications, work diary and wage records.
- **Employer experience:** employer profile, job posting, applicant review and hiring workflows.
- **Worker support:** multilingual KaamSaathi Dost, AI guidance, learning resources and government information centre.
- **Trust and safety:** complaints, evidence records, appeals, risk flags for human review and admin investigation tools.
- **Platform foundation:** React + TypeScript + Vite, Express API, Supabase/PostgreSQL, optional Gemini and Google Maps integrations, PWA support and background jobs.

> **Product integrity:** Demo/sample listings must remain clearly labelled. AI risk scores are review signals, not proof. OTP confirms control of a phone number, not legal identity. A payment acknowledgement is not proof of bank settlement. Government information must retain its official source and review status.

## Technology

- Frontend: React 19, TypeScript, Vite, Tailwind CSS 4
- Backend: Node.js 22+, Express, WebSocket
- Data/auth: Supabase (PostgreSQL, Auth, private Storage); optional direct `DATABASE_URL`
- AI: Google Gemini API (optional; server-side key only)
- Maps: Google Maps (optional browser key)

## Run locally

### 1. Requirements

- Node.js 22 LTS (or a compatible current Node 22 release)
- Bun (recommended because the repository includes `bun.lock`)
- A Supabase project for persistent multi-user workflows

### 2. Install and configure

```bash
bun install --frozen-lockfile
cp .env.example .env
```

Fill only the integrations you intend to use. Never commit `.env` or paste secrets into source files. `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are server-only secrets. `VITE_*` values are public browser configuration and must never contain secrets.

### 3. Start development

```bash
bun run dev
```

The Express server hosts the Vite development middleware. Open the local URL printed in the terminal (default port `3000`).

### 4. Database setup

Follow [SUPABASE_SETUP.md](SUPABASE_SETUP.md). Apply migrations `001` through `005` in order, configure Supabase Auth and private Storage, then run:

```bash
bun run db:migrate
bun run db:seed
```

Do not run production migrations against an unbacked-up database. Production seeding does not create demo user accounts.

## Quality checks

```bash
bun run lint
bun run test:backend
bun run test:security
bun run test:all
bun run build
```

The CI workflow runs dependency installation, TypeScript checks, backend/security tests and the production build on pushes and pull requests. A green CI run is required before deployment.

## Production deployment

Read [DEPLOYMENT.md](DEPLOYMENT.md) and [SUPABASE_SETUP.md](SUPABASE_SETUP.md) before deploying. The production server fails closed when required Supabase and cryptographic secrets are missing. Configure HTTPS, trusted proxy hops, external cron, backups, storage policies, monitoring and a shared rate-limit store for horizontally scaled deployments.

## GitHub upload

```bash
git init
git add .
git status
git commit -m "Initial KaamSaathi AI platform"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

Review `git status` before pushing and confirm that `.env`, database backups, uploads and local development data are not staged.

## Current integration boundaries

The repository contains the application code and integration points; it does not include your private Supabase project, production credentials, paid API quotas, verified government-feed subscriptions, SMS/OTP provider account, or deployment environment. Those must be configured and tested in your own accounts. Features requiring an unconfigured provider should report setup-pending rather than simulate a successful real-world action.

## Security

Please do not report vulnerabilities publicly. See [SECURITY.md](SECURITY.md) for responsible disclosure guidance.
