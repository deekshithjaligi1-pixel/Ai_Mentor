import "../../shared/server/prime-test-token.mjs";
import assert from "node:assert/strict";
import http from "node:http";
import { after, afterEach, before, mock, test } from "node:test";
import jwt from "jsonwebtoken";
import express from "express";
import requestContext from "../middleware/requestContext.js";
import { Admin, Lesson, LessonContent } from "../models/index.js";
import { sequelize } from "../config/db.js";
import adminRoutes from "../routes/adminRoutes.js";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "summary-route-test-secret";
process.env.AI_SERVICE_URL = "http://provider.test";
process.env.AI_SERVICE_KEY = "route-test-credential";

const admin = { id: 7, role: "admin", status: "active" };
const lesson = { id: 42, title: "Java Basics" };
const token = jwt.sign({ id: admin.id }, process.env.JWT_SECRET);

const app = express();
app.use(requestContext);
app.use(express.json());
app.use("/api/admin", adminRoutes);

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections?.();
  server.close();
});

afterEach(() => {
  mock.restoreAll();
});

const request = (path, body = {}, { auth = true } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      `${baseUrl}${path}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(auth ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
      (res) => {
        let responseBody = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (responseBody += chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            body: JSON.parse(responseBody),
          }),
        );
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });

test("rejects unauthenticated summary requests", async () => {
  const result = await request(
    "/api/admin/lessons/42/generate-summary?preview=true",
    {},
    { auth: false },
  );

  assert.equal(result.status, 401);
});
test("generates a summary preview without saving it", async () => {
  mock.method(Admin, "findByPk", async () => admin);
  mock.method(Lesson, "findByPk", async () => lesson);
  mock.method(LessonContent, "findOne", async () => null);

  const transaction = mock.method(sequelize, "transaction", async () => {
    throw new Error("Preview must not save to the database");
  });

  mock.method(globalThis, "fetch", async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      introduction: "Java is a programming language.",
      key_concepts: ["Classes", "Objects"],
    }),
  }));

  const result = await request("/api/admin/lessons/42/generate-summary?preview=true");

  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.data.introduction, "Java is a programming language.");
  assert.deepEqual(result.body.data.keyConcepts, ["Classes", "Objects"]);
  assert.equal(result.body.data.version, null);
  assert.equal(transaction.mock.calls.length, 0);
});
test("generates and saves a summary without preview mode", async () => {
  mock.method(Admin, "findByPk", async () => admin);
  mock.method(Lesson, "findByPk", async () => lesson);
  mock.method(LessonContent, "findOne", async () => null);

  const savedContent = {
    introduction: "Java is a programming language.",
    keyConcepts: ["Classes", "Objects"],
  };

  const createContent = mock.method(LessonContent, "create", async () => savedContent);

  const transaction = mock.method(sequelize, "transaction", async (callback) =>
    callback({ LOCK: { UPDATE: "UPDATE" } }),
  );

  mock.method(globalThis, "fetch", async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      introduction: savedContent.introduction,
      key_concepts: savedContent.keyConcepts,
    }),
  }));

  const result = await request("/api/admin/lessons/42/generate-summary");

  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.message, "Summary generated successfully");
  assert.equal(transaction.mock.calls.length, 1);
  assert.equal(createContent.mock.calls.length, 1);
});
test("accepts reviewed summary without calling AI again", async () => {
  mock.method(Admin, "findByPk", async () => admin);
  mock.method(Lesson, "findByPk", async () => lesson);
  mock.method(LessonContent, "findOne", async () => null);

  const savedContent = {
    introduction: "Reviewed Java introduction.",
    keyConcepts: ["Classes", "Objects"],
  };

  const createContent = mock.method(LessonContent, "create", async () => savedContent);

  mock.method(sequelize, "transaction", async (callback) =>
    callback({ LOCK: { UPDATE: "UPDATE" } }),
  );

  const providerFetch = mock.method(globalThis, "fetch", async () => {
    throw new Error("AI must not be called during acceptance");
  });

  const result = await request("/api/admin/lessons/42/accept-summary", {
    introduction: "Reviewed Java introduction.",
    keyConcepts: ["Classes", "Objects"],
    version: null,
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.data.introduction, "Reviewed Java introduction.");
  assert.deepEqual(result.body.data.keyConcepts, ["Classes", "Objects"]);
  assert.equal(createContent.mock.calls.length, 1);
  assert.equal(providerFetch.mock.calls.length, 0);
});
test("rejects stale previews when the saved summary has changed", async () => {
  mock.method(Admin, "findByPk", async () => admin);
  mock.method(Lesson, "findByPk", async () => lesson);

  const currentContent = {
    id: 5,
    updatedAt: new Date("2026-12-18T10:00:00.000Z"),
    update: async () => {
      throw new Error("Stale preview must not update content");
    },
  };

  mock.method(LessonContent, "findOne", async () => currentContent);

  const createContent = mock.method(LessonContent, "create", async () => {
    throw new Error("Stale preview must not create content");
  });

  mock.method(sequelize, "transaction", async (callback) =>
    callback({ LOCK: { UPDATE: "UPDATE" } }),
  );

  const result = await request("/api/admin/lessons/42/accept-summary", {
    introduction: "Old reviewed introduction.",
    keyConcepts: ["Old concept"],
    version: {
      id: 5,
      updatedAt: "2026-12-18T09:00:00.000Z",
    },
  });

  assert.equal(result.status, 409);
  assert.equal(result.body.code, "SUMMARY_VERSION_CONFLICT");
  assert.equal(createContent.mock.calls.length, 0);
});
test("returns an error without saving when preview generation fails", async () => {
  mock.method(Admin, "findByPk", async () => admin);
  mock.method(Lesson, "findByPk", async () => lesson);
  mock.method(LessonContent, "findOne", async () => null);

  const transaction = mock.method(sequelize, "transaction", async () => {
    throw new Error("Failed preview must not save");
  });

  mock.method(globalThis, "fetch", async () => ({
    ok: false,
    status: 503,
    json: async () => ({ error: "Provider unavailable" }),
  }));

  const result = await request("/api/admin/lessons/42/generate-summary?preview=true");

  assert.equal(result.status, 503);
  assert.equal(result.body.success, false);
  assert.equal(result.body.code, "PROVIDER_UNAVAILABLE");
  assert.equal(result.body.retryable, true);
  assert.equal(transaction.mock.calls.length, 0);
});
