# Environment and Dependency Matrix

This document provides a consolidated reference for environment variables, dependencies, prerequisites, service ports, and local development setup across all AI Mentor services.

## 1. Application Services

The project contains five independently runnable services:

| Service             | Directory             | Technology       | Default Port |
| ------------------- | --------------------- | ---------------- | -----------: |
| Student Backend API | `backend/`            | Node.js, Express |         5000 |
| Student Frontend    | `frontend/`           | React, Vite      |         5173 |
| Admin Backend API   | `backendAdmin/`       | Node.js, Express |         5001 |
| Admin Frontend      | `frontendAdmin/`      | React, Vite      |         5174 |
| AI Service          | `ai_service/backend/` | Python, FastAPI  |         8000 |

The two backend services use PostgreSQL. They can use the same Neon database when configured with the same connection URL.

The root development runner coordinates service startup.

## 2. Environment File Locations

Create local environment files from the corresponding examples:

| Service          | Example File                      | Local Environment File    |
| ---------------- | --------------------------------- | ------------------------- |
| Student Backend  | `backend/.env.example`            | `backend/.env`            |
| Student Frontend | `frontend/.env.example`           | `frontend/.env`           |
| Admin Backend    | `backendAdmin/.env.example`       | `backendAdmin/.env`       |
| Admin Frontend   | `frontendAdmin/.env.example`      | `frontendAdmin/.env`      |
| AI Service       | `ai_service/backend/.env.example` | `ai_service/backend/.env` |

Do not commit real `.env` files or expose credentials in source code.

## 3. Environment Variable Matrix

### 3.1 Student Backend

**Directory:** `backend/`

**Example file:** `backend/.env.example`

| Variable                     | Purpose                                            | Requirement                          |
| ---------------------------- | -------------------------------------------------- | ------------------------------------ |
| `PORT`                       | Backend server port; default is 5000               | Optional                             |
| `NEON_DATABASE_URL`          | PostgreSQL/Neon connection URL                     | Optional with local DB settings      |
| `AI_SERVICE_KEY`             | Shared key sent with the OAuth token               | Required for AI calls                |
| `JWT_SECRET`                 | Authentication token signing secret                | Required                             |
| `FRONTEND_URL`               | Student frontend origin for CORS                   | Required                             |
| `AI_SERVICE_URL`             | AI service address                                 | Feature-dependent                    |
| `LOG_LEVEL`                  | Logging level                                      | Optional                             |
| `DB_SSL_CA`                  | Custom database CA certificate                     | Optional                             |
| `DB_SSL_CA_FILE`             | Path to custom CA certificate                      | Optional                             |
| `ALLOW_INSECURE_DB_SSL`      | Allows insecure SSL in development only            | Optional                             |
| `DB_POOL_MAX`                | Maximum database connections                       | Optional                             |
| `DB_POOL_MIN`                | Minimum database connections                       | Optional                             |
| `DB_POOL_ACQUIRE`            | Connection acquisition timeout                     | Optional                             |
| `DB_POOL_IDLE`               | Idle connection timeout                            | Optional                             |
| `USE_REDIS_RATE_LIMIT`       | Enables Redis-based rate limiting                  | Optional                             |
| `REDIS_URL`                  | Redis connection URL                               | Optional                             |
| `REDIS_HOST`                 | Redis hostname                                     | Optional                             |
| `REDIS_PORT`                 | Redis port                                         | Optional                             |
| `AI_RATE_LIMIT_WINDOW_MS`    | AI rate-limit window                               | Optional                             |
| `AI_RATE_LIMIT_MAX_REQUESTS` | Maximum requests per window                        | Optional                             |
| `AI_RATE_LIMIT_SHARED_QUOTA` | Enables shared AI rate-limit quota                 | Optional                             |
| `CLOUDINARY_CLOUD_NAME`      | Cloudinary cloud name                              | Required unless disabled             |
| `CLOUDINARY_API_KEY`         | Cloudinary API key                                 | Required unless disabled             |
| `CLOUDINARY_API_SECRET`      | Cloudinary API secret                              | Required unless disabled             |
| `DISABLE_CLOUDINARY`         | Disables Cloudinary integration when set to `true` | Optional                             |
| `SMTP_HOST`                  | SMTP server hostname                               | Required unless email is disabled    |
| `SMTP_PORT`                  | SMTP server port                                   | Required unless email is disabled    |
| `SMTP_USER`                  | SMTP username                                      | Required unless email is disabled    |
| `SMTP_PASS`                  | SMTP password/app password                         | Required unless email is disabled    |
| `FROM_EMAIL`                 | Sender email address                               | Required unless email is disabled    |
| `FROM_NAME`                  | Sender display name                                | Required unless email is disabled    |
| `DISABLE_EMAIL`              | Disables email integration when set to `true`      | Optional                             |
| `STRIPE_SECRET_KEY`          | Stripe secret key                                  | Required unless Stripe is disabled   |
| `STRIPE_WEBHOOK_SECRET`      | Stripe webhook signing secret                      | Required unless Stripe is disabled   |
| `DISABLE_STRIPE`             | Disables Stripe when set to `true`                 | Optional                             |
| `RAZORPAY_KEY_ID`            | Razorpay key ID                                    | Required unless Razorpay is disabled |
| `RAZORPAY_KEY_SECRET`        | Razorpay secret                                    | Required unless Razorpay is disabled |
| `DISABLE_RAZORPAY`           | Disables Razorpay when set to `true`               | Optional                             |
| `FIREBASE_PROJECT_ID`        | Firebase Admin project ID                          | Feature-dependent                    |
| `FIREBASE_CLIENT_EMAIL`      | Firebase service account email                     | Feature-dependent                    |
| `FIREBASE_PRIVATE_KEY`       | Firebase service account private key               | Feature-dependent                    |
| `SUPER_ADMIN_EMAIL`          | Super Admin email                                  | Setup/seed-dependent                 |
| `SUPER_ADMIN_NAME`           | Super Admin name                                   | Setup/seed-dependent                 |
| `SUPER_ADMIN_PASSWORD`       | Super Admin password                               | Setup/seed-dependent                 |

