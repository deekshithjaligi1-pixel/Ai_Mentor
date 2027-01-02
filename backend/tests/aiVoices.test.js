import "../../shared/server/prime-test-token.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "ai-voices-test-secret";
process.env.AI_SERVICE_URL = "http://ai-service.test";
process.env.AI_SERVICE_KEY = "fixture-key";

const { default: express } = await import("express");
const { default: User } = await import("../models/User.js");
const { default: aiRoutes } = await import("../routes/aiRoutes.js");

const originals = {
  userFindByPk: User.findByPk,
  fetch: globalThis.fetch,
};

let server;
let baseUrl;
let fetchMock;

before(async () => {
  User.findByPk = async (id) =>
    id === 1 ? { id: 1, role: "user", purchasedCourses: [{ courseId: 1 }] } : null;

  const app = express();
  app.use(express.json());
  app.use("/api/ai", aiRoutes);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  User.findByPk = originals.userFindByPk;
  globalThis.fetch = originals.fetch;
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
});

const authHeader = () => ({
  Authorization: `Bearer ${jwt.sign({ id: 1, role: "user" }, process.env.JWT_SECRET)}`,
});

test("GET /api/ai/voices requires authentication", async () => {
  const res = await originals.fetch(`${baseUrl}/api/ai/voices`);
  assert.equal(res.status, 401);
});

test("GET /api/ai/voices proxies voice catalogue and optional filters", async () => {
  const seenUrls = [];
  fetchMock = async (url, options) => {
    if (String(url).startsWith("http://ai-service.test")) {
      seenUrls.push(String(url));
      assert.equal(options.headers.Authorization, "Bearer fixture-token");
      assert.equal(options.headers["x-service-key"], "fixture-key");
      return Response.json({
        voices: [{ voice_id: "es-ES-AlvaroNeural", name: "Alvaro", language: "Spanish" }],
      });
    }
    return originals.fetch(url, options);
  };
  globalThis.fetch = fetchMock;

  const res = await originals.fetch(`${baseUrl}/api/ai/voices?language=Spanish&gender=Male`, {
    headers: authHeader(),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.voices.length, 1);
  assert.equal(body.voices[0].voice_id, "es-ES-AlvaroNeural");
  assert.equal(seenUrls[0], "http://ai-service.test/voices?language=Spanish&gender=Male");
});

test("GET /api/ai/voices returns 500 when AI service fails", async () => {
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("http://ai-service.test")) {
      return new Response("upstream error", { status: 502 });
    }
    return originals.fetch(url, options);
  };

  const res = await originals.fetch(`${baseUrl}/api/ai/voices`, {
    headers: authHeader(),
  });
  assert.equal(res.status, 500);
});
