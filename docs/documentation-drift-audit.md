# Documentation Drift Audit Report (GitHub Issue #546)

## 1. Executive Summary

This audit evaluates the `Ai_Mentor` repository documentation against actual source code, package manifests, `.env.example` templates, migration scripts, and CI workflows on branch `docs/546-documentation-drift-audit`.

Overall, the recent reorganization into `docs/` (including `docs/README.md`, `docs/getting-started/`, `docs/development/`, `docs/backend/`, `docs/backendAdmin/`, `docs/frontend/`, `docs/frontendAdmin/`, and `docs/ai_service/`) is well-structured and matches the repository's package scripts for local setup (`npm run setup`, `npm run db:migrate`, `npm run dev`) and migration rules (`sequelize.sync()` is removed from `backend/server.js` startup; live server execution was not performed in this audit-only task). **Zero blocking findings** were identified; **8 confirmed drift findings** (6 medium-impact, 2 low-impact) remain:

- **0 Blocking findings:** Core installation, local database setup, and root `npm run dev` / `npm test` commands in the documentation match the repository's `package.json` scripts (not runtime-tested in this audit-only review).
- **6 Medium-impact findings:** Incomplete/contradictory AI service environment documentation (`DOC-001`), incomplete `ai_service` / `backendAdmin` test-runner documentation (`DOC-002`), inaccurate learner API auth/routes (`DOC-003`), stale `ai_service` structure/default model (`DOC-004`), omitted `.env.example` variables in `docs/getting-started/environment.md` (`DOC-005`), and stale backend/admin tech-stack & folder claims (`DOC-006`).
- **2 Low-impact findings:** A broken Markdown link in `docs/ai_service/README.md` (`DOC-007`) and POSIX-only `cp` commands in `docs/getting-started/installation.md` (`DOC-008`).

---

## 2. Audit Objective

Identify outdated, incomplete, incorrect, or ambiguous documentation claims in `Ai_Mentor` by comparing documentation files against actual repository structure, configuration, scripts, source code, and CI workflows—without modifying application code or rewriting existing documentation.

---

## 3. Audit Scope

- **Branch audited:** `docs/546-documentation-drift-audit` (clean working tree at audit start)
- **Root & onboarding docs:** `README.md`, `CONTRIBUTING.md`, `docs/README.md`, `docs/getting-started/*`, `docs/development/*`, `docs/architecture/*`
- **Service docs:** `backend/README.md`, `docs/backend/*`, `backendAdmin/README.md`, `docs/backendAdmin/*`, `frontend/README.md`, `docs/frontend/*`, `frontendAdmin/README.md`, `docs/frontendAdmin/*`, `ai_service/README.md`, `docs/ai_service/*`
- **Source-of-truth artifacts inspected:** `package.json` (root and all 4 JS services), `.github/workflows/ci.yml`, `scripts/install-dependencies.cjs`, `backend/server.js`, `backend/routes/*`, `backend/models/*`, `backend/scripts/*`, `backend/migrations/*`, `ai_service/backend/*`, `ai_service/run-tests.cjs`, and all five `.env.example` files.

_(Note: `initalSetup.md` referenced in older issue templates/prompts no longer exists in the repository; onboarding now lives under `docs/getting-started/`.)_

---

## 4. Repository Architecture Overview

The repository contains five independently runnable services coordinated by root scripts (`scripts/dev-runner.cjs`, `scripts/install-dependencies.cjs`):

| Service     | Directory             | Stack                                             | Default Port |
| ----------- | --------------------- | ------------------------------------------------- | -----------: |
| Learner Web | `frontend/`           | React 19, Vite 7, Tailwind CSS 4                  |         5173 |
| Learner API | `backend/`            | Node 24.12+, Express 5, Sequelize 6, PostgreSQL   |         5000 |
| Admin Web   | `frontendAdmin/`      | React 19, Vite 7, Tailwind CSS 4                  |         5174 |
| Admin API   | `backendAdmin/`       | Node.js, Express 5, Sequelize 6, PostgreSQL       |         5001 |
| AI Service  | `ai_service/backend/` | Python 3.11, FastAPI, Uvicorn, Gemini/Groq/FFmpeg |         8000 |

