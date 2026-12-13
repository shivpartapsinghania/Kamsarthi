# KaamSaathi AI — Audit & Change Log

## Scope of this update

This update is a first hardening milestone based on source inspection of the supplied ZIP. It does not claim a live deployment or a fully production-ready state.

## Changes made

1. Added `supabase/migrations/005_security_and_content_integrity.sql`.
   - Removes caller-controlled custom PostgreSQL settings as a source of Supabase RLS identity; identity and role now resolve only through `auth.uid()`.
   - Pins privileged function search paths to trusted schemas and restricts the `SECURITY DEFINER` job-application and payment/confirmation RPCs to trusted database roles (`service_role` and `postgres`), rather than exposing them to `PUBLIC`, `anon`, or `authenticated` PostgREST callers.
   - Keeps the nearby-job lookup available as a read-only function.
   - Downgrades seeded news and government-information records until an administrator verifies their underlying claims, withdraws two known demo video records, and marks the known YouTube-as-government-source record for correction.
2. Updated the base schema helper definitions to match the JWT-only identity behavior.
3. Removed YouTube domains from the government/institutional source allowlist and require HTTPS for accepted sources.
4. Added server-side allowlist validation before an admin can publish a learning resource.
5. Changed seeded news to `pending_admin_review` by default rather than silently treating missing verification status as verified.
6. Removed the unrelated sample YouTube video IDs from the two seeded learning records and prevented empty-link records from appearing as playable lessons.
7. Updated the Government Information Centre with explicit verification-pending notices and eligibility disclaimers. Updated Learning & News so pending news does not display a PIB Official/Verified badge or an unreviewed source link; learning links are described as external resources, not automatically as videos.
8. Removed silent ₹750/day and 8-hour defaults from new Work Diary entries; actual agreed wage and actual hours must be entered before online or offline submission.
9. Made private document uploads fail closed in production when Supabase Storage is unavailable (no ephemeral local-disk fallback), added orphan-object cleanup if metadata persistence fails, and hardened local-vault path containment.
10. Added a source-verification regression test for YouTube, HTTP, an approved HTTPS government domain, and a lookalike domain.

11. Updated Supabase and deployment documentation for migration 005 and corrected the stated PII salt minimum.

## Important deployment note

Apply Supabase migrations in order, including `005_security_and_content_integrity.sql`, before deploying this build. Review the migration against the actual Supabase roles and schema in a staging project first. Do not paste service-role keys or database passwords into chat or commit them to Git.

## Verification limitations

The ZIP did not contain `node_modules`. Dependency installation timed out in this environment, so the TypeScript compiler, Vite production build, backend test suite, and security test suite could not yet be run. No live Supabase project or API credentials were available for integration testing. These checks remain required before production release.


## Follow-up hardening milestone

12. Bounded the in-process rate-limit bucket map, opportunistically pruned expired entries, and made the limiter fail closed with HTTP 503 if its bounded capacity is exhausted rather than allowing unbounded memory growth.
13. Added an explicit `TRUST_PROXY_HOPS` setting (default `0`) and applied it only when configured, avoiding the unsafe blanket `trust proxy = true` pattern.
14. Documented that the in-process limiter is not a distributed/global limiter and must be replaced with a shared store for horizontally scaled production.

## Follow-up verification

- `tsc --noEmit` was attempted using the globally available TypeScript compiler but stopped before project checking because installed package type declarations are absent (`vite/client` and `vite-plugin-pwa/client`).
- `npm install --ignore-scripts --no-audit --no-fund --prefer-offline` timed out in this environment. No complete build or automated test result is claimed.

## Product-integrity follow-up

15. Removed the undocumented ₹700/₹600 minimum-wage fallback from job-alert matching. If a worker has not configured a minimum wage, matching no longer silently filters jobs by an invented amount; the notification rationale now says the wage should be compared before applying.
16. Added a backend regression test for the no-minimum-wage case. The test is included but could not be executed because project dependencies could not be installed in this environment.

## Government feed and publication-integrity milestone

