# Contributor service map

## Contributor service map and responsibilities

AI Mentor is organized as five cooperating runtime services sharing one PostgreSQL database and coordinated through root development scripts.

```text
Ai_Mentor/
├── frontend/        Learner Web Application     React 19 + Vite 7 + Tailwind 4      :5173
├── backend/         User API & AI Gateway        Express 5 + Sequelize 6 + Postgres  :5000
├── frontendAdmin/   Administrator Web Portal     React 19 + Vite 7 + Tailwind 4      :5174
├── backendAdmin/    Administrator API            Express 5 + Sequelize 6 + Postgres  :5001
└── ai_service/      AI Video & Lesson Service    FastAPI + Gemini + TTS + FFmpeg     :8000
```

`backend` and `backendAdmin` share the **same PostgreSQL database**. The User API (`backend`) acts as the application-facing bridge and security boundary to the Python `ai_service`.

### 1. `frontend/` — Learner Web Application

- **Directory**: `frontend/`
- **Local URL**: [http://localhost:5173](http://localhost:5173)
- **Primary Tech**: React 19, Vite 7, Tailwind CSS 4, React Router DOM v7, Axios, Lucide React, Recharts, i18next
- **Responsibilities & Intent**:
  - The primary student-facing learning portal.
  - User authentication with email/password and Firebase Google OAuth sign-in.
  - Course discovery catalog, course previews, and checkout (Stripe and Razorpay integration).
  - Learning workspace (`/learning/:id`) with video player, subtitle toggling, and real-time transcript synchronization.
  - Learner analytics dashboard (`/analytics`) featuring course progress, completion breakdown donut charts, and task calendar.
  - Community discussion boards, bookmarks, watched-video history, and profile settings.
  - Automatically redirects authenticated administrators to the `frontendAdmin` portal.

### 2. `backend/` — User API and AI Gateway

- **Directory**: `backend/`
- **Local URL**: [http://localhost:5000](http://localhost:5000) (`http://localhost:5000/health` for health status)
- **Primary Tech**: Node.js, Express 5, Sequelize 6, PostgreSQL, JWT, BullMQ, Redis, Zod, Firebase Admin
- **Responsibilities & Intent**:
  - Core REST API serving the learner application.
  - Learner authentication, JWT issuance, password reset workflows, and user profile management.
  - Course catalog queries, module metadata, and student enrollment records.
  - Payment authorization and webhook listeners for Stripe and Razorpay.
  - Background asynchronous video generation queue processing (BullMQ backed by Redis).
  - Secure gateway and proxy between the frontend and the Python `ai_service`.

### 3. `frontendAdmin/` — Administrator Web Application

- **Directory**: `frontendAdmin/`
- **Local URL**: [http://localhost:5174](http://localhost:5174)
- **Primary Tech**: React 19, Vite 7, Tailwind CSS 4, React Router DOM v7, Axios, Lucide React, ExcelJS, jsPDF
- **Responsibilities & Intent**:
  - Dedicated management portal for instructors, admins, and super-administrators.
  - Course authoring, syllabus composition, module ordering, and publishing state management.
  - User account moderation (viewing learners, updating roles, banning, unblocking, and account deletion).
  - Platform enrollment metrics, revenue analytics, and report export tools (CSV, Excel, PDF).
  - Community moderation and reported course resolution.

### 4. `backendAdmin/` — Administrator API

- **Directory**: `backendAdmin/`
- **Local URL**: [http://localhost:5001](http://localhost:5001) (`http://localhost:5001/health` for health status)
- **Primary Tech**: Node.js, Express 5, Sequelize 6, PostgreSQL, JWT, Zod
- **Responsibilities & Intent**:
  - Role-protected API for administrator and super-administrator workflows.
  - Shares the underlying PostgreSQL database with `backend` while isolating administrative privilege checks.
  - Transactional syllabus and course operations with rollback safety.
  - Admin audit trails, course reporting handlers, and administrative notifications.

### 5. `ai_service/` — AI Video and Lesson Microservice

- **Directory**: `ai_service/backend/`
- **Local URL**: [http://127.0.0.1:8000](http://127.0.0.1:8000) (`/` for health, `/docs` for interactive Swagger UI)
- **Primary Tech**: Python 3.11, FastAPI, Uvicorn, Google Gemini (`google-genai`), Groq, Edge TTS (`edge-tts`), FFmpeg, Cloudinary
- **Responsibilities & Intent**:
  - Generates structured educational lesson scripts using Google Gemini (with Groq fallback).
  - Synthesizes narration audio from scripts using Edge TTS.
  - Composes video slides, narration audio, and animated subtitles via FFmpeg.
  - Delivers generated media to Cloudinary (with local storage fallback) and cleans up temporary local files.
  - Generates course syllabi, quizzes, flashcards, and transcripts.

---

### Quick "Start Here" service directory and commands table

| Service Name      | Directory             | Local URL / Port        | Root Orchestration Command   | Direct Service Command                               | Intent / Primary Function                        |
| :---------------- | :-------------------- | :---------------------- | :--------------------------- | :--------------------------------------------------- | :----------------------------------------------- |
| **Learner Web**   | `frontend/`           | `http://localhost:5173` | `npm run dev:frontend`       | `cd frontend && npm run dev`                         | Learner portal, course player, analytics         |
| **User API**      | `backend/`            | `http://localhost:5000` | `npm run dev:backend`        | `cd backend && npm run dev`                          | Main learner API & AI service gateway            |
| **Admin Web**     | `frontendAdmin/`      | `http://localhost:5174` | `npm run dev:frontend-admin` | `cd frontendAdmin && npm run dev`                    | Admin management portal & reports                |
| **Admin API**     | `backendAdmin/`       | `http://localhost:5001` | `npm run dev:backend-admin`  | `cd backendAdmin && npm run dev`                     | Role-protected admin & course API                |
| **AI Service**    | `ai_service/backend/` | `http://127.0.0.1:8000` | `npm run dev:ai`             | `cd ai_service/backend && python graceful_server.py` | FastAPI video/audio generation & syllabus engine |
| **All Services**  | Root (`.`)            | Ports 5000–8000         | `npm run dev`                | _N/A (use root runner)_                              | Spawns all 5 services with unified dashboard     |
| **Learner Stack** | Root (`.`)            | Ports 5000 & 5173       | `npm run dev:user`           | _N/A (use root runner)_                              | Spawns User API + Learner Web                    |
| **Admin Stack**   | Root (`.`)            | Ports 5001 & 5174       | `npm run dev:admin`          | _N/A (use root runner)_                              | Spawns Admin API + Admin Web                     |

---

### Root orchestration vs. direct service commands

Understanding when to run commands from the repository root versus inside a specific service directory will save you time and prevent common setup issues:

#### Root Orchestration Commands (Recommended for everyday development)

- **Where to run**: Repository root (`Ai_Mentor/`).
- **How they work**: Implemented via `scripts/dev-runner.cjs` and `scripts/install-dependencies.cjs`.
- **Key benefits**:
  - **Coordinated startup**: Frontends wait for their matching backend `/health` endpoint before starting, eliminating connection errors on launch.
  - **Port awareness & reuse**: Detects whether a service is already running on its port in another terminal or background process and reuses it without failing.
  - **Safe cleanup**: `Ctrl+C` cleanly shuts down only the processes started by that specific terminal session.
  - **Unified tooling**:
    - `npm run setup`: Installs dependencies for root, all four Node apps, creates the Python virtual environment (`ai_service/.venv`), and checks system prerequisites (Node, npm, Python, FFmpeg, Redis).
    - `npm run lint`: Runs ESLint across `backend`, `backendAdmin`, `frontend`, and `frontendAdmin` in a single pass.
    - `npm run format`: Runs project-pinned Prettier across all markdown, code, and config files.
    - `npm test`: Runs all service test suites in sequence.

#### Direct Service Commands (For focused, deep debugging)

- **Where to run**: Inside the individual service folder (`cd frontend`, `cd backend`, etc.).
- **When to use**:
  - Inspecting raw, unbuffered server logs without the multi-app dashboard.
  - Running service-specific database migrations or seeds:
    - `backend/`: `npm run seed:courses` (populate sample course catalog).
    - `backendAdmin/`: `npm run seed:superadmin` (seed default super-administrator).
  - Running single-app test runners during active development:
    - `frontend/`: `npm test` or `npx vitest run`.
    - `frontendAdmin/`: `npm test` (Vitest).
    - `backendAdmin/`: `npm run test:postgres-rollback` (transaction rollback integration tests).
    - `ai_service/`: `pytest` (using `ai_service/.venv`).

---
