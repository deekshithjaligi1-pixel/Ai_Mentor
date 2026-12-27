# AI configuration

## Configuration

Create `ai_service/backend/.env` from `ai_service/backend/.env.example`.

| Variable                            | Requirement                                     | Behavior when unavailable                                                                                                                                                   |
| ----------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`                    | Required                                        | Setup and AI startup fail with a clear error                                                                                                                                |     |
| `GROQ_API_KEY`                      | Optional                                        | Groq fallback is disabled                                                                                                                                                   |
| `CLOUDINARY_CLOUD_NAME`             | Optional as part of the complete Cloudinary set | Cloud delivery is disabled when the set is incomplete                                                                                                                       |
| `CLOUDINARY_API_KEY`                | Optional as part of the complete Cloudinary set | Cloud delivery is disabled when the set is incomplete                                                                                                                       |
| `CLOUDINARY_API_SECRET`             | Optional as part of the complete Cloudinary set | Cloud delivery is disabled when the set is incomplete                                                                                                                       |
| `DID_API_KEY`                       | Optional                                        | D-ID avatar rendering is unavailable                                                                                                                                        |
| `DID_API_URL`                       | Optional                                        | Uses the service default when omitted                                                                                                                                       |
| `DID_SOURCE_URL`                    | Optional                                        | D-ID rendering falls back to the local FFmpeg renderer                                                                                                                      |
| `MAX_AVATAR_DOWNLOAD_BYTES`         | Optional                                        | Maximum avatar video download size in bytes; defaults to `104857600` (100 MB)                                                                                               |
| `AI_SERVICE_LOG_LEVEL`              | Optional                                        | Uses `INFO` by default; supports `DEBUG`, `INFO`, `WARNING`, `ERROR`, and `CRITICAL`                                                                                        |
| `LLM_TIMEOUT_SECONDS`               | Optional                                        | Sets the LLM call timeout in seconds; defaults to `60` when omitted                                                                                                         |
| `JOB_SHUTDOWN_GRACE_PERIOD_SECONDS` | Optional (default: `30`)                        | Maximum time in seconds to allow active generation jobs to finish during shutdown. Accepts finite non-negative numbers; invalid values cause startup configuration to fail. |
| `JOB_STATUS_RETRY_AFTER_SECONDS`    | Optional (default: `5`)                         | Value sent in the `Retry-After` header (in seconds) for `queued` and `processing` `GET /status/{job_id}` responses. Must be a positive integer.                             |
| `GEMINI_MODEL`                      | Optional                                        | Uses `gemini-2.5-flash` by default for general Gemini generation                                                                                                            |
| `GEMINI_EXPLAIN_MODEL`              | Optional                                        | Uses `gemini-3.8-flash` by default for Gemini code explanations                                                                                                             |
| `GROQ_MODEL`                        | Optional                                        | Uses `llama-3.3-70b-versatile` by default for general Groq generation                                                                                                       |
| `GROQ_EXPLAIN_MODEL`                | Optional                                        | Uses `openai/gpt-oss-120b` by default for Groq code explanations                                                                                                            |

Setup output reports only variable names and `<configured>` markers. Do not commit `.env` files or share credential values.

During shutdown, the service waits for active generation jobs until the configured grace period expires. Jobs still queued or processing after the deadline are marked as failed with the `shutdown_timeout` failure code, and their generation-cache entries are removed. Jobs that finish within the grace period retain their final status. Setting the value to `0` disables the waiting period.

### Browser origins

`CORS_ALLOWED_ORIGINS` defaults to `http://localhost:5173,http://localhost:5174` for local development.
In production, replace the defaults with the exact frontend origins, for example
`CORS_ALLOWED_ORIGINS=https://learn.example,https://admin.example`.
Set the variable to an empty string to disable cross-origin browser access.

Each entry must be an HTTP or HTTPS origin with an optional port. A trailing slash is accepted.
Wildcards, user information, paths, queries and fragments prevent startup.

The service allows cross-origin `GET`, `POST` and `HEAD` requests with `Authorization` and `Content-Type`.
Cross-origin cookies are disabled. Protected endpoints still require OAuth2 bearer tokens.
Keep service keys on the server.

### Celebrity source videos

Place source video files in `ai_service/backend/input/`. File names must match the supported source name in lowercase. The service uses `modi.mp4` as the default local fallback when a requested source video is unavailable.

Only validated local files within the configured input directory are eligible for fallback rendering.

See [authentication](authentication.md) for required OAuth settings.