The backend environment validator checks database, authentication, frontend URL, and enabled integrations.

When an integration is not configured, its corresponding disable flag can be set to `true`. These flags must use the exact string `true`.

In development, missing or placeholder values produce warnings. In production, validation failures can stop server startup.

### 3.2 Student Frontend

**Directory:** `frontend/`

**Example file:** `frontend/.env.example`

| Variable                            | Purpose                        | Requirement       |
| ----------------------------------- | ------------------------------ | ----------------- |
| `VITE_API_BASE_URL`                 | Student Backend API URL        | Required          |
| `VITE_FIREBASE_API_KEY`             | Firebase Web API key           | Required          |
| `VITE_FIREBASE_AUTH_DOMAIN`         | Firebase authentication domain | Required          |
| `VITE_FIREBASE_PROJECT_ID`          | Firebase project ID            | Required          |
| `VITE_FIREBASE_STORAGE_BUCKET`      | Firebase storage bucket        | Required          |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase messaging sender ID   | Required          |
| `VITE_FIREBASE_APP_ID`              | Firebase application ID        | Required          |
| `VITE_STRIPE_PUBLISHABLE_KEY`       | Stripe client-side key         | Feature-dependent |
| `VITE_RAZORPAY_KEY_ID`              | Razorpay client-side key       | Feature-dependent |

The frontend environment validator requires the API URL and all six Firebase Web configuration values.

The default student backend URL is:

`http://localhost:5000`

**Security:** Variables prefixed with `VITE_` are exposed to the browser. Never place private API keys, database passwords, JWT secrets, or service account private keys in frontend environment files.

### 3.3 Admin Backend

**Directory:** `backendAdmin/`

**Example file:** `backendAdmin/.env.example`

| Variable                      | Purpose                                                                                                                                                            | Requirement                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| `PORT`                        | Admin API port; default is 5001                                                                                                                                    | Optional                                        |
| `FRONTEND_ADMIN_URL`          | Admin frontend origin                                                                                                                                              | Optional; has a default                         |
| `JWT_SECRET`                  | Authentication token signing secret                                                                                                                                | Required for secure authentication              |
| `NEON_DATABASE_URL`           | Neon PostgreSQL connection URL                                                                                                                                     | Optional if local DB is configured              |
| `DB_HOST`                     | Local PostgreSQL hostname                                                                                                                                          | Local DB fallback                               |
| `DB_PORT`                     | Local PostgreSQL port                                                                                                                                              | Local DB fallback                               |
| `DB_NAME`                     | Local database name                                                                                                                                                | Local DB fallback                               |
| `DB_USER`                     | Local database username                                                                                                                                            | Local DB fallback                               |
| `DB_PASSWORD`                 | Local database password                                                                                                                                            | Local DB fallback                               |
| `DB_SSL_CA`                   | Custom database CA certificate                                                                                                                                     | Optional                                        |
| `DB_SSL_CA_FILE`              | Path to custom CA certificate                                                                                                                                      | Optional                                        |
| `ALLOW_INSECURE_DB_SSL`       | Development-only insecure SSL option                                                                                                                               | Optional                                        |
| `DB_POOL_MAX`                 | Maximum database connections                                                                                                                                       | Optional                                        |
| `DB_POOL_MIN`                 | Minimum database connections                                                                                                                                       | Optional                                        |
| `DB_POOL_ACQUIRE`             | Connection acquisition timeout                                                                                                                                     | Optional                                        |
| `DB_POOL_IDLE`                | Idle connection timeout                                                                                                                                            | Optional                                        |
| `AI_SERVICE_URL`              | AI service URL for syllabus generation                                                                                                                             | Required for syllabus feature                   |
| `AI_SERVICE_KEY`              | Shared key sent in the `x-service-key` header and validated by the AI Service for protected requests; a non-placeholder value is also required when RAG is enabled | Required by Admin Backend for syllabus requests |
| `SYLLABUS_SERVICE_TIMEOUT_MS` | Syllabus request timeout                                                                                                                                           | Optional                                        |
| `SUPER_ADMIN_NAME`            | Super Admin display name                                                                                                                                           | Required when seeding                           |
| `SUPER_ADMIN_EMAIL`           | Super Admin email                                                                                                                                                  | Required when seeding                           |
| `SUPER_ADMIN_PASSWORD`        | Super Admin password                                                                                                                                               | Required when seeding                           |

