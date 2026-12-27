# Authentication and authorization: assistant and course materials

## Status and scope

This document describes the code currently on `upstream/main` and calls out
work that is still pending. In particular, the Admin API material endpoints
from #782 and the database-backed RAG ingestion/retrieval path are not present
on this base. Recheck their routes, role guards, and SQL before opening the
documentation PR after #782 merges. This document does not describe planned
behavior as if it were already enforced.

The assistant adds **no second login system**. Learners continue to authenticate
with the User API. The Admin application has its existing, separate Admin API
login; it is not an assistant login.

## Learner assistant flow

Learner registration, password login, and Google login are handled by the
existing User API routes in
[`backend/routes/auth.js`](../../backend/routes/auth.js), which are mounted at
`/api/auth` in [`backend/server.js`](../../backend/server.js). The User API
issues its JWT in [`backend/controllers/authController.js`](../../backend/controllers/authController.js).
The learner client stores that token in `localStorage` under `token`
([`frontend/src/context/AuthContext.jsx`](../../frontend/src/context/AuthContext.jsx)).
`apiFetch` adds it as `Authorization: Bearer …` for protected User API calls;
the floating assistant sets the same header on its Axios request
([`frontend/src/lib/api.js`](../../frontend/src/lib/api.js),
[`frontend/src/components/common/FloatingAssistant.jsx`](../../frontend/src/components/common/FloatingAssistant.jsx)).

```mermaid
sequenceDiagram
    actor Learner
    participant Browser as Learner browser
    participant UserAPI as User API
    participant Auth as protect middleware
    participant Chat as chat controller
    participant AI as ai_service
    participant AuthMW as OAuth2Middleware
    participant Key as verify_service_key

    Learner->>Browser: Sign in through existing User API login
    Browser->>UserAPI: POST /api/auth/login
    UserAPI-->>Browser: User API JWT
    Note over Browser: Store JWT in localStorage["token"]
    Browser->>UserAPI: POST /api/assistant/chat<br/>Authorization: Bearer learner-JWT
    UserAPI->>Auth: Verify JWT and load User
    Auth-->>UserAPI: Attach req.user or reject
    UserAPI->>Chat: Validate request and process assistant request
    opt courseId supplied
        Chat->>Chat: Require existing, published course and authorize access

            end
    Chat->>AI: message, history, context, verified courseId/userId<br/>OAuth Bearer + x-service-key
    AI->>AuthMW: Validate OAuth access token
    AuthMW-->>AI: Allow or reject
    AI->>Key: Validate x-service-key on /assistant/chat
    Key-->>AI: Allow or reject
    AI-->>Chat: Assistant response
    Chat-->>Browser: Assistant response
```

### Checks and data crossing the service boundary

1. `POST /api/assistant/chat` is protected by `protect`, rate-limited, and
   validated before `chatWithAssistant` runs
   ([`backend/routes/assistantRoutes.js`](../../backend/routes/assistantRoutes.js)).
2. `protect` requires a Bearer JWT, verifies it with `JWT_SECRET`, loads the
   current User record, rejects blocked users, rejects tokens issued before a
   password change, and checks session revocation when the token has a session
   id ([`backend/middleware/authMiddleware.js`](../../backend/middleware/authMiddleware.js)).
   User JWTs are issued with a 30-day expiry
   ([`backend/controllers/authController.js`](../../backend/controllers/authController.js)).
3. If `courseId` is supplied, the chat controller calls
   `authorizeCourseAccess` before forwarding the request. That helper requires
   a positive integer id, an existing course with `status === "published"`,
   and a positive entitlement result. Malformed `courseId` input is rejected
   with 400 by the request schema; an unknown or unpublished course returns
   404; an existing published course without entitlement returns 403. If
   `courseId` is omitted, no course-specific authorization check runs
   ([`backend/controllers/chatController.js`](../../backend/controllers/chatController.js),
   [`backend/utils/courseAccess.js`](../../backend/utils/courseAccess.js),
   [`backend/schemas/chatSchema.js`](../../backend/schemas/chatSchema.js)).
   The `/context` endpoint applies the same course authorization when its
   optional `courseId` query parameter is supplied
   ([`backend/controllers/chatController.js`](../../backend/controllers/chatController.js)).
