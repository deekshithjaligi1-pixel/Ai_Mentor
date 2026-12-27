import { captureLogs } from "./helpers/captureLogs.js";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";

const { default: User } = await import("../models/User.js");
const { admin, protect, optionalProtect } = await import("../middleware/authMiddleware.js");
const { getSessions, revokeSession, updateSessionAlias } =
  await import("../controllers/authController.js");
const { default: validate } = await import("../middleware/validate.js");
const { updateSessionAliasSchema } = await import("../schemas/authSchema.js");
const SECRET = "middleware-test-secret";
const originalFindByPk = User.findByPk;
const originalSecret = process.env.JWT_SECRET;

const invoke = async (middleware, { authorization, user } = {}) => {
  const req = { headers: {}, user };
  if (authorization !== undefined) req.headers.authorization = authorization;
  const result = { statusCode: 200, body: undefined, nextCalls: 0 };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  await middleware(req, res, () => {
    result.nextCalls += 1;
  });
  return { req, result };
};

const quietErrors = async (callback) => {
  const original = console.error;
  console.error = () => {};
  try {
    return await callback();
  } finally {
    console.error = original;
  }
};

before(() => {
  process.env.JWT_SECRET = SECRET;
});
beforeEach(() => {
  User.findByPk = async () => null;
  process.env.JWT_SECRET = SECRET;
});
after(() => {
  User.findByPk = originalFindByPk;
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

test("protect rejects a request without a bearer token", async () => {
  const { result } = await invoke(protect);
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "UNAUTHORIZED", message: "Not authorized, no token", details: [] },
  });
  assert.equal(result.nextCalls, 0);
});

test("protect rejects a malformed or invalid token", async () => {
  const { result } = await quietErrors(() =>
    invoke(protect, { authorization: "Bearer invalid-token" }),
  );
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "UNAUTHORIZED", message: "Not authorized, token failed", details: [] },
  });
});

test("protect returns a generic 500 when auth configuration is missing", async () => {
  delete process.env.JWT_SECRET;
  const { result } = await invoke(protect, { authorization: "Bearer any-token" });
  assert.equal(result.statusCode, 503);
  assert.deepEqual(result.body, {
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Authentication temporarily unavailable",
      details: [],
    },
  });
});

test("protect rejects an expired token", async () => {
  const token = jwt.sign({ id: "user-1" }, SECRET, { expiresIn: -1 });
  const { result } = await quietErrors(() => invoke(protect, { authorization: `Bearer ${token}` }));
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "UNAUTHORIZED", message: "Not authorized, token failed", details: [] },
  });
});

test("protect rejects a valid token when the user no longer exists", async () => {
  const token = jwt.sign({ id: "missing-user" }, SECRET);
  const { result } = await quietErrors(() => invoke(protect, { authorization: `Bearer ${token}` }));
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "UNAUTHORIZED", message: "User not found", details: [] },
  });
});

test("protect rejects blocked users", async () => {
  User.findByPk = async () => ({ id: "blocked", isBlocked: true });
  const token = jwt.sign({ id: "blocked" }, SECRET);
  const { result } = await quietErrors(() => invoke(protect, { authorization: `Bearer ${token}` }));
  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "FORBIDDEN", message: "Account suspended", details: [] },
  });
});

test("protect rejects tokens issued before a password change", async () => {
  const token = jwt.sign({ id: "user-1" }, SECRET);
  User.findByPk = async () => ({
    id: "user-1",
    isBlocked: false,
    passwordChangedAt: new Date(Date.now() + 60_000),
  });
  const { result } = await quietErrors(() => invoke(protect, { authorization: `Bearer ${token}` }));
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "UNAUTHORIZED", message: "Token revoked, Please Log in again", details: [] },
  });
});

