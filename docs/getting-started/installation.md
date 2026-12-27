# Install and start AI Mentor

Use Node 24.12+ with npm, Python 3.11 with venv, Git, FFmpeg and ffprobe. Full setup requires a Gemini key. Install PostgreSQL with pgvector 0.5+ available to the migration role, and Redis for queued video jobs. For the test database see [testing](../development/testing.md).

## Get the code

```bash
git clone https://github.com/akash-gupta343/Ai_Mentor.git
cd Ai_Mentor
```

---

## Set up the database (pick one)

### Option A — Neon (recommended, no local install)

1. Sign up at https://neon.tech
2. Create a database project in your preferred region
3. Copy the **connection string** from _Connection Details_

It looks like this:

```
postgresql://neondb_owner:xxxxx@ep-xxxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full
```

Keep it safe. **Never commit it to GitHub.**

### Option B — Local PostgreSQL

1. Install PostgreSQL and start the server
2. Create a database:

```bash
psql -U postgres
CREATE DATABASE ai_mentor;
\q
```

If you use this option, fill in `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and
`DB_PASSWORD` in `backend/.env` and `backendAdmin/.env`, and **leave
`NEON_DATABASE_URL` empty**.

---

## Create the five `.env` files

Each service has a template called `.env.example`. Copy each one to `.env`.

Run this from the repository root:

```bash
cp backend/.env.example            backend/.env
cp frontend/.env.example           frontend/.env
cp backendAdmin/.env.example       backendAdmin/.env
cp frontendAdmin/.env.example      frontendAdmin/.env
cp ai_service/backend/.env.example ai_service/backend/.env
```

> **Note the AI service path.** The file lives at
> `ai_service/backend/.env.example`, **not** `ai_service/.env.example`.

Your structure should now look like this:

```
Ai_Mentor/
├── backend/
│   ├── .env.example
│   └── .env                  <- you created this
├── frontend/
│   ├── .env.example
│   └── .env                  <- you created this
├── backendAdmin/
│   ├── .env.example
│   └── .env                  <- you created this
├── frontendAdmin/
│   ├── .env.example
│   └── .env                  <- you created this
└── ai_service/
    └── backend/
        ├── .env.example
        └── .env              <- you created this
```

---

## Configure the five applications

Use the [environment reference](environment.md). Point both APIs at the same development database. Supply independent JWT secrets, frontend origins and the [OAuth client and issuer settings](../ai_service/authentication.md). Supply the learner Firebase web settings. Choose the integrations to configure, and use the documented development flags for unavailable external services. Use test credentials for payment integrations.

## Install, migrate and run

```sh
npm run setup
npm run db:status
npm run db:migrate
npm run db:seed
npm run dev
```

Seeding is optional. It requires `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` in `backendAdmin/.env`. The course seeder skips a nonempty course catalog. The admin seeder skips an existing email. Never seed a live database.

For an existing database, review [migration notes](../backend/database-migrations.md) before applying upgrades. The installer uses npm lockfiles and installs Python runtime and test packages. It does not create databases, credentials or OAuth providers. Use `npm run setup:ai` for AI dependencies only.

## Verify that everything works

Check each one. If a step fails, see the troubleshooting guide below.

| Check             | How                                             | Expected result                                     |
| ----------------- | ----------------------------------------------- | --------------------------------------------------- |
| Backend liveness  | Open http://localhost:5000/health/live          | `{"status":"alive"}`                                |
| Backend readiness | Open http://localhost:5000/health/ready         | `{"status":"ready"}` when the database is available |
| Learner app loads | Open http://localhost:5173                      | The learner application loads                       |
| Admin liveness    | Open http://localhost:5001/health/live          | `{"status":"alive"}`                                |
| Admin readiness   | Open http://localhost:5001/health/ready         | `{"status":"ready"}` when the database is available |
| Admin panel loads | Open http://localhost:5174                      | The admin login page appears                        |
| Admin login works | Log in with your super admin email and password | You reach the dashboard and see data                |
| AI service is up  | Open http://localhost:8000                      | `{"message":"AI Lesson Generator Backend Running"}` |
| AI service docs   | Open http://localhost:8000/docs                 | Requests without an OAuth token are rejected        |

### Test the full flow once

1. Open http://localhost:5173
2. Sign up with an email and password
3. Complete your profile (bio and avatar)
4. Browse a course and open its preview
5. Log in to http://localhost:5174 as the admin and confirm the new user shows
   up under Users

---

See [run modes](running-locally.md) and [troubleshooting](troubleshooting.md).
