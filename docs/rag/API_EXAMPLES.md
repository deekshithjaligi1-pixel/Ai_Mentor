# API Request and Response Examples

This document provides request and response examples for the currently registered and verifiable AI service endpoints.

## 1. Base URL

For local development:

```text
http://127.0.0.1:8000
```

## 2. Authentication

Protected endpoints require an OAuth 2.0 Bearer token.

```http
Authorization: Bearer <access-token>
```

These endpoints also require the AI service key:

```http
x-service-key: <AI_SERVICE_KEY>
```

- `POST /assistant/chat`
- `POST /chunk-text`

The `GET /` health endpoint is exempt from OAuth authentication.

Missing authentication configuration may return HTTP 503. Missing or invalid credentials may return HTTP 401. Insufficient OAuth scope may return HTTP 403.

## 3. Health Check

### GET /

**Example response — HTTP 200**

```json
{
  "message": "AI Lesson Generator Backend Running"
}
```

## 4. Available Voices

### GET /voices

Returns available text-to-speech voices. Optional query parameters: `language` and `gender`.

**Example request**

```http
GET /voices?language=English&gender=Female
```

**Example response**

```json
{
  "voices": [
    {
      "voice_id": "en-US-AriaNeural",
      "name": "Aria",
      "gender": "Female",
      "language": "English",
      "accent": "US",
      "description": "Clear and expressive female voice."
    },
    {
      "voice_id": "en-GB-SoniaNeural",
      "name": "Sonia",
      "gender": "Female",
      "language": "English",
      "accent": "UK",
      "description": "Bright and approachable British female voice."
    },
    {
      "voice_id": "en-IN-NeerjaNeural",
      "name": "Neerja",
      "gender": "Female",
      "language": "English",
      "accent": "India",
      "description": "Professional Indian female voice."
    }
  ]
}
```

## 5. Generate Syllabus

### POST /generate-syllabus

**Example request**

```json
{
  "course_title": "Python Programming",
  "category": "Computer Science"
}
```

**Example response**

```json
{
  "modules": [
    {
      "title": "Python Fundamentals",
      "lessons": [
        {
          "title": "Introduction to Python",
          "duration": "5 mins",
          "type": "video"
        },
        {
          "title": "Variables and Data Types",
          "duration": "10 mins",
          "type": "video"
        }
      ]
    }
  ]
}
```

The response is illustrative. Generated syllabus content depends on the configured AI provider.

## 6. Generate Quiz

### POST /generate-quiz

**Example request**

```json
{
  "lesson": "Python is a programming language. Variables store data, and functions allow reusable blocks of code."
}
```

**Example response**

```json
{
  "questions": [
    {
      "question": "What is the purpose of a variable in Python?",
      "options": ["To store data", "To repeat a loop", "To import a library", "To define a class"],
      "correct_index": 0,
      "explanation": "Variables store values that can be used and updated in a program."
    }
  ]
}
```

## 7. Generate Flashcards

### POST /generate-flashcards

**Example request**

```json
{
  "transcript": "A lesson transcript about Python programming.",
  "count": 5
}
```

**Example response**

The endpoint returns an array of flashcard objects. This is an abbreviated example:

```json
[
  {
    "id": 1,
    "front": "What is Python?",
    "back": "Python is a high-level programming language.",
    "hint": "Programming language"
  },
  {
    "id": 2,
    "front": "What is a variable?",
    "back": "A variable stores a value.",
    "hint": "Stores data"
  }
]
```

The `count` field accepts values from 5 to 10.

## 8. Explain Code

### POST /explain-code

**Example request**

```json
{
  "code": "print(\"hello\")",
  "language": "python",
  "mode": "explain"
}
```

The `mode` field supports `explain`, `debug`, and `optimize`.

**Example response**

```json
{
  "summary": "Returns a greeting.",
  "explanation": [
    {
      "line": 1,
      "code": "print(\"hello\")",
      "explanation": "Prints a greeting."
    }
  ],
  "issues": [],
  "suggested_code": "",
  "time_complexity": "O(1)",
  "space_complexity": "O(1)"
}
```

## 9. Generate Lesson

### POST /generate

**Example request**

```json
{
  "course": "Python Programming",
  "topic": "Introduction to Python",
  "celebrity": "modi",
  "language": "English",
  "preferences": {
    "explanation_type": "Simple",
    "learning_style": "Visual",
    "teaching_pace": "Moderate",
    "example_type": "Practical",
    "focus_area": "Variables and data types"
  },
  "voice_id": null,
  "gender": null,
  "speech_rate": "+0%",
  "speech_pitch": "+0Hz"
}
```