test("protect attaches an active user and calls next", async () => {
  const user = {
    id: "active",
    role: "user",
    isBlocked: false,
    passwordChangedAt: null,
  };
  User.findByPk = async (id, options) => {
    assert.equal(id, "active");
    assert.deepEqual(options, { attributes: { exclude: ["password"] } });
    return user;
  };
  const token = jwt.sign({ id: "active" }, SECRET);
  const { req, result } = await invoke(protect, {
    authorization: `Bearer ${token}`,
  });
  assert.equal(result.nextCalls, 1);
  assert.equal(req.user, user);
  assert.equal(result.body, undefined);
});

test("auth failures log only a sanitized classification", async (t) => {
  const token = "sensitive.token.value";
  const logs = captureLogs(t.mock);
  await invoke(protect, { authorization: "Bearer " + token });
  assert.equal(logs.length, 1);
  const [{ time, pid, hostname, ...record }] = logs;
  assert.equal(typeof time, "number");
  assert.equal(pid, process.pid);
  assert.equal(typeof hostname, "string");
  assert.deepEqual(record, {
    level: 40,
    name: "AUTH",
    msg: "Auth failure",
    event: "auth_failure",
    scope: "protect",
    classification: "token_invalid",
  });

  const logged = JSON.stringify(logs);
  assert.equal(logged.includes(token), false);
  assert.equal(logged.includes(SECRET), false);
});

test("optionalProtect continues without a user when no header is sent", async () => {
  const { req, result } = await invoke(optionalProtect);
  assert.equal(result.nextCalls, 1);
  assert.equal(req.user, undefined);
  assert.equal(result.body, undefined);
});

test("optionalProtect rejects a non-bearer authorization header", async () => {
  const { result } = await invoke(optionalProtect, {
    authorization: "Basic abc123",
  });
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "UNAUTHORIZED", message: "Not authorized, token failed", details: [] },
  });
  assert.equal(result.nextCalls, 0);
});

test("optionalProtect rejects an invalid bearer token", async () => {
  const { result } = await quietErrors(() =>
    invoke(optionalProtect, { authorization: "Bearer invalid-token" }),
  );
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "UNAUTHORIZED", message: "Not authorized, token failed", details: [] },
  });
  assert.equal(result.nextCalls, 0);
});

test("optionalProtect returns a generic 500 when auth configuration is missing", async () => {
  delete process.env.JWT_SECRET;
  const { result } = await quietErrors(() =>
    invoke(optionalProtect, { authorization: "Bearer any-token" }),
  );
  assert.equal(result.statusCode, 503);
  assert.deepEqual(result.body, {
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Authentication temporarily unavailable",
      details: [],
    },
  });
});

test("optionalProtect attaches an active user and calls next", async () => {
  const user = { id: "active", role: "user", isBlocked: false };
  User.findByPk = async () => user;
  const token = jwt.sign({ id: "active" }, SECRET);
  const { req, result } = await invoke(optionalProtect, {
    authorization: `Bearer ${token}`,
  });
  assert.equal(result.nextCalls, 1);
  assert.equal(req.user, user);
});

test("optionalProtect applies the same blocked-user rule as protect", async () => {
  User.findByPk = async () => ({ id: "blocked", isBlocked: true });
  const token = jwt.sign({ id: "blocked" }, SECRET);
  const { result } = await quietErrors(() =>
    invoke(optionalProtect, { authorization: `Bearer ${token}` }),
  );
  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.body, {
    success: false,
    error: { code: "FORBIDDEN", message: "Account suspended", details: [] },
  });
});

test("admin permits only a user with the admin role", async () => {
  assert.equal((await invoke(admin, { user: { role: "admin" } })).result.nextCalls, 1);
  for (const user of [undefined, { role: "user" }, { role: "superadmin" }]) {
    const { result } = await invoke(admin, { user });
    assert.equal(result.statusCode, 403);
    assert.deepEqual(result.body, {
      success: false,
      error: { code: "FORBIDDEN", message: "Not authorized, admin access required", details: [] },
    });
  }
});

