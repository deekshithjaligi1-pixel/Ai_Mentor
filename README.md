<div align="center">
  <img src="./docs/images/uptoskills-logo.png" alt="UptoSkills" width="220" />

  <h1>AI Mentor</h1>

  <p><strong>Learn smarter · Manage better · Build with AI</strong></p>

  <p>
    A multi-service learning platform for learners and administrators, combining course discovery,
    AI-assisted lessons, analytics, community discussions, payments, and platform management.
  </p>

  <p>
    <a href="#quick-start"><strong>Quick Start</strong></a> ·
    <a href="#architecture"><strong>Architecture</strong></a> ·
    <a href="#documentation"><strong>Documentation</strong></a> ·
    <a href="#contributing"><strong>Contributing</strong></a>
  </p>

  <p>
    <a href="https://github.com/akash-gupta343/Ai_Mentor/actions/workflows/ci.yml"><img src="https://github.com/akash-gupta343/Ai_Mentor/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/akash-gupta343/Ai_Mentor/actions/workflows/code-review.yml"><img src="https://github.com/akash-gupta343/Ai_Mentor/actions/workflows/code-review.yml/badge.svg" alt="Code Review" /></a>
    <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-24%20CI-339933?logo=node.js&logoColor=white" alt="Node.js 24 CI" /></a>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111" alt="React 19" /></a>
    <a href="https://www.python.org/"><img src="https://img.shields.io/badge/Python-3.11%20CI-3776AB?logo=python&logoColor=white" alt="Python 3.11 CI" /></a>
    <a href="https://prettier.io/"><img src="https://img.shields.io/badge/code_style-Prettier-F7B93E?logo=prettier&logoColor=111" alt="Prettier" /></a>
  </p>
</div>

## Quick start

Install Node 24.12+, Python 3.11, PostgreSQL with pgvector, Redis and FFmpeg. Follow [installation and configuration](docs/getting-started/installation.md) to prepare five environment files and a development database.

```sh
npm run setup
npm run db:migrate
npm run db:seed
npm run dev
```

Seeding is optional. See [local commands](docs/getting-started/running-locally.md), [database upgrades](docs/backend/database-migrations.md) and [testing](docs/development/testing.md).

For opt-in startup seeding, set `AUTO_SEED=true` in the `backend/.env` and/or
`backendAdmin/.env` files. The main backend seeds courses only when the courses
table is empty, and the admin backend creates the super admin only when that
email does not already exist. Startup seeding remains disabled when `AUTO_SEED`
is false or unset.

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

The root development runner coordinates all five local services. It starts frontends only after their matching APIs are healthy, starts or reuses the Python AI service, and stops only processes started by the current terminal. For a quick startup guide, detailed service responsibilities, and direct service commands, see the [service map](docs/development/service-map.md).

## Applications and local ports

| Application | Directory             | Local URL               | Purpose                                |
| ----------- | --------------------- | ----------------------- | -------------------------------------- |
| Learner web | `frontend/`           | `http://localhost:5173` | Learner-facing React application       |
| User API    | `backend/`            | `http://localhost:5000` | Main Express API and AI-service proxy  |
| Admin web   | `frontendAdmin/`      | `http://localhost:5174` | Administrative React application       |
| Admin API   | `backendAdmin/`       | `http://localhost:5001` | Protected management API               |
| AI service  | `ai_service/backend/` | `http://localhost:8000` | FastAPI AI lesson and syllabus service |

## Documentation

Start with the [documentation index](docs/README.md) for service guides, data flow, AI authentication, configuration and troubleshooting.

## Contributing

See the [contributor guide](CONTRIBUTING.md) and [security policy](SECURITY.md).