**Example response**

```json
{
  "status": "Processing",
  "filename": "<topic-based>.mp4",
  "text_file": "<topic-based>.txt",
  "audio_file": "<topic-based>.mp3",
  "jobId": "<job-id>",
  "cached": false
}
```

This endpoint starts asynchronous lesson generation. The returned job ID can be used to check progress.

## 10. Check Lesson Generation Status

### GET /status/{job_id}

Replace `{job_id}` with the ID returned by `POST /generate`.

**Example request**

```http
GET /status/example-job-id
```

**Example response — processing**

```json
{
  "status": "processing",
  "meta": {
    "timestamps": {
      "started_at": "2026-12-13T10:00:00Z"
    }
  }
}
```

An unknown job ID returns:

```json
{
  "status": "not_found"
}
```

The endpoint can also return completed or failed job details.

## 11. Retrieve Transcript

### GET /transcript/{filename}

Replace `{filename}` with the transcript filename.

**Example request**

```http
GET /transcript/python-introduction.txt
```

**Example response**

```json
{
  "content": "Python is a high-level programming language..."
}
```

If the transcript is unavailable:

```json
{
  "error": "Transcript not found"
}
```

## 12. Generate Summary

### POST /generate-summary

**Example request**

```json
{
  "topic": "Python programming"
}
```

**Example response**

```json
{
  "introduction": "Python is a high-level programming language known for its readable syntax.",
  "key_concepts": [
    "Variables and data types",
    "Control flow",
    "Functions",
    "Object-oriented programming"
  ]
}
```

## 13. Assistant Chat

### POST /assistant/chat

This endpoint requires both OAuth authentication and the AI service key.

**Example request**

```json
{
  "message": "Explain Python loops",
  "context": "Beginner student",
  "history": [
    {
      "role": "user",
      "text": "What is Python?"
    },
    {
      "role": "model",
      "text": "Python is a programming language."
    }
  ]
}
```

**Example response**

```json
{
  "reply": "Hello! How can I help?",
  "route": null,
  "error": null
}
```

Actual reply content depends on the configured assistant provider.

## 14. Split Text into Chunks

### POST /chunk-text

This endpoint requires both OAuth authentication and the AI service key. It provides a text-chunking preview.

**Example request**

```json
{
  "text": "# Python Fundamentals\n\nLearn Python fundamentals, including variables, functions, and core programming concepts.\n\n## Variables\nVariables store values.\n\n## Functions\nFunctions let you reuse code.",
  "course": "Python Fundamentals",
  "module": "Programming",
  "lesson": "Core Concepts",
  "page_range": [1, 2]
}
```

**Example response**

The endpoint returns `chunk_count` and a `chunks` array. This example shows one representative chunk.

```json
{
  "chunk_count": 3,
  "chunks": [
    {
      "index": 0,
      "text": "Learn Python fundamentals, including variables, functions, and core programming concepts.",
      "heading_path": {
        "course": "Python Fundamentals",
        "module": "Programming",
        "lesson": "Core Concepts",
        "headings": ["Python Fundamentals"]
      },
      "page_range": [1, 2],
      "token_estimate": 15,
      "content_hash": "<sha256-hash>",
      "embedding_text": "Python Fundamentals > Programming > Core Concepts"
    }
  ]
}
```

This endpoint previews text chunks. It does not represent a complete document upload, persistent storage, or retrieval API.

## 15. Validation and Error Responses

Common HTTP status codes:

| HTTP status | Meaning                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------ |
| 200         | Request succeeded                                                                          |
| 401         | Missing or invalid authentication                                                          |
| 403         | Insufficient OAuth scope                                                                   |
| 413         | Text exceeds the configured upload-size limit                                              |
| 422         | Request validation failed                                                                  |
| 503         | Required authentication configuration is unavailable or service is temporarily unavailable |

Validation errors generally include a `detail` field describing the invalid request.

## 16. Scope Notes

- These examples cover the endpoints currently registered in the AI service router.
- The examples are documentation samples, not guaranteed live provider responses.
- The lesson-generation status endpoint tracks lesson-generation jobs, not RAG ingestion jobs.
- The text-chunking endpoint provides a preview and does not implement document persistence or retrieval.
- Streaming paths mentioned in other documentation were not included because their route registrations could not be verified.
- No complete RAG document upload, retrieval, or deletion API is documented here because those endpoints could not be verified in the current implementation.