test("protect rejects a token whose session has been revoked", async () => {
  const token = jwt.sign({ id: "user-1", sid: "sess-revoked" }, SECRET);
  User.findByPk = async () => ({
    id: "user-1",
    role: "user",
    isBlocked: false,
    passwordChangedAt: null,
    sessions: [
      {
        id: "sess-revoked",
        deviceLabel: "Chrome on Windows",
        createdAt: "2026-12-01T10:00:00.000Z",
        lastActiveAt: "2026-12-01T10:00:00.000Z",
        revokedAt: "2026-12-01T11:00:00.000Z",
      },
    ],
  });

  const { result } = await quietErrors(() => invoke(protect, { authorization: `Bearer ${token}` }));
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, {
    success: false,
    error: {
      code: "UNAUTHORIZED",
      message: "Session has been revoked, please log in again",
      details: [],
    },
  });
});

test("protect attaches req.sessionId for an active tracked session", async () => {
  const nowIso = new Date().toISOString();
  const user = {
    id: "user-1",
    role: "user",
    isBlocked: false,
    passwordChangedAt: null,
    sessions: [
      {
        id: "sess-active",
        deviceLabel: "Chrome on Windows",
        createdAt: nowIso,
        lastActiveAt: nowIso,
        revokedAt: null,
      },
    ],
    save: async () => user,
  };
  User.findByPk = async () => user;

  const token = jwt.sign({ id: "user-1", sid: "sess-active" }, SECRET);
  const { req, result } = await invoke(protect, {
    authorization: `Bearer ${token}`,
  });

  assert.equal(result.nextCalls, 1);
  assert.equal(req.user, user);
  assert.equal(req.sessionId, "sess-active");
});

test("getSessions returns only active sessions without exposing tokens or secrets", async () => {
  const req = {
    sessionId: "sess-1",
    user: {
      id: "user-1",
      sessions: [
        {
          id: "sess-1",
          deviceLabel: "Chrome on Windows",
          createdAt: "2026-12-01T10:00:00.000Z",
          lastActiveAt: "2026-12-01T12:00:00.000Z",
          revokedAt: null,
          token: "raw-secret-should-never-leak",
        },
        {
          id: "sess-old",
          deviceLabel: "Firefox on Linux",
          createdAt: "2026-11-30T10:00:00.000Z",
          lastActiveAt: "2026-11-30T11:00:00.000Z",
          revokedAt: "2026-12-01T09:00:00.000Z",
        },
      ],
    },
  };
  const result = { statusCode: 200, body: undefined };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };

  await getSessions(req, res);

  assert.equal(result.statusCode, 200);
  assert.equal(result.body.sessions.length, 1);
  assert.deepEqual(result.body.sessions[0], {
    id: "sess-1",
    deviceLabel: "Chrome on Windows",
    alias: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    lastActiveAt: "2026-12-01T12:00:00.000Z",
    isCurrent: true,
  });
  assert.equal(JSON.stringify(result.body).includes("raw-secret-should-never-leak"), false);
});

test("getSessions filters sessions by activeSince and includes equal timestamps", async () => {
  const cutoff = "2026-12-01T12:00:00.000Z";
  const req = {
    query: { activeSince: cutoff },
    sessionId: "sess-recent",
    user: {
      sessions: [
        {
          id: "sess-recent",
          createdAt: "2026-12-01T10:00:00.000Z",
          lastActiveAt: "2026-12-01T13:00:00.000Z",
          revokedAt: null,
        },
        {
          id: "sess-equal",
          createdAt: "2026-12-01T10:00:00.000Z",
          lastActiveAt: cutoff,
          revokedAt: null,
        },
        {
          id: "sess-old",
          createdAt: "2026-12-01T10:00:00.000Z",
          lastActiveAt: "2026-12-01T11:00:00.000Z",
          revokedAt: null,
        },
        {
          id: "sess-missing",
          createdAt: null,
          lastActiveAt: null,
          revokedAt: null,
        },
        {
          id: "sess-revoked",
          createdAt: "2026-12-01T14:00:00.000Z",
          lastActiveAt: "2026-12-01T14:00:00.000Z",
          revokedAt: "2026-12-01T15:00:00.000Z",
        },
      ],
    },
  };

  const result = { statusCode: 200, body: undefined };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };

  await getSessions(req, res);

  assert.equal(result.statusCode, 200);
  assert.deepEqual(
    result.body.sessions.map((session) => session.id),
    ["sess-recent", "sess-equal"],
  );
  assert.equal(result.body.sessions[0].isCurrent, true);
});

