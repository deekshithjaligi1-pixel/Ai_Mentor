# Local development

Run root commands from the repository root.

| Command                      | Purpose                                                            |
| ---------------------------- | ------------------------------------------------------------------ |
| `npm run setup`              | Install and validate all Node/React and AI dependencies            |
| `npm run setup:ai`           | Create/reuse and validate only the AI environment                  |
| `npm run dev`                | Start or reuse User, Admin, and AI services                        |
| `npm run dev:ai`             | Start or reuse only the AI service                                 |
| `npm run dev:user`           | Start the user API and learner web application                     |
| `npm run dev:admin`          | Start the admin API and admin web application                      |
| `npm run dev:backend`        | Start only the user API                                            |
| `npm run dev:frontend`       | Start only the learner web application after checking the user API |
| `npm run dev:backend-admin`  | Start only the admin API                                           |
| `npm run dev:frontend-admin` | Start only the admin web application after checking the admin API  |
| `npm run lint`               | Run ESLint across all four JavaScript services                     |
| `npm test`                   | Run the repository's service test commands                         |
| `npm run format`             | Format supported repository files with the pinned Prettier version |
| `npm run format:check`       | Check formatting without modifying files                           |

Use `npm run dev` for the whole stack. The runner waits for each Node API to return 200 with a ready status on `/health/ready` before starting the matching web client. The Python root checks service liveness. Use `npm run smoke` in a separate shell. Ctrl+C stops child processes started by the runner.

For port conflicts export `BACKEND_PORT`, `ADMIN_API_PORT`, `FRONTEND_PORT`, `ADMIN_WEB_PORT` or `AI_SERVICE_PORT` in the launch shell. Keep the same overrides for smoke checks. For a custom external deployment set the corresponding URLs documented in [the smoke script](../../scripts/smoke-test.sh). Vite proxies relative API requests during development. Production web hosting must route `/api` to the matching API.

See [runtime dependencies](../architecture/runtime-dependencies.md).
