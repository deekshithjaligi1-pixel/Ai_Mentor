# Distributed AI Rate Limiting

The AI service uses Redis-backed distributed rate limiting to enforce request quotas across multiple service instances.

## Configuration

Configure these environment variables:

| Variable                       |                    Default | Description                                |
| ------------------------------ | -------------------------: | ------------------------------------------ |
| `REDIS_URL`                    | `redis://localhost:6379/0` | Shared Redis connection URL                |
| `AI_RATE_LIMIT_WINDOW_SECONDS` |                       `60` | Rate-limit window duration                 |
| `AI_INTERACTIVE_RATE_LIMIT`    |                       `30` | Interactive generation requests per window |
| `AI_LESSON_RATE_LIMIT`         |                        `5` | Lesson-generation requests per window      |

All numeric settings must be positive integers. Redis must be available when the AI service starts.

## Rate Limits

| Request category                                                               |                      Limit |
| ------------------------------------------------------------------------------ | -------------------------: |
| Interactive generation (syllabus, quiz, flashcards, summary, code explanation) | 30 requests per 60 seconds |
| Lesson generation                                                              |  5 requests per 60 seconds |

Lesson cache hits do not consume the lesson-generation quota.

The Redis Lua script performs the counter increment and expiration atomically, allowing multiple AI service instances to share the same limits.

## Error Responses

- **429 Too Many Requests**: The configured quota has been exceeded. The response includes a `Retry-After` header indicating when the client can retry.
- **503 Service Unavailable**: Redis is unavailable or rate limiting cannot be performed. Requests fail closed; the service does not bypass rate limiting.

## Identity and Quota Scope

The limiter uses verified OAuth client identity claims when available. It does not store raw bearer tokens in Redis keys.

The current Node-to-Python integration uses a shared client-credentials OAuth identity and does not forward an individual learner identity. Consequently, quotas are shared by requests using that service identity rather than enforced separately per learner.

## Deployment Notes

- All AI service instances must use the same Redis deployment and compatible rate-limit configuration.
- Keep application instance clocks synchronized because fixed-window buckets use Unix time.
- Protect the Redis connection and credentials using deployment secrets.
