## OAuth2 Service Authentication

The AI Service protects API endpoints and static video/transcript routes using OAuth2 Bearer tokens.

### Configuration

Configure these environment variables:

- `OAUTH_ISSUER`: Expected JWT issuer.
- `OAUTH_AUDIENCE`: Expected token audience.
- `OAUTH_JWKS_URL`: Provider JWKS endpoint.
- `OAUTH_REQUIRED_SCOPE`: Required permission (default: `ai:access`).
- `CORS_ALLOWED_ORIGINS`: Comma-separated allowed frontend origins.

### Token requirements

- JWT signature must use RS256.
- Issuer and audience must match configuration.
- Token must contain valid expiry, issuer and audience claims.
- Token must include the required scope.

### Error responses

For shared HTTP status-code conventions and response examples, see [Error conventions](error-conventions.md).

- `401`: Missing or invalid token.
- `403`: Insufficient permissions.
- `503`: OAuth authentication is not configured or provider is unavailable.

### Authorization provider

Configure the actual OAuth2 authorization provider before production deployment. Do not use placeholder credentials in production.

## Calling the service from Node

`GET /` and preflight requests are public. All other HTTP requests including Swagger, streaming and transcripts require a service Bearer token. The assistant and chunk-text routes additionally compare the `x-service-key` header against `AI_SERVICE_KEY`. Both Node APIs use the same [client](../../shared/server/ai-client.mjs) to send both headers. They do not forward a learner token.

Set `OAUTH_TOKEN_URL`, `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_SCOPE`, `OAUTH_AUDIENCE`, `AI_SERVICE_URL` and `AI_SERVICE_KEY` on each API. The client includes `OAUTH_AUDIENCE` in the client-credentials token request when configured (required by Auth0 for a custom API). The issuer must grant the configured audience and scope, and the AI service must validate that same audience. The client shares pending token requests and refreshes before expiry. Configure the same service key in FastAPI. Never put service credentials in a Vite variable.

The default scope is `ai:access`. A successful root request only proves liveness. Use `npm run smoke` to check authenticated docs access. A missing or incorrect additional service key returns 401, or 503 if the server has no key configured. When RAG is enabled the server validates its key at startup.
