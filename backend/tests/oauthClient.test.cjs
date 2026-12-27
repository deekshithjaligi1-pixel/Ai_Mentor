const { test } = require("node:test");
const assert = require("node:assert/strict");

let testId = 0;

async function loadClient() {
  return import(`../../shared/server/ai-client.mjs?test=${++testId}`);
}

function configure() {
  process.env.OAUTH_TOKEN_URL = "https://issuer.example/token";
  process.env.OAUTH_CLIENT_ID = "test-client";
  process.env.OAUTH_CLIENT_SECRET = "test-secret";
  process.env.OAUTH_SCOPE = "ai:access";
}

test("fetches and caches access token", async (t) => {
  configure();
  let calls = 0;

  global.fetch = async () => {
    calls++;
    return {
      ok: true,
      json: async () => ({ access_token: "test-token", expires_in: 3600 }),
    };
  };
  t.after(() => delete global.fetch);

  const { getAccessToken } = await loadClient();

  assert.equal(await getAccessToken(), "test-token");
  assert.equal(await getAccessToken(), "test-token");
  assert.equal(calls, 1);
});

test("rejects missing OAuth configuration", async () => {
  delete process.env.OAUTH_TOKEN_URL;
  delete process.env.OAUTH_CLIENT_ID;
  delete process.env.OAUTH_CLIENT_SECRET;

  const { getAccessToken } = await loadClient();

  await assert.rejects(getAccessToken(), /configuration is missing/);
});

test("rejects unsuccessful token response", async (t) => {
  configure();

  global.fetch = async () => ({ ok: false, status: 401 });
  t.after(() => delete global.fetch);

  const { getAccessToken } = await loadClient();

  await assert.rejects(getAccessToken(), /HTTP 401/);
});

test("shares simultaneous token requests", async (t) => {
  configure();
  let calls = 0;

  global.fetch = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 30));
    return {
      ok: true,
      json: async () => ({ access_token: "shared-token", expires_in: 3600 }),
    };
  };
  t.after(() => delete global.fetch);

  const { getAccessToken } = await loadClient();

  const results = await Promise.all([getAccessToken(), getAccessToken(), getAccessToken()]);

  assert.deepEqual(results, ["shared-token", "shared-token", "shared-token"]);
  assert.equal(calls, 1);
});

test("AI requests use both credentials and isolate access tokens by scope", async (t) => {
  configure();
  const { getAIServiceHeaders } = await loadClient();
  const previousFetch = global.fetch;
  t.after(() => {
    global.fetch = previousFetch;
    configure();
  });
  global.fetch = async (_url, { body }) =>
    Response.json({ access_token: body.get("scope"), expires_in: 3600 });
  await assert.rejects(getAIServiceHeaders(" "), /credential/);
  const first = getAIServiceHeaders("service");
  process.env.OAUTH_SCOPE = "different";
  const second = getAIServiceHeaders("service");
  assert.deepEqual(await first, { Authorization: "Bearer ai:access", "x-service-key": "service" });
  assert.equal((await second).Authorization, "Bearer different");
  delete process.env.OAUTH_CLIENT_SECRET;
  await assert.rejects(getAIServiceHeaders("service"), /configuration is missing/);
});
