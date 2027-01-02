# LLM Usage in ai_service

This document describes how the Large Language Model (LLM) providers are used by the five AI generation endpoints in `ai_service`.

## 1. LLM Providers

The service supports two LLM providers:

| Provider | Purpose                                 | Configuration                             |
| -------- | --------------------------------------- | ----------------------------------------- |
| Gemini   | Primary provider for all five endpoints | Requires `GEMINI_API_KEY`                 |
| Groq     | Fallback provider when applicable       | Enabled when `GROQ_API_KEY` is configured |

Gemini is attempted first. Groq is used as a fallback according to the behavior described for each endpoint below.

### Default model configuration

The following model names are the defaults defined in `backend/config.py`. They can be overridden using environment variables.

| Provider | General model             | Code explanation model |
| -------- | ------------------------- | ---------------------- |
| Gemini   | `gemini-2.5-flash`        | `gemini-3.8-flash`     |
| Groq     | `llama-3.3-70b-versatile` | `openai/gpt-oss-120b`  |

Environment variables:

- `GEMINI_MODEL`
- `GEMINI_EXPLAIN_MODEL`
- `GROQ_MODEL`
- `GROQ_EXPLAIN_MODEL`
- `GEMINI_API_KEY`
- `GROQ_API_KEY`

The general model variables are used for lesson scripts, syllabuses, quizzes, and flashcards. The explanation model variables are used by the code explanation endpoint.

## 2. Common Generation Settings

The default LLM timeout is configured using `LLM_TIMEOUT_SECONDS`.

| Setting                            | Default                                          |
| ---------------------------------- | ------------------------------------------------ |
| Timeout                            | 60 seconds                                       |
| Groq default temperature           | 0.7                                              |
| Groq default maximum output tokens | 2000                                             |
| Gemini temperature                 | Not explicitly set unless provided by the caller |

Gemini receives its timeout in milliseconds, while Groq receives it in seconds.

**Important:** The Gemini provider implementation intentionally ignores the `max_tokens` argument. Therefore, token limits listed below are applied by Groq but are not enforced by the Gemini provider through that argument.

## 3. Endpoint Details

### 3.1 Generate Lesson Script

**Endpoint:** `POST /generate`

**Purpose:** Starts a background job to generate a lesson video and its related files.

**Input format:**

The request uses the `LessonRequest` schema.

| Field          | Required | Description                            |
| -------------- | -------- | -------------------------------------- |
| `course`       | Yes      | Course name, 1–100 characters          |
| `topic`        | Yes      | Lesson topic, 1–200 characters         |
| `celebrity`    | No       | Defaults to `modi`                     |
| `language`     | No       | Defaults to `English`                  |
| `preferences`  | No       | Optional lesson-generation preferences |
| `voice_id`     | No       | Optional voice identifier              |
| `gender`       | No       | Optional voice gender                  |
| `speech_rate`  | No       | Defaults to `+0%`                      |
| `speech_pitch` | No       | Defaults to `+0Hz`                     |

**Provider order:**

1. Gemini
2. Groq, if Gemini fails

The provider manager validates the generated script. If Gemini fails or its output is invalid, Groq is attempted. If both providers fail, a `ProviderGenerationError` is raised.

**Generation settings:**

| Setting                         | Value                                      |
| ------------------------------- | ------------------------------------------ |
| Gemini model                    | `GEMINI_MODEL`                             |
| Groq model                      | `GROQ_MODEL`                               |
| Maximum output tokens requested | 300                                        |
| Temperature                     | Not explicitly set                         |
| Timeout                         | `LLM_TIMEOUT_SECONDS` (default 60 seconds) |

The Groq provider uses its default temperature of 0.7. Gemini does not receive an explicit temperature setting.

**Output validation:**

The generated script is sanitized and checked:

- The result must be text.
- The sanitized text must not be empty.
- The sanitized text must not exceed 10,000 characters.

**Failure behavior:**

The endpoint does not wait for the complete lesson generation.

- Returns HTTP 503 if the service is shutting down or cannot accept another job.
- Returns job information with status `Processing` when a new job is queued.
- Returns cached job information when a matching result is already available and `force` is not enabled.
- If both LLM providers fail, the background job is marked as failed with a provider-related failure code.
- Other video-generation stages can also fail independently of the LLM providers.

The response includes the job ID and the expected video, text, and audio filenames. The job status should be checked separately to determine whether generation completed successfully.

### 3.2 Generate Syllabus

**Endpoint:** `POST /generate-syllabus`