`backend/` and `backendAdmin/` share one PostgreSQL database, with schema migrations managed by Umzug (`backend/scripts/migrate.js`, `.cjs` migrations in `backend/migrations/`).

---

## 5. Documentation Inventory

| Document                                                                                  | Purpose                              | Key Areas Covered                                                        |
| ----------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------ |
| `README.md`                                                                               | Project landing page & quick start   | Prerequisites, `setup`/`db:migrate`/`db:seed`/`dev`, ports, architecture |
| `CONTRIBUTING.md`                                                                         | Contributor workflow & PR guidelines | Branching, `format:check`/`lint`/`test`, AI policy, security             |
| `docs/README.md`                                                                          | Central documentation index          | Links to app guides and architecture/development guides                  |
| `docs/getting-started/installation.md`                                                    | Full local installation guide        | Neon/Postgres setup, 5 `.env` files, `npm run setup`, health checks      |
| `docs/getting-started/environment.md`                                                     | Environment variable matrix          | Variables per service, shared config, security rules                     |
| `docs/getting-started/running-locally.md`                                                 | Root orchestration commands          | `dev`, `dev:*`, `lint`, `test`, `format`                                 |
| `docs/getting-started/troubleshooting.md`                                                 | Common error resolutions             | Env errors, DB, Redis, FFmpeg, CORS, OAuth                               |
| `docs/development/service-map.md`                                                         | Service responsibilities & ports     | Architecture map, root vs. direct commands                               |
| `docs/development/testing.md`                                                             | Verification & test prerequisites    | Root test commands, `ai_mentor_test`, `TEST_DATABASE_URL`, CI            |
| `docs/architecture/runtime-dependencies.md`                                               | Inter-service dependency map         | Mermaid topology, external tools (Postgres, Redis, FFmpeg)               |
| `docs/backend/README.md`, `architecture.md`, `api-reference.md`, `database-migrations.md` | Learner API docs                     | Folder structure, endpoints, error envelope, Umzug migrations            |
| `docs/backendAdmin/README.md`, `architecture.md`                                          | Admin API docs                       | Folder structure, ESLint/Express/Sequelize stack, auth                   |
| `docs/frontend/README.md`, `architecture.md`                                              | Learner UI docs                      | React 19 + Vite 7 architecture, admin redirect                           |
| `docs/frontendAdmin/README.md`, `architecture.md`                                         | Admin UI docs                        | Admin dashboard stack & Vite `/api` proxy                                |
| `ai_service/README.md`, `docs/ai_service/README.md`                                       | AI microservice docs                 | Structure, Python 3.11, env vars, FastAPI routes, `pytest`               |

---

## 6. Verification Methodology

1. **Static cross-referencing:** Compared claims in Markdown files against `package.json` scripts/dependencies, `.env.example` keys, `backend/server.js`, `backend/routes/*.js`, `backend/models/*.js`, `ai_service/backend/*.py`, `ai_service/run-tests.cjs`, and `.github/workflows/ci.yml`.
2. **Filesystem & route checks:** Verified file/directory existence (`Test-Path`, `Get-ChildItem`) and searched route decorators (`@router.*`, `router.get/post/delete`, `app.use`).
3. **No live server/DB mutations:** Per audit-only rules, no application code or existing docs were altered and no live database migrations were executed.

---

## 7. Summary of Findings

