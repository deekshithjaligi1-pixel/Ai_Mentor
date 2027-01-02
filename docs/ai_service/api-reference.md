# FastAPI reference

Read [service authentication](authentication.md) before calling these endpoints.
For shared HTTP error responses and status-code conventions, see [Error conventions](error-conventions.md).

## Main API routes

| Method | Route                           | Implementation                                      | Purpose                                                     |
| ------ | ------------------------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| `GET`  | `/`                             | `ai_service/backend/api/v1/endpoints/home.py`       | Basic service information                                   |
| `GET`  | `/voices`                       | `ai_service/backend/api/v1/endpoints/voices.py`     | Return available narration voices                           |
| `POST` | `/generate-syllabus`            | `ai_service/backend/api/v1/endpoints/syllabus.py`   | Generate a structured course syllabus                       |
| `POST` | `/generate-quiz`                | `ai_service/backend/api/v1/endpoints/quiz.py`       | Generate a multiple-choice quiz                             |
| `POST` | `/generate-flashcards`          | `ai_service/backend/api/v1/endpoints/flashcards.py` | Generate study flashcards                                   |
| `POST` | `/explain-code`                 | `ai_service/backend/api/v1/endpoints/code.py`       | Explain, debug, or optimize submitted code                  |
| `POST` | `/generate`                     | `ai_service/backend/api/v1/endpoints/lessons.py`    | Start lesson generation                                     |
| `GET`  | `/status/{job_id}`              | `ai_service/backend/api/v1/endpoints/jobs.py`       | Return generation job status and asset metadata             |
| `GET`  | `/transcript/{filename}`        | `ai_service/backend/api/v1/endpoints/jobs.py`       | Retrieve a generated transcript                             |
| `POST` | `/assistant/chat`               | `ai_service/backend/api/v1/endpoints/assistant.py`  | Generate an assistant response                              |
| `POST` | `/generate-summary`             | `ai_service/backend/api/v1/endpoints/summary.py`    | Generate a lesson summary                                   |
| `POST` | `/chunk-text`                   | `ai_service/backend/api/v1/endpoints/chunking.py`   | Preview structure-aware chunks for submitted text           |
| `GET`  | `/health/live`                  | `ai_service/backend/api/v1/endpoints/health.py`     | Check whether the service is alive                          |
| `GET`  | `/health/ready`                 | `ai_service/backend/api/v1/endpoints/health.py`     | Check whether the service is ready                          |
| `GET`  | `/video-stream/{filename}`      | `ai_service/backend/main.py`                        | Serve generated videos and locally available subtitle files |
| `GET`  | `/transcript-stream/{filename}` | `ai_service/backend/main.py`                        | Serve generated transcript text files                       |

The API router is registered in `ai_service/backend/api/v1/router.py`. Endpoint implementations are located in `ai_service/backend/api/v1/endpoints/`. Static media routes are mounted in `ai_service/backend/main.py`.

The running service provides interactive documentation at `http://127.0.0.1:8000/docs` and its generated OpenAPI schema at `http://127.0.0.1:8000/openapi.json`.

The route implementations and generated OpenAPI output are the source of truth for current endpoint behavior and request/response schemas. The API router is included without an additional URL prefix.

The authenticated Node.js user API also exposes `POST /api/ai/chunk-text`. This endpoint proxies document text to the AI service and returns chunk metadata for testing. It is separate from the FastAPI `POST /chunk-text` endpoint.

## Authentication

The FastAPI application applies OAuth2 authentication middleware globally to HTTP requests.

- `GET /` is publicly accessible.
- `OPTIONS` requests are allowed for CORS preflight.
- All other HTTP routes require a valid OAuth2 bearer token.
- The required scope defaults to `ai:access` and can be configured through `OAUTH_REQUIRED_SCOPE`.
- Missing or invalid tokens return HTTP 401.
- Tokens without the required scope return HTTP 403.
- If OAuth2 is not configured, protected requests return HTTP 503.

The `/assistant/chat` and `/chunk-text` endpoints also require service-key verification.

See [Service authentication](authentication.md) for configuration details.

### Generated Video and Transcript Streaming

The FastAPI service provides two routes for accessing generated media files.

| Method | Route                           | Description                                                   |
| ------ | ------------------------------- | ------------------------------------------------------------- |
| GET    | `/video-stream/{filename}`      | Serves generated videos and locally available subtitle files. |
| GET    | `/transcript-stream/{filename}` | Serves generated transcript text files.                       |

#### Video Streaming

The `/video-stream` route serves files from the video output directory. Generated videos are uploaded to Cloudinary when cloud delivery is available. If the upload fails, the local video remains available through this route.

#### Transcript Streaming

The `/transcript-stream` route serves generated transcript files from the text output directory. Transcript files are retained by the generation pipeline and can be accessed through this route when available locally.

#### Authentication

Both routes are protected by the FastAPI OAuth2 middleware.

- Requests require an `Authorization: Bearer <access-token>` header.
- The required scope defaults to `ai:access`.
- Missing or invalid tokens return HTTP 401.
- Tokens without the required scope return HTTP 403.

#### File Availability and Missing Files

- The requested file must exist in the corresponding output directory.
- If a file is unavailable, the route returns HTTP 404.
- Local video files may be removed after successful Cloudinary upload.
- Transcript files are retained by the current generation pipeline.