test("getSessions falls back to createdAt when lastActiveAt is missing", async () => {
  const req = {
    query: { activeSince: "2026-12-01T12:00:00.000Z" },
    user: {
      sessions: [
        {
          id: "sess-fallback",
          createdAt: "2026-12-01T13:00:00.000Z",
          lastActiveAt: null,
          revokedAt: null,
        },
      ],
    },
  };

  const result = { statusCode: 200, body: undefined };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };

  await getSessions(req, res);

  assert.equal(result.statusCode, 200);
  assert.equal(result.body.sessions.length, 1);
  assert.equal(result.body.sessions[0].lastActiveAt, "2026-12-01T13:00:00.000Z");
});

test("getSessions rejects invalid or timezone-less activeSince values", async () => {
  for (const activeSince of [
    "not-a-date",
    "2026-12-01T12:00:00",
    "2026-02-30T12:00:00Z",
    "2026-12-01T12:00:00+15:00",
  ]) {
    const req = { query: { activeSince }, user: { sessions: [] } };
    const result = { statusCode: 200, body: undefined };
    const res = {
      status(code) {
        result.statusCode = code;
        return this;
      },
      json(body) {
        result.body = body;
        return this;
      },
    };

    await getSessions(req, res);

    assert.equal(result.statusCode, 400, `Expected HTTP 400 for ${activeSince}`);
  }
});

test("revokeSession enforces ownership and returns 404 for another user's session", async () => {
  let saved = false;

  const req = {
    params: { sessionId: "other-users-session" },
    sessionId: "sess-1",
    user: {
      id: "user-1",
      sessions: [
        {
          id: "sess-1",
          deviceLabel: "Chrome on Windows",
          createdAt: "2026-12-01T10:00:00.000Z",
          lastActiveAt: "2026-12-01T12:00:00.000Z",
          revokedAt: null,
        },
      ],
      save: async () => {
        saved = true;
      },
    },
  };
  let forwardedError = null;
  const res = {
    status() {
      return this;
    },
    json() {
      return this;
    },
  };

  await revokeSession(req, res, (err) => {
    forwardedError = err;
  });

  assert.equal(saved, false);
  assert.equal(forwardedError?.statusCode, 404);
  assert.equal(forwardedError?.message, "Session not found");
});

test("revokeSession revokes a non-current session and marks isCurrentSession false", async () => {
  let savedFields = null;
  const req = {
    params: { sessionId: "sess-2" },
    sessionId: "sess-1",
    user: {
      id: "user-1",
      sessions: [
        { id: "sess-1", deviceLabel: "Chrome on Windows", revokedAt: null },
        { id: "sess-2", deviceLabel: "Safari on iOS", revokedAt: null },
      ],
      save: async (opts) => {
        savedFields = opts;
      },
    },
  };
  const result = { statusCode: 200, body: undefined };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };

  await revokeSession(req, res, () => {});

  assert.equal(result.statusCode, 200);
  assert.deepEqual(savedFields, { fields: ["sessions"] });
  assert.equal(result.body.revokedSessionId, "sess-2");
  assert.equal(result.body.isCurrentSession, false);
  assert.ok(req.user.sessions.find((s) => s.id === "sess-2").revokedAt);
});

