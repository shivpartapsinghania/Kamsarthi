# Contributing

Thanks for helping improve KaamSaathi AI.

## Before opening a pull request

1. Create a focused branch from the latest default branch.
2. Keep changes scoped and preserve existing working workflows.
3. Never add secrets, personal worker data, real identity documents, database dumps or private uploads.
4. Add or update tests for behavior and security changes.
5. Run the checks below and describe any check that could not be run.

```bash
bun install --frozen-lockfile
bun run lint
bun run test:all
bun run build
```

## Pull request checklist

- [ ] The change has a clear user or operational benefit.
- [ ] Loading, empty, error and success states are handled.
- [ ] Authorization and ownership checks are enforced server-side.
- [ ] User-controlled content is validated and safely rendered.
- [ ] No unverified claims, fake jobs, fake payments or fake government approvals are introduced.
- [ ] Relevant tests and documentation are updated.