| Finding ID | File                                                                | Issue                                                                                                      | Severity | Evidence                                                                                                                  |
| ---------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `DOC-001`  | `docs/getting-started/environment.md`                               | Section 3.5 omits auth/CORS/RAG env vars; Section 4 says AI Service uses no Postgres                       | Medium   | `ai_service/backend/.env.example:18-96`, `ai_service/backend/main.py:42-85`, `ai_service/backend/config.py:13,53,126-178` |
| `DOC-002`  | `CONTRIBUTING.md`, `docs/development/testing.md`                    | `CONTRIBUTING.md` omits `run-tests.cjs` venv wrapper; `testing.md` omits `backendAdmin` SQLite default     | Medium   | `package.json:10`, `ai_service/run-tests.cjs:1-67`, `backendAdmin/package.json:16`                                        |
| `DOC-003`  | `docs/backend/api-reference.md`                                     | Marks `/transcript/:filename` unauthenticated, lists nonexistent `GET /api/community/`, omits route groups | Medium   | `backend/routes/aiRoutes.js:388`, `backend/routes/communityRoutes.js:38-56`, `backend/server.js:141-161`                  |
| `DOC-004`  | `ai_service/README.md`                                              | Lists nonexistent `api.py` instead of `main.py`; `GEMINI_MODEL` fallback differs from `.env.example`       | Medium   | `ai_service/backend/main.py`, `ai_service/backend/config.py:46`, `ai_service/backend/.env.example:10`                     |
| `DOC-005`  | `docs/getting-started/environment.md`                               | Sections 3.1–3.3 omit `VITE_ADMIN_APP_URL`, `AUTO_SEED`, `DB_*` (backend), and `OAUTH_*` vars              | Medium   | `frontend/.env.example:11`, `backend/.env.example:11,15,36-39,62-66,87-96`, `backendAdmin/.env.example:13,26,29-32`       |
| `DOC-006`  | `docs/backend/architecture.md`, `docs/backendAdmin/architecture.md` | Lists `bcryptjs` (uses `bcrypt`), `seeds/` (seeders live in `scripts/`), and `ESLint v9` (uses `v10`)      | Medium   | `backend/package.json:21`, `backend/models/User.js:3`, `backend/scripts/`, `backendAdmin/package.json:33`                 |
| `DOC-007`  | `docs/ai_service/README.md`                                         | Broken Markdown link syntax for Error conventions                                                          | Low      | `docs/ai_service/README.md:6`                                                                                             |
| `DOC-008`  | `docs/getting-started/installation.md`                              | Uses POSIX `cp` commands without noting Windows `cmd.exe` alternative                                      | Low      | `docs/getting-started/installation.md:47-51`                                                                              |

---

## 8. Blocking Findings

No confirmed blocking findings were identified. Static inspection confirms the primary onboarding commands (`npm run setup`, `npm run db:migrate`, `npm run dev`, and root `npm test`) match the repository's `package.json` scripts, and basic AI-service startup (`GEMINI_API_KEY`) is documented (live server startup was not executed in this audit-only task).

---

## 9. Medium-Impact Findings

### DOC-001 — Incomplete AI Service Environment Matrix & Contradictory Postgres Claim

- **Severity:** `MEDIUM IMPACT`
- **Category:** Missing environment variable explanations / Contradictory documentation
- **Documentation:** `docs/getting-started/environment.md` (Section 3.5 lines 180–205; Section 4 line 213)
- **Documented claim:** Section 3.5 lists only 10 variables (`GEMINI_API_KEY`, `GEMINI_MODEL`, `LLM_TIMEOUT_SECONDS`, `GROQ_API_KEY`, `CLOUDINARY_*`, `DID_*`), and Section 4's Shared Configuration table states `AI Service -> PostgreSQL/Neon: No`.
- **Actual implementation:**
  - **Basic AI-service startup:** `ai_service/backend/main.py:42-85` checks FFmpeg (`check_ffmpeg()`) and configures CORS via `get_cors_allowed_origins()` (`CORS_ALLOWED_ORIGINS`, defaulting to `http://localhost:5173,http://localhost:5174` in `config.py:13`). `GEMINI_API_KEY` is used for generation (already documented in Section 3.5).
  - **Protected endpoints:** `ai_service/backend/main.py:76` attaches `OAuth2Middleware` (`OAUTH_ISSUER`, `OAUTH_AUDIENCE`, `OAUTH_JWKS_URL`, `OAUTH_REQUIRED_SCOPE` in `oauth_auth.py:20-23`), and `AI_SERVICE_KEY` (`config.py:53`) is used for internal service-key validation.
  - **Optional RAG (`RAG_ENABLED=true`):** Only when `RAG_ENABLED=true` do `validate_rag_service_key()`, `db.open_database_pool()`, and `run_startup_embedding_guards()` (`main.py:44-49`) require `AI_SERVICE_KEY` and PostgreSQL (`NEON_DATABASE_URL` or `DB_*`, `.env.example:77-86`). Line 229 of `environment.md` itself notes that FastAPI requires OAuth settings even when RAG is off, and RAG requires a database connection.