test("revokeSession revokes the current session and marks isCurrentSession true", async () => {
  const req = {
    params: { sessionId: "sess-1" },
    sessionId: "sess-1",
    user: {
      id: "user-1",
      sessions: [{ id: "sess-1", deviceLabel: "Chrome on Windows", revokedAt: null }],
      save: async () => {},
    },
  };
  const result = { statusCode: 200, body: undefined };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };

  await revokeSession(req, res, () => {});

  assert.equal(result.statusCode, 200);
  assert.equal(result.body.revokedSessionId, "sess-1");
  assert.equal(result.body.isCurrentSession, true);
  assert.ok(req.user.sessions[0].revokedAt);
});

const invokeAliasPipeline = async ({ params = { sessionId: "sess-1" }, body, user, sessionId }) => {
  const req = { params, body, user, sessionId, headers: {} };
  const result = { statusCode: 200, body: undefined, nextCalls: 0 };
  let forwardedError = null;
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(payload) {
      result.body = payload;
      return this;
    },
  };

  const validationMiddleware = validate(updateSessionAliasSchema);
  await validationMiddleware(req, res, () => {
    result.nextCalls += 1;
  });

  if (result.nextCalls === 1) {
    await updateSessionAlias(req, res, (err) => {
      forwardedError = err;
    });
  }

  return { req, result, forwardedError };
};

test("updateSessionAlias sets a new alias, preserves metadata, leaves other sessions unchanged, and omits secrets", async () => {
  let savedFields = null;
  const otherSession = {
    id: "sess-2",
    deviceLabel: "Safari on iOS",
    alias: "Phone",
    createdAt: "2026-12-19T10:00:00.000Z",
    lastActiveAt: "2026-12-20T10:00:00.000Z",
    revokedAt: null,
  };
  const user = {
    id: "user-1",
    sessions: [
      {
        id: "sess-1",
        deviceLabel: "Chrome on Windows",
        createdAt: "2026-12-20T10:00:00.000Z",
        lastActiveAt: "2026-12-23T08:00:00.000Z",
        revokedAt: null,
        ip: "127.0.0.1",
        token: "secret-session-token",
      },
      otherSession,
    ],
    save: async (opts) => {
      savedFields = opts;
    },
  };

  const { result, forwardedError } = await invokeAliasPipeline({
    params: { sessionId: "sess-1" },
    body: { alias: "Personal Laptop" },
    user,
    sessionId: "sess-1",
  });

  assert.equal(forwardedError, null);
  assert.equal(result.statusCode, 200);
  assert.deepEqual(savedFields, { fields: ["sessions"] });
  assert.deepEqual(result.body.session, {
    id: "sess-1",
    deviceLabel: "Chrome on Windows",
    alias: "Personal Laptop",
    createdAt: "2026-12-20T10:00:00.000Z",
    lastActiveAt: "2026-12-23T08:00:00.000Z",
    isCurrent: true,
  });
  assert.equal(JSON.stringify(result.body).includes("secret-session-token"), false);
  assert.equal(user.sessions[0].ip, "127.0.0.1");
  assert.equal(user.sessions[0].revokedAt, null);
  assert.deepEqual(user.sessions[1], otherSession);

  // Verify GET /sessions includes the saved alias
  const getRes = { statusCode: 200, body: undefined };
  await getSessions(
    { user, sessionId: "sess-1" },
    {
      status(code) {
        getRes.statusCode = code;
        return this;
      },
      json(payload) {
        getRes.body = payload;
        return this;
      },
    },
  );
  assert.equal(getRes.statusCode, 200);
  assert.equal(getRes.body.sessions[0].alias, "Personal Laptop");
  assert.equal(getRes.body.sessions[0].deviceLabel, "Chrome on Windows");
});