4. The shared course entitlement rule is:
   - unauthenticated users are denied;
   - a user with a non-active `status` is denied when that field is present;
   - `admin` and `superadmin` can access any **published** course;
   - any authenticated user can access a free course when
     `Number(course.priceValue) === 0`;
   - paid courses require a matching `courseId` in `user.purchasedCourses`.

   The helper is `hasCourseEntitlement` in
   [`backend/utils/courseAccess.js`](../../backend/utils/courseAccess.js).
   `authorizeCourseAccess` applies the existence and published-status checks
   before it returns an authorized course id.

5. The User API forwards the message, history, constructed user context, the
   verified `courseId` (if supplied), and authenticated `userId` to
   `ai_service`. It does **not** forward the learner's JWT. Its outgoing
   headers are created by `getAIServiceHeaders`, which obtains a service OAuth
   access token and adds `x-service-key`
   ([`backend/controllers/chatController.js`](../../backend/controllers/chatController.js),
   [`backend/services/assistantAIService.js`](../../backend/services/assistantAIService.js),
   [`shared/server/ai-client.mjs`](../../shared/server/ai-client.mjs)).
6. The FastAPI assistant request schema accepts `courseId` and `userId`, but
   the current `generate_assistant_response` implementation uses only
   `message`, `history`, and `context`. It does not retrieve course chunks or
   independently authorize those identifiers
   ([`ai_service/backend/schemas/assistant.py`](../../ai_service/backend/schemas/assistant.py),
   [`ai_service/backend/services/assistant_service.py`](../../ai_service/backend/services/assistant_service.py)).

### Course access differences still present

The assistant rule above is the shared helper's rule. It is not identical to
every older course path:

- `getCourseLearningData` allows an `admin` but does not explicitly allow a
  `superadmin` unless that user is enrolled or the course is free. It rejects
  disabled and deleted courses, but does not require the course to be
  published. The assistant helper allows both admin roles and requires a
  published course
  ([`backend/controllers/courseController.js`](../../backend/controllers/courseController.js),
  [`backend/utils/courseAccess.js`](../../backend/utils/courseAccess.js)).
- AI video generation uses `hasCourseEntitlement` directly and does not call
  the database-backed `authorizeCourseAccess` check for course existence and
  publication. It also calls the entitlement helper without loading/passing a
  course, so the helper's free-course exception is not applied to a
  non-purchasing learner on those paths. Track any correction separately from
  this documentation-only change
  ([`backend/routes/aiRoutes.js`](../../backend/routes/aiRoutes.js),
  [`backend/utils/courseAccess.js`](../../backend/utils/courseAccess.js)).

These are existing differences; this document does not change application
behavior.

## Admin login, roles, and materials endpoints

The Admin web app posts credentials to `/api/admin/login` and stores the
returned token in its own origin's `localStorage`
([`frontendAdmin/src/pages/LoginPage.jsx`](../../frontendAdmin/src/pages/LoginPage.jsx)).
Its API helper attaches that token as a Bearer header
([`frontendAdmin/src/utils/api.js`](../../frontendAdmin/src/utils/api.js)).
The Admin API loads an `Admin` record after JWT verification, rejects
`on-hold` accounts and tokens predating a password change
([`backendAdmin/middleware/adminAuthMiddleware.js`](../../backendAdmin/middleware/adminAuthMiddleware.js)).
The Admin model has `admin` and `superadmin` roles
([`backendAdmin/models/Admin.js`](../../backendAdmin/models/Admin.js)).

