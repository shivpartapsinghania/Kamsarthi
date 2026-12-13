# Security Policy

## Supported release

Security fixes are made against the latest version on the default branch. Please update to the latest commit before testing a suspected issue.

## Reporting a vulnerability

Do not open a public issue containing exploit details, personal data, credentials, tokens, or production URLs. Contact the repository maintainer privately through GitHub's **Report a vulnerability** feature (Security tab) when enabled. Include the affected component, impact, reproduction steps in a non-destructive test environment, and suggested mitigation if known.

## Security expectations

- Never commit `.env`, API keys, Supabase service-role keys, JWT secrets, database URLs, private uploads or backups.
- Keep Supabase Row Level Security enabled and review every policy before production.
- Treat phone OTP as proof of phone control only, not identity verification.
- Keep worker location private unless the worker explicitly consents to sharing it for a defined purpose.
- Treat AI-generated risk scores as review signals, never as proof or an automatic basis for irreversible penalties.
- Distinguish worker-recorded, employer-confirmed, disputed and externally verified payment records.
- Do not label a UPI intent, screenshot, or user acknowledgement as a verified bank settlement.
- Require human review for complaints, fraud flags, government information and welfare eligibility decisions.
