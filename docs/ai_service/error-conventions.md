# FastAPI Error Conventions

This document describes the shared HTTP error conventions used by the FastAPI AI service. Endpoint-specific behavior is documented separately where it differs from these conventions.

## Response formats

FastAPI does not use one custom error envelope across all endpoints. The response format depends on the error source.

### HTTPException and authentication errors

Errors raised through FastAPI `HTTPException` and the OAuth middleware use a JSON response with a `detail` field.

Example:

```json
{
  "detail": "Invalid service authentication."
}
```

The detail message varies by endpoint and failure type.

OAuth authentication failures with status 401 also include the `WWW-Authenticate: Bearer` response header.

### Request validation errors (422)

FastAPI's default request validation response contains a `detail` array. Each item describes a validation failure.

Example:

```json
{
  "detail": [
    {
      "loc": ["body", "field_name"],
      "msg": "Field required",
      "type": "missing"
    }
  ]
}
```

The location, message, and error type depend on the submitted request.

## HTTP status codes

| Status | Convention                                                               | AI service behavior                                                                                                                                |
| ------ | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | Bad Request: invalid input or request conditions.                        | No explicit shared FastAPI handler for 400 was found in the inspected implementation.                                                              |
| 401    | Unauthorized: credentials are missing or invalid.                        | Used for missing or invalid OAuth Bearer tokens and service keys.                                                                                  |
| 403    | Forbidden: caller does not have the required permission.                 | OAuth middleware returns 403 when the required scope is missing.                                                                                   |
| 404    | Not Found: requested resource does not exist.                            | Static video and transcript file routes return 404 when the requested file is unavailable.                                                         |
| 422    | Unprocessable Entity: request data does not satisfy the endpoint schema. | FastAPI's default request validation response.                                                                                                     |
| 429    | Too Many Requests: a rate limit has been exceeded.                       | No explicit shared FastAPI 429 handler was found. Node API rate-limit behavior does not apply automatically.                                       |
| 500    | Internal Server Error: unexpected server-side failure.                   | No custom shared 500 response handler was found. Internal exception details should not be exposed.                                                 |
| 502    | Bad Gateway: an upstream provider failure prevents the operation.        | Code explanation returns 502 when both configured AI providers fail.                                                                               |
| 503    | Service Unavailable: service or required dependency is unavailable.      | Used for missing authentication configuration, unavailable OAuth provider, service shutdown, busy generation queue, and certain provider failures. |

The 400 and 429 entries describe general HTTP conventions, not confirmed responses from the inspected FastAPI handlers.

## Error categories

### Validation errors

Use 422 for request data that fails FastAPI schema validation. The response normally contains a `detail` array describing invalid fields.

### Authentication errors

Use 401 when credentials are missing or invalid.

Examples include a missing or invalid OAuth Bearer token and a missing or incorrect service key.

### Authorization errors

Use 403 when authentication succeeds but the caller does not have the required OAuth scope.

A missing or invalid service key is an authentication failure (401), not an OAuth scope failure (403).

### Provider errors

Use the status returned by the endpoint when an upstream AI provider fails. Do not assume all provider failures use the same status.

For example, code explanation returns 502 when both AI providers fail, while certain syllabus, flashcard, and summary generation failures return 503.

### Infrastructure and service availability errors

Use 503 when the service or a required dependency is unavailable.

Examples include missing authentication configuration, an unavailable OAuth provider, service shutdown, and a busy generation queue.

Unexpected unhandled server errors are generally represented by 500. Clients must not receive internal exception details or credentials.

## Endpoint-specific behavior

Some endpoints have additional response behavior outside the shared status-code list.

For example, the chunk-text endpoint can return 413 when submitted text exceeds the configured document size limit.

RAG assistant endpoints may return HTTP 200 with an error classification in the response body for fallback responses. Clients must inspect the endpoint-specific response fields.

Refer to the individual endpoint documentation for these details.

## Documentation scope

This reference describes the FastAPI AI service. It does not define the response conventions of the separate Node.js or Express APIs.

Those APIs may use different response envelopes and status-code behavior.