Existing routes use `protectAdmin` for either authenticated Admin role and
add `superAdminOnly` where a superadmin-only action is required, including
hard-deleting a course
([`backendAdmin/routes/adminRoutes.js`](../../backendAdmin/routes/adminRoutes.js),
[`backendAdmin/controllers/courseController.js`](../../backendAdmin/controllers/courseController.js)).

**Material-route status on this base:** the Admin UI calls
`POST /api/admin/courses/:courseId/materials`,
`GET /api/admin/courses/:courseId/materials`, and
`DELETE /api/admin/courses/:courseId/materials/:materialId`, attaching its
Admin Bearer token
([`frontendAdmin/src/utils/api.js`](../../frontendAdmin/src/utils/api.js)).
However, those endpoints are not registered in
[`backendAdmin/routes/adminRoutes.js`](../../backendAdmin/routes/adminRoutes.js)
on this base, so the Admin API does not yet authenticate, authorize, or process
these material operations. The exact role rules for material upload, listing,
and deletion cannot be asserted until #782 is merged and its route middleware
is reviewed. In particular, do not infer that material deletion is
superadmin-only merely because hard course deletion is.

```mermaid
sequenceDiagram
    actor Admin
    participant Browser as Admin browser
    participant AdminAPI as Admin API
    participant Guard as protectAdmin / role guard
    participant AI as ai_service

    Admin->>Browser: Sign in through existing Admin login
    Browser->>AdminAPI: POST /api/admin/login
    AdminAPI-->>Browser: Admin JWT
    Note over Browser: Store token in Admin origin localStorage
    Browser->>AdminAPI: Upload / list / delete material<br/>Authorization: Bearer admin-JWT
    alt Current base
        AdminAPI-->>Browser: 404 — material route is not registered
    else After #782 and its prerequisites merge
        AdminAPI->>Guard: Verify Admin JWT and final material-role policy
        Guard-->>AdminAPI: Allow or reject
        AdminAPI->>AI: Ingestion / removal request with service credentials
        Note over AdminAPI,AI: Planned path only on this base;<br/>review merged service route and headers.
    end
```

The current UI accepts `.pdf`, `.txt`, `.doc`, and `.docx`, while the
description of #782 proposes a server allow-list of `.txt`, `.md`, and `.pdf`.
Confirm and align the actual server validation and UI after #782 lands
([`frontendAdmin/src/components/CourseMaterialsPanel.jsx`](../../frontendAdmin/src/components/CourseMaterialsPanel.jsx)).

## Service-to-service authentication

The service-key header is **`x-service-key`**. The User API reads
`AI_SERVICE_KEY`; its shared helper adds the trimmed key alongside an OAuth
Bearer access token (`OAUTH_TOKEN_URL`, client id/secret, and scope)
([`shared/server/ai-client.mjs`](../../shared/server/ai-client.mjs),
[`backend/.env.example`](../../backend/.env.example)).
`ai_service` reads the same `AI_SERVICE_KEY` setting
([`ai_service/backend/config.py`](../../ai_service/backend/config.py)).
The verifier compares the supplied header with the configured value using
`hmac.compare_digest`; missing or incorrect values receive a generic 401, and
an unset server-side key results in 503
([`ai_service/backend/utils/service_auth.py`](../../ai_service/backend/utils/service_auth.py)).

The FastAPI service also validates the OAuth Bearer token through
`OAuth2Middleware` for HTTP routes, except the public `GET /` health endpoint
and CORS `OPTIONS` preflights. The middleware checks token signature, issuer,
audience, expiry, and the configured scope
([`ai_service/backend/oauth_auth.py`](../../ai_service/backend/oauth_auth.py),
[`ai_service/backend/main.py`](../../ai_service/backend/main.py)).