**Purpose:** Generates a structured syllabus for a course.

**Input format:**

The request uses the `SyllabusRequest` schema.

| Field          | Required | Description                             |
| -------------- | -------- | --------------------------------------- |
| `course_title` | Yes      | Course title, 1–200 characters          |
| `category`     | No       | Course category, maximum 100 characters |

**Provider order:**

1. Gemini
2. Groq, if Gemini raises an exception

**Generation settings:**

| Setting                         | Value                                      |
| ------------------------------- | ------------------------------------------ |
| Gemini model                    | `GEMINI_MODEL`                             |
| Groq model                      | `GROQ_MODEL`                               |
| Maximum output tokens requested | 1000                                       |
| Temperature                     | Not explicitly set                         |
| JSON mode                       | Enabled                                    |
| Timeout                         | `LLM_TIMEOUT_SECONDS` (default 60 seconds) |

Groq uses its default temperature of 0.7. Gemini does not receive an explicit temperature setting.

**Output validation:**

The generated JSON is validated against `SyllabusResponse`.

The generation instructions request:

- Exactly 3 modules.
- Exactly 2 lessons in each module.
- Lesson type set to `video`.

**Failure behavior:**

- If Gemini fails, Groq is attempted.
- If both providers fail, the endpoint raises HTTP 503 with the detail `Failed to generate syllabus`.
- Successful generation returns the structured syllabus.

### 3.3 Generate Quiz

**Endpoint:** `POST /generate-quiz`

**Purpose:** Generates multiple-choice questions based on lesson content.

**Input format:**

The request uses the `QuizRequest` schema.

| Field    | Required | Description                      |
| -------- | -------- | -------------------------------- |
| `lesson` | Yes      | Lesson text, 1–10,000 characters |

The provider receives the lesson as JSON data:

`{"lesson": "<lesson text>"}`

**Provider order:**

1. Gemini
2. Groq, if the Gemini API call raises an exception

The endpoint allows up to two generation attempts.

**Generation settings:**

| Setting                         | Value                                      |
| ------------------------------- | ------------------------------------------ |
| Gemini model                    | `GEMINI_MODEL`                             |
| Groq model                      | `GROQ_MODEL`                               |
| Maximum output tokens requested | 2000                                       |
| Temperature                     | Not explicitly set                         |
| Timeout                         | `LLM_TIMEOUT_SECONDS` (default 60 seconds) |

Groq uses its default temperature of 0.7. Gemini does not receive an explicit temperature setting.

**Output validation:**

The generated response must be valid JSON and must satisfy `QuizResponse`.

Additional checks require:

- Exactly 4 questions.
- Exactly 4 options per question.
- `correct_index` must be between 0 and 3.
- Each question must include an explanation.

**Failure behavior:**

- If the Gemini API call fails, Groq is attempted.
- If Gemini returns invalid JSON or invalid quiz data, the current attempt fails and the next attempt starts with Gemini again. Groq is not automatically tried for that validation failure.
- If generation or validation fails after the available attempts, the manager returns `{"questions": []}`.
- If the Groq call itself fails during a fallback attempt, the manager returns an empty questions list.

### 3.4 Generate Flashcards

**Endpoint:** `POST /generate-flashcards`

**Purpose:** Generates study flashcards from a lesson transcript.

**Input format:**

The request uses the `FlashcardRequest` schema.

| Field        | Required | Description                                                      |
| ------------ | -------- | ---------------------------------------------------------------- |
| `transcript` | Yes      | Lesson transcript, 1–30,000 characters                           |
| `count`      | No       | Number of flashcards; defaults to 5 and must be between 5 and 10 |

The provider receives:

`{"count": <count>, "transcript": "<transcript>"}`

**Provider order:**

1. Gemini
2. Groq, if the Gemini API call raises an exception and a Groq client is available

The endpoint allows up to two generation attempts.

**Generation settings:**

| Setting                         | Value                                      |
| ------------------------------- | ------------------------------------------ |
| Gemini model                    | `GEMINI_MODEL`                             |
| Groq model                      | `GROQ_MODEL`                               |
| Maximum output tokens requested | 3000                                       |
| Temperature                     | 0.4 for Groq fallback                      |
| Timeout                         | `LLM_TIMEOUT_SECONDS` (default 60 seconds) |

Gemini does not receive an explicit temperature setting. Its provider implementation ignores the requested maximum output token argument.

**Output validation:**

The generated response must be a JSON array.

Validation checks require:

- The response must contain exactly the requested number of flashcards.
- Each flashcard must satisfy the `Flashcard` schema.
- Each card must have a valid `id`, `front`, `back`, and `hint`.
- Flashcard questions (`front`) must be unique.
- IDs are reassigned sequentially, starting from 1.

**Failure behavior:**

- If the Gemini API call fails and a Groq client is available, Groq is attempted.
- If Gemini returns invalid JSON or invalid flashcard data, the current attempt fails and the next attempt starts with Gemini again.
- If both attempts fail, the endpoint raises HTTP 503 with the detail `Failed to generate flashcards`.

### 3.5 Explain Code

**Endpoint:** `POST /explain-code`

**Purpose:** Explains, debugs, or optimizes submitted code.

**Input format:**

The request uses the `ExplainCodeRequest` schema.

| Field      | Required | Description                               |
| ---------- | -------- | ----------------------------------------- |
| `code`     | Yes      | Code to analyze, 1–20,000 characters      |
| `language` | Yes      | Programming language, 1–50 characters     |
| `mode`     | Yes      | Must be `explain`, `debug`, or `optimize` |

**Provider order:**

1. Gemini using `GEMINI_EXPLAIN_MODEL`
2. Groq using `GROQ_EXPLAIN_MODEL`, if Gemini fails

**Generation settings:**

| Setting                         | Value                                      |
| ------------------------------- | ------------------------------------------ |
| Gemini model                    | `GEMINI_EXPLAIN_MODEL`                     |
| Groq model                      | `GROQ_EXPLAIN_MODEL`                       |
| Maximum output tokens requested | 4000                                       |
| Temperature                     | 0.2                                        |
| Timeout                         | `LLM_TIMEOUT_SECONDS` (default 60 seconds) |

Gemini's provider implementation ignores the requested maximum output token argument. Groq applies the 4000-token limit.

**Output validation:**

The response must be a JSON object containing these required keys:

- `summary`
- `explanation`
- `issues`
- `suggested_code`
- `time_complexity`
- `space_complexity`

**Failure behavior:**

- If Gemini fails, Groq is attempted.
- If both providers fail, the endpoint raises HTTP 502 with the detail `Both AI providers failed to analyze the code.`

## 4. Request Validation

All five request schemas inherit from `APIRequest`.

Common validation behavior:

- Unknown additional request fields are rejected.
- String fields cannot contain only whitespace.
- Required fields must be supplied.
- Field length and allowed-value restrictions are enforced by the individual request schemas.

Request validation occurs before the endpoint's LLM generation logic.

## 5. Provider Fallback Summary

| Endpoint               | Primary provider | Groq fallback condition                                          | Final failure behavior                              |
| ---------------------- | ---------------- | ---------------------------------------------------------------- | --------------------------------------------------- |
| `/generate`            | Gemini           | Gemini generation or script validation fails                     | Background job marked failed if both providers fail |
| `/generate-syllabus`   | Gemini           | Gemini raises an exception                                       | HTTP 503                                            |
| `/generate-quiz`       | Gemini           | Gemini API call raises an exception                              | Empty questions list after failure                  |
| `/generate-flashcards` | Gemini           | Gemini API call raises an exception and Groq client is available | HTTP 503                                            |
| `/explain-code`        | Gemini           | Gemini raises an exception                                       | HTTP 502                                            |

**Important distinction:** Quiz and flashcard generation do not immediately switch to Groq when Gemini returns a response that fails JSON parsing or output validation. They retry the generation, beginning with Gemini again.

## 6. Source Code References

The behavior described in this document is implemented in:

- `backend/config.py` — provider configuration, model defaults, and timeout.
- `backend/api/v1/endpoints/lessons.py` — lesson generation endpoint.
- `backend/api/v1/endpoints/syllabus.py` — syllabus endpoint.
- `backend/api/v1/endpoints/quiz.py` — quiz endpoint.
- `backend/api/v1/endpoints/flashcards.py` — flashcard endpoint.
- `backend/api/v1/endpoints/code.py` — code explanation endpoint.
- `backend/services/providers/manager.py` — provider selection, retries, and fallback behavior.
- `backend/services/providers/base.py` — generation prompts, output validation, and generation settings.
- `backend/services/providers/gemini_provider.py` — Gemini client and generation behavior.
- `backend/services/providers/groq_provider.py` — Groq client and generation behavior.
- `backend/services/providers/validation.py` — lesson script sanitization and validation.
- `backend/schemas/lessons.py` — request and response schemas.
- `backend/services/lesson_pipeline.py` — background lesson-generation pipeline.
