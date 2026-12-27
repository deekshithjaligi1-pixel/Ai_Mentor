# Learner API reference

## 📡 API Endpoints

### Auth — `/api/auth`

| Method | Endpoint                 | Description                                    |
| ------ | ------------------------ | ---------------------------------------------- |
| `POST` | `/register`              | Register a new user (email + password)         |
| `POST` | `/login`                 | Login with email & password → returns JWT      |
| `POST` | `/google-login`          | Login/register via Firebase Google OAuth token |
| `POST` | `/forgot-password`       | Send password reset email                      |
| `POST` | `/reset-password/:token` | Reset password using token from email          |

### Users — `/api/users`

| Method | Endpoint              | Description                       | Auth |
| ------ | --------------------- | --------------------------------- | ---- |
| `GET`  | `/profile`            | Get current user profile          | ✅   |
| `PUT`  | `/profile`            | Update name, bio, profile picture | ✅   |
| `POST` | `/purchase/:courseId` | Purchase a course                 | ✅   |

### Courses — `/api/courses`

| Method | Endpoint | Description                     |
| ------ | -------- | ------------------------------- |
| `GET`  | `/`      | List all courses                |
| `GET`  | `/:id`   | Get course details with lessons |

### AI Video — `/api/ai`

| Method | Endpoint                     | Description                                                                                                         | Auth |
| ------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---- |
| `POST` | `/generate-video`            | Generate an AI lesson video (with DB caching)                                                                       | ✅   |
| `GET`  | `/status/:jobId`             | Poll generation job status                                                                                          | ✅   |
| `GET`  | `/transcript/:filename`      | Fetch transcript text (with DB caching)                                                                             | —    |
| `GET`  | `/video/:courseId/:filename` | Proxy video stream from AI service (must be enrolled in `courseId`; 404 if the file does not belong to that course) | ✅   |

### Community — `/api/community`

| Method | Endpoint | Description          | Auth |
| ------ | -------- | -------------------- | ---- |
| `GET`  | `/`      | List community posts | ✅   |
| `POST` | `/`      | Create a new post    | ✅   |

### Analytics — `/api/analytics`

| Method | Endpoint | Description                     | Auth |
| ------ | -------- | ------------------------------- | ---- |
| `GET`  | `/`      | Get learning analytics for user | ✅   |

### Sidebar — `/api/sidebar`

| Method | Endpoint | Description                 | Auth |
| ------ | -------- | --------------------------- | ---- |
| `GET`  | `/`      | Get sidebar navigation data | ✅   |

---

## 🔒 Authentication Flow

1. User registers or logs in → server returns a **JWT** (30-day expiry).
2. Frontend stores the JWT and sends it in every protected request as:
   ```
   Authorization: Bearer <token>
   ```
3. The `authMiddleware.js` `protect` function verifies the token and attaches the full `req.user` object to protected routes.

---

## 🚨 API Error Response Schema

The backend now uses a single public error envelope for API failures. All application and validation errors are returned in this shape:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": []
  }
}
```

### Fields

- `success`: Always `false` for failed responses.
- `error.code`: Stable machine-readable code such as `VALIDATION_ERROR`, `UNAUTHORIZED`, `NOT_FOUND`, or `INTERNAL_SERVER_ERROR`.
- `error.message`: Public-safe error summary intended for clients and UI display.
- `error.details`: Always an array. Validation details, field metadata, or other structured notes are placed here when available; otherwise it is `[]`.

### Implemented error classes and status mappings

The shared error utility in `backend/utils/error.js` defines the project-wide custom errors:

| Error class         |      HTTP status | Stable code             | Typical use                                 |
| ------------------- | ---------------: | ----------------------- | ------------------------------------------- |
| `AppError`          | `500` by default | `INTERNAL_SERVER_ERROR` | Generic unexpected failures                 |
| `UnauthorizedError` |            `401` | `UNAUTHORIZED`          | Missing/invalid auth or expired credentials |
| `BadRequestError`   |            `400` | `BAD_REQUEST`           | Invalid request data or bad inputs          |
| `ForbiddenError`    |            `403` | `FORBIDDEN`             | Permission denied                           |
| `ConflictError`     |            `409` | `CONFLICT`              | Duplicate or state-conflict conditions      |
| `NotFoundError`     |            `404` | `NOT_FOUND`             | Missing resource                            |
| `ValidationError`   |            `400` | `VALIDATION_ERROR`      | Validation failures with structured details |

Additional parser and payload-level errors are handled by the global middleware:

| Condition            | HTTP status | Code                    |
| -------------------- | ----------: | ----------------------- |
| Malformed JSON       |       `400` | `INVALID_JSON`          |
| Oversized payload    |       `413` | `PAYLOAD_TOO_LARGE`     |
| Unmatched route      |       `404` | `ROUTE_NOT_FOUND`       |
| Unexpected exception |       `500` | `INTERNAL_SERVER_ERROR` |

### Controller usage

Controllers should raise custom application errors instead of returning ad hoc JSON objects. The project convention is:

```js
import { BadRequestError, forwardError } from "../utils/error.js";