The service-key dependency is currently attached to `/assistant/chat` and
`/chunk-text`. Other existing AI routes are not yet protected by this
**service-key check**, although they still pass through the OAuth middleware.
`/assistant/chat` and `/chunk-text` are registered in
[`ai_service/backend/api/v1/router.py`](../../ai_service/backend/api/v1/router.py);
the dependencies are in
[`ai_service/backend/api/v1/endpoints/assistant.py`](../../ai_service/backend/api/v1/endpoints/assistant.py)
and
[`ai_service/backend/api/v1/endpoints/chunking.py`](../../ai_service/backend/api/v1/endpoints/chunking.py).
The User API's environment validator only warns when `AI_SERVICE_KEY` is
missing ([`backend/env-validator.js`](../../backend/env-validator.js)).
On the Python side, startup rejects a missing or placeholder key when
`RAG_ENABLED` is true ([`ai_service/backend/config.py`](../../ai_service/backend/config.py)).

**Rotation guidance:** generate a new high-entropy value and deploy the same
new value to the User API and `ai_service` as a coordinated change. The
current verifier accepts one configured value and has no overlap/dual-key
rotation window, so changing only one service will break calls to endpoints
that enforce the key. Keep the value in deployment secrets or local
environment files; never put the value in this document, source control, or
logs. The code references that support this procedure are
[`backend/.env.example`](../../backend/.env.example),
[`ai_service/backend/.env.example`](../../ai_service/backend/.env.example),
[`shared/server/ai-client.mjs`](../../shared/server/ai-client.mjs), and
[`ai_service/backend/utils/service_auth.py`](../../ai_service/backend/utils/service_auth.py).

## Course isolation and retrieval status

The first authorization layer for assistant requests with a course id is the
User API's database-backed `authorizeCourseAccess` check. It requires an
existing, published course and applies the shared entitlement rule before
forwarding a normalized course id
([`backend/controllers/chatController.js`](../../backend/controllers/chatController.js),
[`backend/utils/courseAccess.js`](../../backend/utils/courseAccess.js)).

The intended second layer is a course predicate in the retrieval SQL itself:
retrieval must constrain candidate chunks to the already-authorized course id,
so a missed or bypassed API check cannot return another course's chunks.
**That SQL filter is not present on this base.** There is no vector retrieval
query or RAG storage table implementation here; the current AI-service
`/chunk-text` route chunks submitted text and returns chunks, but does not
persist or retrieve them
([`ai_service/backend/api/v1/endpoints/chunking.py`](../../ai_service/backend/api/v1/endpoints/chunking.py),
[`ai_service/backend/utils/text_chunker.py`](../../ai_service/backend/utils/text_chunker.py)).
The schema/index work is tracked by #771, and the ingestion endpoints by #781;
both are still open. Therefore, do not state that course isolation is already
enforced by a retrieval SQL predicate until the retrieval implementation is
merged and its query is cited here.

Other related limits visible in the current code:

- The assistant forwards verified `courseId` and `userId`, but the current
  `ai_service` assistant implementation does not use either to filter data
  ([`backend/services/assistantAIService.js`](../../backend/services/assistantAIService.js),
  [`ai_service/backend/services/assistant_service.py`](../../ai_service/backend/services/assistant_service.py)).
- `POST /api/ai/chunk-text` is protected by learner `protect` and schema
  validation, not an Admin-role guard; the Python `/chunk-text` endpoint
  requires both OAuth authentication and the service key
  ([`backend/routes/aiRoutes.js`](../../backend/routes/aiRoutes.js),
  [`ai_service/backend/api/v1/endpoints/chunking.py`](../../ai_service/backend/api/v1/endpoints/chunking.py)).
- Admin material upload, list, and delete authorization cannot be verified
  until the Admin API routes in #782 are merged.

## Follow-up before the documentation PR

After #782 merges, inspect its final routes and middleware and update this
document with the actual admin role matrix and ingestion sequence. Also inspect
the merged storage and retrieval code for the exact course-id SQL predicate.
If that predicate or the assistant's use of the verified course id is still
absent, record that implementation gap separately rather than describing it as
an enforced control.