17. Hardened official RSS/Atom ingestion against server-side request forgery: every initial and redirected URL must remain HTTPS and on the official-source allowlist; embedded URL credentials are rejected; DNS results are checked for non-public/special-use IP addresses; redirects are manual and limited to three hops.
18. Added feed response controls: 8-second request timeout, accepted XML/feed content types, and a strict 1 MB streaming response limit (including when `Content-Length` is absent).
19. Admin verification now refuses to activate a government information item whose source URL is not an approved HTTPS source. Corrections require an audit note and reject invalid dates or unapproved source URLs.
20. New government information records must provide a valid source publication date. The system no longer substitutes the current date and presents it as the publication date.
21. Added backend regression cases for insecure/lookalike government URLs and RSS entries linking to non-official domains.

## Verification for this milestone

- Node.js syntax validation passed for every `.ts` file under `src/server` using `node --experimental-strip-types --check`.
- Full TypeScript/Vite build and executable backend/security suites remain unverified because project dependencies are not installed in this environment. No live DNS/feed, Supabase, or API integration test was performed.
22. Hardened `GOVT_NEWS_FEEDS_JSON` parsing: malformed entries are rejected, field types/lengths and categories are validated, URLs must be HTTPS without embedded credentials, oversized configuration is ignored, and at most ten feeds are accepted.


## Additional WebSocket hardening (December 2026)

- WebSocket server now caps incoming message payloads at 16 KiB and disables per-message compression to reduce memory/CPU amplification.
- Browser WebSocket origins are checked against the configured application origin (`APP_URL`) and optional `WEBSITE_URL`.
- Per-IP connections are bounded to 20 and per-user connections to 5; connection counters are released on close/error.
- Added security integration coverage for rejected browser origins and oversized WebSocket messages.
- Verification in this environment: Node's TypeScript syntax parser and ZIP integrity checks. Full integration execution still requires installing the project's dependencies and a configured test database; it is not represented as passed.


## Test workflow completion

- Added a CLI runner for the existing backend test suite (`npm run test:backend`).
- Added `npm run test:all` to execute backend tests followed by API/security integration tests. The tests are now directly runnable instead of requiring the admin-only HTTP test endpoint.
- These scripts are wired but were not executed here because dependency installation timed out; do not treat them as passing until run in an environment with installed dependencies and the required test database.

## Git-ready packaging and WebSocket hardening — 2026-12-13

### Changes
- Replaced the starter-template README with a KaamSaathi AI project README covering product modules, technology, local setup, quality checks, deployment boundaries and safe Git upload steps.
- Added GitHub Actions CI for locked dependency installation, TypeScript checking, backend tests, security API tests and production build.
- Added `SECURITY.md` and `CONTRIBUTING.md` with worker-data, credential, verification and contribution safeguards.
- Added `.nvmrc` and Node.js engine requirement (Node 22+); renamed package metadata from `react-example` to `kaamsaathi-ai` and aligned the Bun workspace name.
- Updated browser metadata to use the product tagline and worker-first description.
- Added `.gmp_cache`, coverage and deployment cache paths to `.gitignore`.
- WebSocket browser origins now fail closed when an Origin is not in the explicit allowlist. Additional origins can be configured through `WS_ALLOWED_ORIGINS` / `WEBSITE_URL`.
- Removed WebSocket bearer-token query-string authentication; tokens are accepted through the authenticated `IDENTIFY` message to reduce credential leakage through URLs and logs.

### Verification
- TypeScript/TSX syntax transpilation: 60 files parsed, 0 syntax diagnostics.
- Node.js server TypeScript syntax checks: passed.
- Full dependency installation: unavailable in this environment (npm install timed out; no local `node_modules`).
- Full `tsc`, Vite production build, backend tests, security API tests and live Supabase/provider checks: not executed here. GitHub Actions is configured to run the project checks after the repository is pushed.

### Remaining external setup (not code defects)
- A real Supabase project with migrations, Auth, RLS and private Storage configured.
- Production secrets in the hosting provider's secret manager; never commit them.
- A real OTP/SMS provider if phone OTP is required.
- Gemini and Google Maps keys if those optional integrations are enabled.
- Correct public application origin(s), HTTPS, trusted proxy hops, external cron, backups and monitoring.
- A successful CI run and staging acceptance test before production launch.