- **Impact:** Does not block basic AI-service startup, but contributors enabling protected service auth or optional RAG encounter omissions and a contradiction with Section 4's `No` for PostgreSQL/Neon.
- **Recommended update:** Document `CORS_ALLOWED_ORIGINS`, `AI_SERVICE_KEY`, `OAUTH_*`, and optional `RAG_*` / `NEON_DATABASE_URL` / `DB_*` in Section 3.5 (clearly distinguishing basic startup, protected auth, and optional RAG), and update Section 4 to `"Yes (when RAG_ENABLED=true)"`.

### DOC-002 — Incomplete AI Service & Admin Test-Runner Instructions

- **Severity:** `MEDIUM IMPACT`
- **Category:** Incomplete / Outdated testing instructions
- **Documentation:** `CONTRIBUTING.md` (lines 25–28), `docs/development/testing.md` (lines 6–7)
- **Documented claim:** `CONTRIBUTING.md` instructs contributors to run `cd ai_service && python -m pytest`. `docs/development/testing.md` says to point `TEST_DATABASE_URL` at a disposable PostgreSQL database for the admin transaction and Python connectivity suites.
- **Actual implementation:** Root `package.json:10` runs `node ai_service/run-tests.cjs` (which automatically selects `ai_service/.venv` when present and falls back to global `python`), and `.github/workflows/ci.yml:346-354` supplies dummy `GEMINI_API_KEY` / `GROQ_API_KEY` / `CLOUDINARY_*` env vars. Meanwhile, `backendAdmin/package.json:16` runs `cross-env NODE_ENV=test TEST_DB_DIALECT=sqlite TEST_DB_STORAGE=:memory: node --test` by default (in-memory SQLite; `TEST_DATABASE_URL` is only needed for `npm run test:postgres-rollback`). Note: `python -m pytest` works if `pytest` is installed in the active Python environment (`pytest 8.3.4` is available globally in this workspace), whereas contributors relying solely on `ai_service/.venv` (created by `npm run setup:ai`) need either the `.venv` interpreter or `node ai_service/run-tests.cjs`.
- **Impact:** Contributors may bypass the `run-tests.cjs` venv wrapper or unnecessarily configure `TEST_DATABASE_URL` for `backendAdmin`'s default `npm test` run.
- **Recommended update:** Update `CONTRIBUTING.md` to reference `node ai_service/run-tests.cjs` (or `ai_service/.venv`) and clarify in `docs/development/testing.md` that `backendAdmin`'s default `npm test` uses in-memory SQLite.

### DOC-003 — Learner API Reference Auth & Route Drift

- **Severity:** `MEDIUM IMPACT`
- **Category:** Incorrect API documentation / Missing API documentation
- **Documentation:** `docs/backend/api-reference.md` (lines 38–58)
- **Documented claim:** Lists `GET /api/ai/transcript/:filename` with `Auth: —` (unauthenticated), lists `GET /api/community/` for listing posts, and documents only 7 mounted route groups (`/api/auth`, `/api/users`, `/api/courses`, `/api/ai`, `/api/community`, `/api/analytics`, `/api/sidebar`).
- **Actual implementation:** `backend/routes/aiRoutes.js:388` protects `/transcript/:filename` with `protect`. `backend/routes/communityRoutes.js:38-56` exposes `/reports`, `/courses`, `/course-posts`, `/course/:courseId`, and `/global` (no `GET /`). Additionally, `backend/server.js:141-161` mounts 10 further route groups not covered in `docs/backend/api-reference.md` (`/api/flashcards`, `/api/quiz`, `/api/notifications`, `/api/certificate`, `/api/preferences`, `/api/contactus`, `/api/course-reports`, `/api/chat`, `/api/assistant`, `/api/calendar`, plus `/api/payment`, `/api/payment/razorpay`, `/api/stripe`, `/api/admin`, `/api/docs`, `/health`).
- **Impact:** Developers testing `/api/ai/transcript/:filename` or `GET /api/community/` from `api-reference.md` hit unexpected 401/404 responses, and other mounted learner route groups lack reference entries.
- **Recommended update:** Mark `/api/ai/transcript/:filename` as authenticated (`✅`), replace `GET /api/community/` with the actual community routes, and add reference sections for the remaining mounted route groups.