export const updateUserProfile = async (req, res, next) => {
  try {
    const { name } = req.body;

    if (!name) {
      return forwardError(next, res, new BadRequestError("Name is required"));
    }

    // ... business logic ...
    return res.status(200).json({ success: true, data: updatedUser });
  } catch (error) {
    return next(error);
  }
};
```

This pattern keeps the controller logic simple while the shared error utilities produce the standardized error payload.

### Global error handling behavior

The global middleware in `backend/middleware/errorMiddleware.js` handles all thrown and forwarded application errors:

- `entity.too.large` → `413` with `PAYLOAD_TOO_LARGE`
- `entity.parse.failed` → `400` with `INVALID_JSON`
- `AppError` and subclasses → use their status code and error code
- Unknown exceptions → respond with `500` and the generic public message `Internal Server Error`

The `toErrorPayload()` helper ensures the response is shaped as:

```json
{
  "success": false,
  "error": {
    "code": "...",
    "message": "...",
    "details": []
  }
}
```

Server-side diagnostics are still written to the console with the original error metadata, stack trace, and internal message for debugging, but the HTTP response remains public-safe and never exposes stack traces, database internals, tokens, or secrets.

### Validation details and public safety

Validation and business-rule failures can include structured details arrays, for example when a request is rejected for multiple invalid fields. The response still stays public-safe because the API only exposes the validated message, stable code, and details that are already considered safe to return.

Unexpected exceptions are not leaked to clients. Instead, the generic public message is returned and the detailed error is logged on the server.

### Not found and unmatched routes

Two different 404 cases are intentionally distinguished:

- `NotFoundError` in a controller: resource missing (`NOT_FOUND`)
- Unmatched route middleware: route not defined (`ROUTE_NOT_FOUND`)

This ensures API clients can tell whether a resource is absent versus a route is simply not implemented.

### Third-party or external integrations

The main backend does not expose provider-specific webhook payloads or third-party stack traces in client responses. External AI-service failures are handled internally with sanitized public messages, while the detailed provider failure is preserved only in server logs.

---

## 🤖 AI Video Caching

The AI route (`/api/ai/generate-video`) implements a **cache-first** strategy:

1. Check the `AIVideo` table for an existing record matching `(courseId, lessonId, celebrity)`.
2. If found, verify the video still exists in the AI service.
3. If the cache is valid → return immediately (no generation cost).
4. If cache is stale/missing → call the Python AI service, then save the result to the DB.
5. When the job completes and a Cloudinary URL is available, it is persisted to the `AIVideo` record for CDN serving.

---

## 📁 Upload Storage & Retention Policy

- **Local development (`backend/uploads/`):** `backend/server.js` serves `backend/uploads/` at `/uploads` (`express.static`). Only `backend/uploads/.gitkeep` is tracked in Git; all runtime user uploads are excluded via `/backend/uploads/*` in the root `.gitignore`.
- **Production storage:** Production deployments should not store user uploads on ephemeral local container disk. Configure managed object/CDN storage (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) for persistent media delivery and retention.
- **Git-history assessment (Issue #153):** The three previously tracked files (`1779936218945.jpg` [0 bytes], `1790528175483.png`, `1790528265274.png`) were untracked via `git rm --cached`. Because `1790528175483.png` and `1790528265274.png` contain personal photos (committed in `a27243d`), maintainers should coordinate a history rewrite (`git filter-repo --invert-paths --path backend/uploads/1790528175483.png --path backend/uploads/1790528265274.png`) if full removal from clone history is required.

## Calendar Tasks — `/api/calendar`

| Method   | Endpoint       | Description                                     | Auth |
| -------- | -------------- | ----------------------------------------------- | ---- |
| `GET`    | `/`            | List the authenticated learner's active tasks   | Yes  |
| `POST`   | `/`            | Create a task for the authenticated learner     | Yes  |
| `PUT`    | `/:id`         | Update one of the learner's active tasks        | Yes  |
| `DELETE` | `/:id`         | Soft-delete one of the learner's active tasks   | Yes  |
| `POST`   | `/:id/restore` | Restore one of the learner's soft-deleted tasks | Yes  |

Deleted tasks are omitted from normal reads and cannot be updated or deleted again. Delete and restore are owner-scoped; a task belonging to another learner is returned as not found. Restoring an active task returns `400`, and invalid PostgreSQL UUIDs return `400`.
