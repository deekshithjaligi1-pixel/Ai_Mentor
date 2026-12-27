# Verification

Run from the repository root after [installation](../getting-started/installation.md).

- `npm run format:check` checks formatting. `npm run lint` runs four ESLint suites.
- `npm test` runs backend, learner UI, admin UI, admin API, Python and development script tests. Use a dedicated local PostgreSQL database named `ai_mentor_test` with user `test_user` and password `test_password` on loopback. Set `TEST_DB_PORT` for a nonstandard port. Never provide production credentials.
- Point `TEST_DATABASE_URL` at a disposable PostgreSQL database for the admin transaction and Python connectivity suites. Without it these integration cases are skipped.
- `npm run build` builds both Vite clients. Supply each app's Vite environment as for local startup. `npm run verify` runs formatting, lint, tests, builds and the shell harness.
- With the actual stack running, `npm run smoke` checks readiness, public and authenticated route behavior, and frontend assets. Exit 1 means failure and 2 indicates warnings. Follow up with learner and admin logins and a test course. For AI verify an authenticated chunk-text request, generation and polling, transcript and playback, and provider failure behavior. Keep payment and provider tests in sandboxes.

CI additionally checks committed secrets with Gitleaks, tests shell scripts on Linux and Windows, and runs Reviewdog on pull requests. See [contributing](../../CONTRIBUTING.md) for review and scanner procedures.