### DOC-004 — AI Service Structure (`api.py` vs. `main.py`) & Model Default Drift

- **Severity:** `MEDIUM IMPACT`
- **Category:** Incorrect folder or file references / Inconsistent configuration
- **Documentation:** `ai_service/README.md` (lines 25, 108)
- **Documented claim:** Lists `api.py` in `ai_service/backend/` and omits `main.py`, `db.py`, `oauth_auth.py`, `requirements-dev.txt`, `api/`, `services/`, and `rag/`. Also states `GEMINI_MODEL` defaults to `gemini-2.5-flash`.
- **Actual implementation:** `ai_service/backend/main.py` is the FastAPI entry point (`api.py` does not exist). In `ai_service/backend/config.py:46`, the code fallback default when `GEMINI_MODEL` is unset is `gemini-2.5-flash`, whereas `ai_service/backend/.env.example:10` explicitly configures `GEMINI_MODEL=gemini-3.8-flash`.
- **Impact:** Contributors searching for `api.py` cannot locate FastAPI app initialization, and environments copied from `.env.example` override the documented `gemini-2.5-flash` fallback with `gemini-3.8-flash`.
- **Recommended update:** Replace `api.py` with `main.py` (and list `db.py`, `oauth_auth.py`, `api/`, `services/`, `rag/`) and clarify/align the `GEMINI_MODEL` fallback (`config.py`) vs. `.env.example` value.

### DOC-005 — Omitted `.env.example` Variables in Environment Matrix

- **Severity:** `MEDIUM IMPACT`
- **Category:** Missing environment variable explanations
- **Documentation:** `docs/getting-started/environment.md` (Sections 3.1–3.3)
- **Actual implementation:**
  - **Setup / feature-required variables omitted:**
    - `frontend/.env.example:11`: `VITE_ADMIN_APP_URL=http://localhost:5174` (needed for learner-to-admin redirect; missing from Section 3.2).
    - `backend/.env.example:36-39,62-66`: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (required when using local PostgreSQL without `NEON_DATABASE_URL`) and `OAUTH_TOKEN_URL`, `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_SCOPE` (for OAuth2 AI-service auth; missing from Section 3.1).
    - `backendAdmin/.env.example:29-32`: `OAUTH_TOKEN_URL`, `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_SCOPE` (missing from Section 3.3).
  - **Optional / tuning variables omitted:**
    - `backend/.env.example:11,15,87-96`: `TRUST_PROXY_HOPS`, `AUTO_SEED`, and `AUTH_*_RATE_LIMIT_*`.
    - `backendAdmin/.env.example:13,26`: `AUTO_SEED` and `SUMMARY_SERVICE_TIMEOUT_MS`.
- **Recommended update:** Prioritize adding the setup/feature-required variables (`VITE_ADMIN_APP_URL`, `DB_*`, `OAUTH_*`) to Sections 3.1–3.3, and group optional tuning variables (`AUTO_SEED`, `TRUST_PROXY_HOPS`, `SUMMARY_SERVICE_TIMEOUT_MS`, `AUTH_*_RATE_LIMIT_*`) separately.

### DOC-006 — Stale Backend/Admin Tech Stack & Folder Descriptions

- **Severity:** `MEDIUM IMPACT`
- **Category:** Incorrect dependency requirements / Incorrect folder references
- **Documentation:** `docs/backend/architecture.md` (lines 64, 88), `docs/backendAdmin/architecture.md` (line 66)
- **Actual implementation:**
  - `backend/package.json:21` and `backend/models/User.js:3` use `bcrypt` (`^6.0.0`), not `bcryptjs`.
  - `backend/seeds/` does not exist; seed scripts (`seedCourses.js`, `seedSuperAdmin.js`, `seedUser.js`) reside in `backend/scripts/`, while `backend/migrations/` and `backend/tests/` are separate directories omitted from the folder tree.
  - `backendAdmin/package.json:33` uses `eslint: ^10.17.0` (v10), not ESLint v9.
- **Recommended update:** Update `bcryptjs` -> `bcrypt`, remove `seeds/` (noting that seed scripts live in `scripts/`), add `migrations/` and `tests/` to the `backend/` folder tree, and update `ESLint v9` -> `ESLint v10`.

---

## 10. Low-Impact Findings