test("updateSessionAlias updates an existing alias and supports Unicode", async () => {
  const user = {
    id: "user-1",
    sessions: [
      {
        id: "sess-1",
        deviceLabel: "Chrome on Windows",
        alias: "Old Name",
        createdAt: "2026-12-20T10:00:00.000Z",
        lastActiveAt: "2026-12-23T08:00:00.000Z",
        revokedAt: null,
      },
    ],
    save: async () => {},
  };

  const { result } = await invokeAliasPipeline({
    params: { sessionId: "sess-1" },
    body: { alias: "💻 仕事用ノートPC" },
    user,
    sessionId: "sess-1",
  });

  assert.equal(result.statusCode, 200);
  assert.equal(result.body.session.alias, "💻 仕事用ノートPC");
  assert.equal(user.sessions[0].alias, "💻 仕事用ノートPC");
});

test("updateSessionAlias trims whitespace and accepts exactly 50 characters after trimming", async () => {
  const fiftyChars = "a".repeat(50);
  const user = {
    id: "user-1",
    sessions: [
      {
        id: "sess-1",
        deviceLabel: "Chrome on Windows",
        createdAt: "2026-12-20T10:00:00.000Z",
        lastActiveAt: "2026-12-23T08:00:00.000Z",
        revokedAt: null,
      },
    ],
    save: async () => {},
  };

  const { result } = await invokeAliasPipeline({
    params: { sessionId: "sess-1" },
    body: { alias: `   ${fiftyChars}   ` },
    user,
    sessionId: "sess-1",
  });

  assert.equal(result.statusCode, 200);
  assert.equal(result.body.session.alias, fiftyChars);
  assert.equal(user.sessions[0].alias, fiftyChars);
});

test("updateSessionAlias clears an existing alias using null", async () => {
  const user = {
    id: "user-1",
    sessions: [
      {
        id: "sess-1",
        deviceLabel: "Chrome on Windows",
        alias: "Personal Laptop",
        createdAt: "2026-12-20T10:00:00.000Z",
        lastActiveAt: "2026-12-23T08:00:00.000Z",
        revokedAt: null,
      },
    ],
    save: async () => {},
  };

  const { result } = await invokeAliasPipeline({
    params: { sessionId: "sess-1" },
    body: { alias: null },
    user,
    sessionId: "sess-1",
  });

  assert.equal(result.statusCode, 200);
  assert.equal(user.sessions[0].alias, null);
  assert.equal(result.body.session.alias, null);
  assert.equal(result.body.session.deviceLabel, "Chrome on Windows");
});

test("updateSessionAlias rejects empty, whitespace-only, >50 char, and missing alias values", async () => {
  for (const body of [
    { alias: "" },
    { alias: "     " },
    { alias: `  ${"a".repeat(51)}  ` },
    {},
    undefined,
  ]) {
    let saved = false;
    const user = {
      id: "user-1",
      sessions: [{ id: "sess-1", deviceLabel: "Chrome on Windows", revokedAt: null }],
      save: async () => {
        saved = true;
      },
    };

    const { result } = await invokeAliasPipeline({
      params: { sessionId: "sess-1" },
      body,
      user,
      sessionId: "sess-1",
    });

    assert.equal(result.statusCode, 400, `Expected 400 for body ${JSON.stringify(body)}`);
    assert.equal(result.body.error.code, "VALIDATION_ERROR");
    assert.equal(saved, false);
  }
});

test("updateSessionAlias returns 404 for unknown, other user's, or revoked sessions", async () => {
  for (const sessionId of ["unknown-session", "sess-revoked"]) {
    let saved = false;
    const user = {
      id: "user-1",
      sessions: [
        { id: "sess-1", deviceLabel: "Chrome on Windows", revokedAt: null },
        {
          id: "sess-revoked",
          deviceLabel: "Firefox on Linux",
          revokedAt: "2026-12-22T10:00:00.000Z",
        },
      ],
      save: async () => {
        saved = true;
      },
    };

    const { forwardedError } = await invokeAliasPipeline({
      params: { sessionId },
      body: { alias: "Work Laptop" },
      user,
      sessionId: "sess-1",
    });

    assert.equal(saved, false);
    assert.equal(forwardedError?.statusCode, 404);
    assert.equal(forwardedError?.message, "Session not found");
  }
});
