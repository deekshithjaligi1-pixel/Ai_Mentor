// Use a mock issuer to prime the real client before isolated provider tests.
import { getAccessToken } from "./ai-client.mjs";
Object.assign(process.env, {
  OAUTH_TOKEN_URL: "https://issuer.invalid/token",
  OAUTH_CLIENT_ID: "fixture",
  OAUTH_CLIENT_SECRET: "fixture",
});
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async () => Response.json({ access_token: "fixture-token", expires_in: 3600 });
  await getAccessToken();
} finally {
  globalThis.fetch = originalFetch;
}
