let cachedToken = null;
let cachedConfig;
let tokenExpiresAt = 0;
const pendingRequests = new Map();

export async function getAccessToken() {
  const {
    OAUTH_TOKEN_URL,
    OAUTH_CLIENT_ID,
    OAUTH_CLIENT_SECRET,
    OAUTH_SCOPE = "ai:access",
    OAUTH_AUDIENCE,
  } = process.env;

  if (!OAUTH_TOKEN_URL || !OAUTH_CLIENT_ID || !OAUTH_CLIENT_SECRET) {
    throw new Error("OAuth client configuration is missing");
  }

  const config = JSON.stringify([
    OAUTH_TOKEN_URL,
    OAUTH_CLIENT_ID,
    OAUTH_CLIENT_SECRET,
    OAUTH_SCOPE,
    OAUTH_AUDIENCE,
  ]);
  if (cachedConfig === config && cachedToken && Date.now() < tokenExpiresAt - 60000) {
    return cachedToken;
  }
  if (pendingRequests.has(config)) return pendingRequests.get(config);
  const pendingRequest = (async () => {
    const credentials = Buffer.from(`${OAUTH_CLIENT_ID}:${OAUTH_CLIENT_SECRET}`).toString("base64");
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      scope: OAUTH_SCOPE,
    });
    if (OAUTH_AUDIENCE?.trim()) body.set("audience", OAUTH_AUDIENCE.trim());

    const response = await fetch(OAUTH_TOKEN_URL, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      throw new Error(`OAuth token request failed: HTTP ${response.status}`);
    }

    const data = await response.json();

    if (
      typeof data.access_token !== "string" ||
      !data.access_token.trim() ||
      !Number.isFinite(data.expires_in) ||
      data.expires_in <= 0
    ) {
      throw new Error("OAuth provider returned an invalid token response");
    }

    cachedConfig = config;
    cachedToken = data.access_token;
    tokenExpiresAt = Date.now() + data.expires_in * 1000;

    return cachedToken;
  })();

  pendingRequests.set(config, pendingRequest);
  try {
    return await pendingRequest;
  } finally {
    pendingRequests.delete(config);
  }
}

export async function getAIServiceHeaders(serviceKey = process.env.AI_SERVICE_KEY, requestId) {
  if (typeof serviceKey !== "string" || !serviceKey.trim()) {
    throw new Error("AI service credential is not configured");
  }

  const accessToken = await getAccessToken();
  const headers = {
    Authorization: "Bearer " + accessToken,
    "x-service-key": serviceKey.trim(),
  };

  if (typeof requestId === "string" && requestId.trim()) {
    headers["X-Request-Id"] = requestId.trim();
  }

  return headers;
}
