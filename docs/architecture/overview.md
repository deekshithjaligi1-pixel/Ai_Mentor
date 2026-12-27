# Project overview

1. The learner web application provides authentication, courses, AI lessons, analytics, discussions, settings, and purchasing workflows.
2. The user API manages authentication, user data, courses, payments, community features, analytics, notifications, and communication with the AI service.
3. The administrator web application provides management interfaces for courses, users, enrollments, payments, reports, notifications, and platform analytics.
4. The administrator API provides protected administrative and super-administrator operations over the shared platform data.
5. The Python AI service generates lesson content, audio, video, transcripts, and AI-generated course syllabi.

The user and administrator APIs share the same PostgreSQL database. The Node.js user API acts as the application-facing bridge to the Python AI service.

## Key capabilities

### Learner experience

- Email/password authentication and Firebase Google sign-in
- Password recovery and account management
- Course catalog, previews, purchases, and enrolled-course access
- AI-generated lesson videos with job-status polling and transcript access
- Learning analytics and watched-video history
- Community discussions, reports, and notifications
- Theme preferences and multilingual interface support
- Stripe and Razorpay integration points for course payments

### Administration

- Administrator and super-administrator authentication
- Course creation, publication state management, enrollment views, and AI syllabus generation
- User account status, blocking, and deletion controls
- Enrollment and payment reporting
- Community moderation and report handling
- Administrative notifications, profile settings, and dashboard analytics
- Export-oriented frontend dependencies for spreadsheet, CSV, and PDF workflows

### AI lesson service

- Gemini-based lesson and syllabus generation
- Optional Groq fallback for syllabus generation
- Text-to-speech generation
- FFmpeg video composition
- Optional Cloudinary delivery with local-storage fallback
- FastAPI endpoints for generation, status, transcripts, streaming, and syllabus creation

## Architecture

```text
Learner browser (:5173) ──> User API (:5000) ───────┐
                                                     ├──> PostgreSQL
Admin browser (:5174) ───> Admin API (:5001) ───────┘
                                  │
User API / Admin API ─────────────┴──> AI service (:8000)
                                          │
                         Gemini / Groq / TTS / FFmpeg
                                          │
                              Cloudinary or local output
```

The root development runner coordinates all five local services. It starts frontends only after their matching APIs are healthy, starts or reuses the Python AI service, and stops only processes started by the current terminal. For a quick startup guide, detailed service responsibilities, and direct service commands, see the [Contributor Service Map in CONTRIBUTING.md](../../CONTRIBUTING.md#contributor-service-map-and-responsibilities).

## Applications and local ports

| Application | Directory             | Local URL               | Purpose                                |
| ----------- | --------------------- | ----------------------- | -------------------------------------- |
| Learner web | `frontend/`           | `http://localhost:5173` | Learner-facing React application       |
| User API    | `backend/`            | `http://localhost:5000` | Main Express API and AI-service proxy  |
| Admin web   | `frontendAdmin/`      | `http://localhost:5174` | Administrative React application       |
| Admin API   | `backendAdmin/`       | `http://localhost:5001` | Protected management API               |
| AI service  | `ai_service/backend/` | `http://localhost:8000` | FastAPI AI lesson and syllabus service |

## Technology stack

| Area                      | Technologies                                                                            |
| ------------------------- | --------------------------------------------------------------------------------------- |
| Learner frontend          | React 19, Vite 7, Tailwind CSS 4, React Router, Axios, Firebase, i18next, Recharts      |
| Admin frontend            | React 19, Vite 7, Tailwind CSS 4, React Router, Axios, Vitest                           |
| User API                  | Node.js, Express 5, Sequelize 6, PostgreSQL, JWT, Firebase Admin, Zod                   |
| Admin API                 | Node.js, Express 5, Sequelize 6, PostgreSQL, JWT, Zod                                   |
| AI service                | Python, FastAPI, Uvicorn, Gemini, Groq, text-to-speech, FFmpeg, Cloudinary              |
| Payments                  | Stripe and Razorpay integrations                                                        |
| Queues and infrastructure | BullMQ, Redis, Cloudinary, Neon-compatible PostgreSQL                                   |
| Quality tooling           | ESLint, Prettier 3.10.1, Husky, lint-staged, Vitest, Node test runner, pytest, gitleaks |