### DOC-007 — Broken Markdown Link Escaping in `docs/ai_service/README.md`

- **Severity:** `LOW IMPACT`
- **Location:** `docs/ai_service/README.md:6`
- **Detail:** `- \- \[Error conventions](error-conventions.md)` has stray backslashes, rendering raw brackets instead of a link.

### DOC-008 — POSIX-Only `cp` Commands in Installation Guide

- **Severity:** `LOW IMPACT`
- **Location:** `docs/getting-started/installation.md:47-51`
- **Detail:** Uses `cp` without noting Windows `cmd.exe` (`copy` / `Copy-Item`), though Git Bash and PowerShell support `cp`.

---

## 11. Documentation Gaps & Areas Requiring Clarification

1. **`GEMINI_MODEL` intended default (`gemini-2.5-flash` vs. `gemini-3.8-flash`):** Maintainers should confirm whether `ai_service/backend/.env.example` (`gemini-3.8-flash`) or `ai_service/backend/config.py` (`gemini-2.5-flash`) reflects the intended default.
2. **Legacy `initalSetup.md`:** Issue #546 mentions `initalSetup.md`, which has already been removed and replaced by `docs/getting-started/installation.md` on this branch.

---

## 12. Recommended Documentation Updates

| Priority | Documentation File                                                  | Recommended Update                                                                                                     | Reason                                                                         |
| -------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| P1       | `docs/getting-started/environment.md`                               | Add `AI_SERVICE_KEY`, `OAUTH_*`, `RAG_*`, `DB_*`, `VITE_ADMIN_APP_URL`, `AUTO_SEED`; update Section 4 AI/Postgres cell | Clarifies protected/RAG and missing `.env.example` vars (`DOC-001`, `DOC-005`) |
| P1       | `CONTRIBUTING.md`, `docs/development/testing.md`                    | Reference `node ai_service/run-tests.cjs` and clarify `backendAdmin` SQLite default                                    | Removes test-runner confusion (`DOC-002`)                                      |
| P1       | `docs/backend/api-reference.md`                                     | Fix `/transcript/:filename` auth, fix `/api/community/` routes, add missing route groups                               | Aligns API docs with `backend/routes/` (`DOC-003`)                             |
| P1       | `ai_service/README.md`                                              | Replace `api.py` with `main.py`, update tree, clarify `GEMINI_MODEL` fallback vs. `.env.example`                       | Aligns AI docs with `ai_service/backend/` (`DOC-004`)                          |
| P1       | `docs/backend/architecture.md`, `docs/backendAdmin/architecture.md` | Fix `bcrypt`, remove `seeds/` (seeders live in `scripts/`), add `migrations/` & `tests/`, update `ESLint v10`          | Removes stale stack/folder claims (`DOC-006`)                                  |
| P2       | `docs/ai_service/README.md`, `docs/getting-started/installation.md` | Fix escaped link (`DOC-007`) and note Windows `copy` alternative (`DOC-008`)                                           | Improves clarity and rendering (`DOC-007`, `DOC-008`)                          |

---

## 13. Cross-Document Inconsistencies

- `docs/getting-started/environment.md` line 213 says AI Service uses PostgreSQL/Neon **No**, while line 229 of the same file says _"RAG also needs a database connection."_
- `ai_service/README.md:108` documents `GEMINI_MODEL` default as `gemini-2.5-flash` (matching `config.py`), while `ai_service/backend/.env.example:10` sets `GEMINI_MODEL=gemini-3.8-flash`.

---

## 14. Verification Limitations

- All findings are backed by direct inspection of source files, package manifests, `.env.example` files, and `.github/workflows/ci.yml`.
- Runtime startup (`npm run dev`), live Neon/Postgres migrations, and `npm run smoke` were not executed because this is an audit-only task and no `.env` secrets were read or configured.

---

## 15. Final Audit Conclusion

GitHub Issue #546 is ready for maintainer triage: the core onboarding path (`README.md` + `docs/getting-started/installation.md` + `docs/backend/database-migrations.md`) accurately reflects the root scripts and migration workflow, with **0 blocking findings** and **8 confirmed drift items** (`DOC-001` through `DOC-008`) identifying the exact updates needed to bring the documentation set into full alignment with the codebase.