#### Temporary File Lifecycle and Cleanup

Generated media is stored locally during processing.

- Transcript text files are retained.
- Audio files are removed after successful video upload.
- Local video files are removed after successful video upload.
- Subtitle files are removed individually after successful upload.
- If video upload fails, local media files are retained for fallback delivery.

### Filtering voices

`GET /voices` returns every registered voice by default. Narrow the list with optional query parameters:

| Parameter  | Example             | Behavior                             |
| ---------- | ------------------- | ------------------------------------ |
| `language` | `?language=Spanish` | Only voices whose `language` matches |
| `gender`   | `?gender=Female`    | Only voices whose `gender` matches   |

- Matching is case-insensitive, so `?language=spanish` and `?language=Spanish` are equivalent.
- When both parameters are given, a voice must match both: `?language=English&gender=Male`.
- A value that matches no voice is not an error. The service responds with HTTP 200 and `{"voices": []}`.
- An empty parameter (`?language=`) is treated as if it were omitted.

```bash
curl "http://localhost:8000/voices?language=English&gender=Female"
```

## Lesson Summary Generation

The `POST /generate-summary` endpoint generates an introduction and key concepts for a given topic. It supports optional reading-level customization.

### Request body

```json
{
  "topic": "Python programming",
  "reading_level": "beginner"
}
```

### Request fields

| Field           | Required | Description                                               |
| --------------- | -------- | --------------------------------------------------------- |
| `topic`         | Yes      | Lesson topic (1–200 characters).                          |
| `reading_level` | No       | Reading level: `beginner`, `intermediate`, or `advanced`. |

### Supported reading levels

- **beginner:** Uses simple language, everyday examples, and minimal technical jargon.
- **intermediate:** Uses technical terminology with supporting explanations.
- **advanced:** Provides in-depth concepts, technical details, and mathematical foundations where relevant.

The `reading_level` field is optional. If omitted, the existing default prompt behavior is preserved.

Unsupported reading-level values, including `expert` and an empty string, return HTTP 422.

### Response body

```json
{
  "introduction": "An introduction to Python programming.",
  "key_concepts": ["Python syntax", "Variables", "Data types"]
}
```

The response schema remains unchanged regardless of the selected reading level.

## Generation workflow

1. Validate the lesson request.
2. Generate the lesson script with Gemini.
3. Use Groq only when it is configured and the primary provider fails.
4. Save the transcript text.
5. Generate narration with Edge TTS.
6. Attempt D-ID rendering when its configuration is available.
7. Use the local FFmpeg renderer when D-ID is unavailable or fails.
8. Generate subtitle files.
9. Upload video and subtitles to Cloudinary when the full Cloudinary configuration is available.
10. Return asset metadata and remove temporary local media after successful cloud delivery.

The Node.js backend uses Redis or Memurai to queue and track video-generation work.

## Logging and sensitive data

The AI service uses Python's standard logging system. Configure logging verbosity through the `AI_SERVICE_LOG_LEVEL` environment variable in the AI service environment. The default level is `INFO`.

For example, add the following to `ai_service/backend/.env`:

```env
AI_SERVICE_LOG_LEVEL=INFO
```

Supported levels are `DEBUG`, `INFO`, `WARNING`, `ERROR`, and `CRITICAL`.

### Logging safety

- Do not log full request payloads, user learning preferences, generated lesson scripts, or other user-provided content.
- Do not log raw provider exception messages, which may contain request or response data.
- Prefer safe operational metadata, such as job identifiers, provider names, processing stages, statuses, and word counts.
- Keep failure messages generic; do not expose internal exception details to API clients.
- Review both log messages and their metadata for sensitive values when adding logging statements.
- Add log-capture regression tests when changing logging or error handling.

## Troubleshooting

| Problem                                | Resolution                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| AI environment file is missing         | Copy `ai_service/backend/.env.example` to `ai_service/backend/.env`, add `GEMINI_API_KEY`, then run `npm run setup:ai` |
| `GEMINI_API_KEY` is not configured     | Add a real Gemini key without sharing it, then rerun setup                                                             |
| FFmpeg or ffprobe is unavailable       | Install FFmpeg (includes ffprobe), ensure both are on `PATH`, restart the terminal, and run `npm run setup:ai`         |
| Redis or Memurai warning               | Start a Redis-compatible service on port `6379`; queued video generation requires it                                   |
| D-ID configuration is missing          | The service uses the local FFmpeg fallback renderer                                                                    |
| Cloudinary configuration is incomplete | Cloud delivery is disabled and the supported local delivery path is used                                               |
| Video remains in processing state      | Review `[AI/API]` output and the User API queue logs for the first failed generation step                              |

## Security notes

Lesson, syllabus, quiz, and flashcard generation send fixed task instructions in the provider's system-instruction field and caller-controlled values as a separate, JSON-serialized user message. The system instructions tell the model to treat JSON values as untrusted content rather than instructions. JSON serialization preserves input as data but cannot guarantee resistance to every prompt injection.

Lesson preferences are validated against the supported fields `explanation_type`, `learning_style`, `teaching_pace`, `example_type`, and `focus_area`; unknown keys are rejected.

- Never commit `.env` files, provider keys, database credentials, or generated authentication tokens.
- Do not print raw request objects, generated secrets, full credential values, or provider authorization headers.
- Keep celebrity source selection restricted to validated files inside the configured input directory.
