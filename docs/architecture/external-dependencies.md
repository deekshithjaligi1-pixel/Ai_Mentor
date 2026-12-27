# External Dependency Model and Local Development Failure Boundaries

See [installation](../getting-started/installation.md), [configuration](../getting-started/environment.md) and [AI service authentication](../ai_service/authentication.md). The matrices distinguish dependencies needed at startup from dependencies used by individual features.

## 1. Runtime topology

Five applications run together, backed by shared stores and third-party services.

```mermaid
flowchart LR
    subgraph Apps
        FE["frontend :5173<br/>React + Vite"]
        BE["backend :5000<br/>user API"]
        FEA["frontendAdmin :5174"]
        BEA["backendAdmin :5001<br/>admin API"]
        AI["ai_service :8000<br/>FastAPI"]
    end

    PG[("PostgreSQL / Neon<br/>shared by both APIs")]
    RD[("Redis :6379<br/>BullMQ")]
    FF["FFmpeg<br/>(local binary)"]
    FILES[("input/*.mp4<br/>outputs/")]

    subgraph Providers["Third-party providers"]
        GEM["Gemini"]
        GRQ["Groq"]
        DID["D-ID"]
        CLD["Cloudinary"]
        FB["Firebase"]
        STR["Stripe"]
        RZP["Razorpay"]
        SMTP["SMTP"]
    end

    FE --> BE
    FEA --> BEA
    BE --> PG
    BEA --> PG
    BE --> RD
    BE --> AI
    BEA --> AI
    AI --> GEM
    AI -.-> GRQ
    AI -.-> DID
    AI -.-> CLD
    AI --> FF
    AI --> FILES
    FE --> FB
    BE --> FB
    BE --> STR
    BE --> RZP
    BE -.-> SMTP
    BE -.-> CLD
```

Solid arrows are dependencies the documentation treats as required for the path they serve.
Dashed arrows are optional or feature-specific.

Two structural facts shape the failure model:

- **One database, two writers, one schema owner.** `backend` and `backendAdmin` use the same
  database. Run `npm run db:migrate` before starting either API.
- **Each Node service validates its own `.env` independently.** There is no shared config
  file. Five `.env` files exist (`backend`, `frontend`, `backendAdmin`, `frontendAdmin`,
  `ai_service/backend`). Some values must agree across files (section 6).

---

## Runtime requirements and failure behavior

| Path                        | Dependencies                                                                                                                          | When unavailable                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Both APIs                   | One migrated PostgreSQL database, separate JWT secrets, configured web origins                                                        | Database outages prevent readiness. Apply migrations before starting either API. A hosted URL takes precedence over local settings.                                                                    |
| Learner web                 | User API URL and six Firebase web values                                                                                              | Missing and placeholder settings block Vite. Firebase Admin credentials are also needed for Google sign-in. Preserve escaped newlines in the private key.                                              |
| Admin web                   | Admin API URL, seeded or existing admin                                                                                               | Login requires an active account and the correct API.                                                                                                                                                  |
| AI requests                 | OAuth client credentials in both APIs, an issuer with RS256 and JWKS, matching audience and scope, shared service key                 | A public AI root can still be healthy while protected calls fail. See [authentication](../ai_service/authentication.md).                                                                               |
| Lesson video                | Redis, BullMQ worker, Gemini, speech provider, FFmpeg and ffprobe, requested video assets under `input/` or configured avatar service | A stopped worker can leave queued jobs pending. Jobs missing after AI restart are reported as failed. Polling errors propagate as 502 or 503.                                                          |
| Storage                     | Complete Cloudinary configuration for cloud delivery                                                                                  | When cloud delivery is unavailable the AI pipeline can serve local output. Preserve files across restarts and route protected video and transcript requests through the learner API.                   |
| Syllabus                    | AI service and generation provider                                                                                                    | Groq can provide a fallback when configured.                                                                                                                                                           |
| Email, payments and uploads | SMTP, Stripe including webhook secret, Razorpay and Cloudinary credentials for enabled integrations                                   | For development use the individual `DISABLE_EMAIL`, `DISABLE_STRIPE`, `DISABLE_RAZORPAY` and `DISABLE_CLOUDINARY` settings in the user API. A successful startup does not verify provider credentials. |

Keep the Razorpay public key in the browser aligned with the corresponding backend account. Store secrets only on the server. Keep each frontend origin aligned with the CORS settings in its own API. Configure both Node services with the same AI endpoint. For per-service details see [environment settings](../getting-started/environment.md) and [troubleshooting](../getting-started/troubleshooting.md).