The Admin Backend connects to the database before starting its HTTP server.

If `NEON_DATABASE_URL` is configured, it takes precedence over local PostgreSQL settings. Otherwise, the local database configuration is used.

The Super Admin variables are required when running the Super Admin seed script, not for ordinary server startup.

Configure a strong `JWT_SECRET`. Do not rely on fallback secrets.

### 3.4 Admin Frontend

**Directory:** `frontendAdmin/`

**Example file:** `frontendAdmin/.env.example`

| Variable            | Purpose               | Requirement            |
| ------------------- | --------------------- | ---------------------- |
| `VITE_API_BASE_URL` | Admin Backend API URL | Required for API proxy |

The Admin Frontend uses Vite's development proxy to forward `/api` requests to the configured backend URL.

The expected local value is:

`VITE_API_BASE_URL=http://localhost:5001`

The Admin Backend runs on port `5001`, not `5000`.

### 3.5 AI Service

**Directory:** `ai_service/backend/`

**Example file:** `ai_service/backend/.env.example`

| Variable                | Purpose                    | Requirement                              |
| ----------------------- | -------------------------- | ---------------------------------------- |
| `GEMINI_API_KEY`        | Google Gemini API key      | Required                                 |
| `GEMINI_MODEL`          | Gemini model name          | Optional; defaults to `gemini-2.5-flash` |
| `LLM_TIMEOUT_SECONDS`   | LLM request timeout        | Optional; defaults to 60                 |
| `GROQ_API_KEY`          | Groq fallback provider key | Optional                                 |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name      | Optional                                 |
| `CLOUDINARY_API_KEY`    | Cloudinary API key         | Optional                                 |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret      | Optional                                 |
| `DID_API_KEY`           | D-ID API key               | Optional                                 |
| `DID_API_URL`           | D-ID API endpoint          | Optional; has a default                  |
| `DID_SOURCE_URL`        | Public avatar image URL    | Feature-dependent                        |

The AI service requires `GEMINI_API_KEY` during configuration validation.

Groq is enabled when its API key is provided. Cloudinary integration is enabled only when all three Cloudinary values are configured.

D-ID settings are used for the related avatar/video functionality.

## 4. Shared Configuration

| Configuration      | Student Backend                    | Admin Backend | Student Frontend   | Admin Frontend    | AI Service           |
| ------------------ | ---------------------------------- | ------------- | ------------------ | ----------------- | -------------------- |
| PostgreSQL/Neon    | Yes                                | Yes           | No                 | No                | No                   |
| JWT authentication | Yes                                | Yes           | Uses backend APIs  | Uses backend APIs | No                   |
| AI service URL     | Yes                                | Yes           | No                 | No                | Own service          |
| Firebase           | Admin SDK configuration where used | No            | Firebase Web SDK   | No                | No                   |
| Cloudinary         | Yes                                | No            | No                 | No                | Optional             |
| Redis              | Optional rate limiting/jobs        | No            | No                 | No                | Video job dependency |
| Stripe/Razorpay    | Payment integrations               | No            | Public/client keys | No                | No                   |

Use the same database URL for both backend services when they are intended to share the same platform database.

The Admin Backend's local PostgreSQL fallback is available when Neon is not configured.

## Additional configuration

- For local development, clear `NEON_DATABASE_URL` in both APIs and set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`. For hosted databases use a verified TLS connection. Never disable TLS verification in production.
- See [OAuth and service keys](../ai_service/authentication.md) for credentials needed on all three servers. FastAPI needs the issuer, audience and JWKS URL even when RAG is off. RAG also needs a database connection.
- `AI_SERVICE_VENV` selects the virtual environment directory. `AI_SERVICE_PYTHON` selects an existing interpreter and takes precedence.
- `TEST_DB_PORT` controls the learner tests. `TEST_DATABASE_URL` enables the separate admin and Python integration tests. See [testing](../development/testing.md).
- Set `FFMPEG_TIMEOUT_SECONDS` to a positive integer to change the 300 second timeout per encoding operation. See the five application templates for optional settings.

## 11. Security Guidelines

- Never commit `.env` files containing real credentials.
- Keep `.env.example` files limited to placeholders and safe defaults.
- Never expose backend secrets through frontend `VITE_` variables.
- Use strong, unique JWT secrets.
- Use valid database SSL configuration in production.
- Do not enable insecure database SSL in production.
- Restrict access to service-to-service credentials.
- Rotate credentials if they are accidentally exposed.
- Do not include real API keys in logs, screenshots, issues, or pull requests.
