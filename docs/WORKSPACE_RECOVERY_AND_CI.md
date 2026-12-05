# Workspace Recovery and Local Verification

## Recovering an unavailable AI Studio applet workspace

An error such as `Timed out waiting for applet file system condition` or `directory / does not exist` indicates that the workspace filesystem/session did not initialize. It is not a compiler result.

1. Preserve unsaved work if the interface offers an export or save option.
2. Reload the AI Studio project and retry the workspace.
3. Confirm the repository root with `pwd` and `ls -la`.
4. If the session remains broken, create a fresh workspace from the existing GitHub repository and the intended repair branch.
5. Do not delete the repository, reset `main`, or run destructive cleanup to fix a missing workspace mount.

## Local verification

Requirements: Node.js 22 and Bun compatible with the committed `bun.lock`.

```bash
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun run test
bun run build
```

For browser smoke checks, start the production server in one terminal:

```bash
bun run start
```

In another terminal:

```bash
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 bun run test:e2e
```

The script installs a pinned Playwright package and Chromium. On Linux workstations, install any missing Chromium system dependencies if Playwright reports them.

## Browser smoke coverage

The Playwright smoke test navigates to:

- `/`
- `/appointments`
- `/doctors`
- `/insurance`
- `/patient-portal`
- `/portal/login`

It fails on HTTP error responses, empty rendered bodies and uncaught page errors. It is not a substitute for authenticated patient/doctor/reception/accountant role tests, full booking concurrency tests, Storage policy tests or real-provider integration tests.
