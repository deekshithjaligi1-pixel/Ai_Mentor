import { after, afterEach, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import express from "express";
import jwt from "jsonwebtoken";
import { DataTypes, Sequelize } from "sequelize";

process.env.NODE_ENV = "test";
process.env.TEST_DB_DIALECT = "sqlite";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-for-calendar-soft-delete";

const { sequelize } = await import("../config/db.js");

const dialect = sequelize.getDialect();
const host = sequelize.config?.host;
if (dialect !== "sqlite" || (host && host !== "localhost" && host !== "127.0.0.1")) {
  throw new Error(
    `Refusing to run destructive DB tests against non-SQLite or remote host (dialect=${dialect}, host=${host})`,
  );
}

const { User, CalendarTask } = await import("../models/modelAssociations.js");
const { default: CommunityPost } = await import("../models/CommunityPost.js");
const { default: Notification } = await import("../models/Notification.js");
const { default: CalendarTaskRoutes } = await import("../routes/CalendarTaskRoutes.js");
const { toErrorPayload } = await import("../utils/error.js");
const { default: cloudinary } = await import("../config/cloudinary.js");
const { deleteAccount } = await import("../controllers/userController.js");
const { restoreCalendarTask } = await import("../controllers/calendarTaskController.js");

const require = createRequire(import.meta.url);
const migration = require("../migrations/20261211000000-add-deleted-at-to-calendar-tasks.cjs");

const app = express();
app.use(express.json());
app.use("/api/calendar", CalendarTaskRoutes);
app.use((err, _req, res, _next) => {
  const status = err?.statusCode || err?.status || 500;
  return res.status(status).json(toErrorPayload(err));
});

let server;
let baseUrl;
let userSeq = 0;

const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "1h" });

const createUser = async (label) => {
  userSeq += 1;
  return User.create({
    name: `${label} ${userSeq}`,
    email: `${label}-${userSeq}-${Date.now()}@example.com`,
    password: "hashed-password",
  });
};

const apiRequest = async (method, path, { token, body } = {}) => {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  return { status: res.status, body: data };
};

before(async () => {
  await sequelize.authenticate();
  await sequelize.query("PRAGMA foreign_keys = ON;");
  await sequelize.sync({ force: true });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

beforeEach(async () => {
  await CalendarTask.destroy({ where: {}, force: true });
  await Notification.destroy({ where: {} });
  await CommunityPost.destroy({ where: {} });
  await User.destroy({ where: {} });
});

afterEach(() => {
  mock.restoreAll();
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await sequelize.close();
});

test("scenarios 1, 3, 5, 10, 11: owner soft-deletes, excludes from list/update/repeat-delete, restores, and rejects restoring active task", async () => {
  const owner = await createUser("owner");
  const token = signToken(owner);

  const created = await apiRequest("POST", "/api/calendar", {
    token,
    body: { date: "2026-12-12", text: "Review Sequelize paranoid mode" },
  });
  assert.equal(created.status, 201);
  const taskId = created.body.id;

  // Scenario 1: Owner soft-deletes own task
  const deleted = await apiRequest("DELETE", `/api/calendar/${taskId}`, { token });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body, { success: true, message: "Task deleted successfully" });

  // Verify row still exists in DB with deletedAt set
  const rawDeleted = await CalendarTask.findByPk(taskId, { paranoid: false });
  assert.ok(rawDeleted);
  assert.ok(rawDeleted.deletedAt instanceof Date);

  // Scenario 3: Excluded from normal list and rejected on PUT
  const listAfterDelete = await apiRequest("GET", "/api/calendar", { token });
  assert.equal(listAfterDelete.status, 200);
  assert.equal(listAfterDelete.body.length, 0);

  const updateDeleted = await apiRequest("PUT", `/api/calendar/${taskId}`, {
    token,
    body: { text: "Should not update" },
  });
  assert.equal(updateDeleted.status, 404);

  // Scenario 10: Repeated delete returns 404
  const repeatDelete = await apiRequest("DELETE", `/api/calendar/${taskId}`, { token });
  assert.equal(repeatDelete.status, 404);

  // Scenario 5: Owner restores own deleted task
  const restored = await apiRequest("POST", `/api/calendar/${taskId}/restore`, { token });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.success, true);
  assert.equal(restored.body.task.id, taskId);
  assert.equal(restored.body.task.deletedAt, null);

  // Reappears in normal list
  const listAfterRestore = await apiRequest("GET", "/api/calendar", { token });
  assert.equal(listAfterRestore.status, 200);
  assert.equal(listAfterRestore.body.length, 1);
  assert.equal(listAfterRestore.body[0].id, taskId);

  // Scenario 11: Restoring an already-active task returns 400
  const restoreActive = await apiRequest("POST", `/api/calendar/${taskId}/restore`, { token });
  assert.equal(restoreActive.status, 400);
  assert.equal(restoreActive.body.success, false);
});

test("scenarios 2, 4, 6: non-owner cannot view, delete, or restore another learner's task", async () => {
  const owner = await createUser("owner");
  const other = await createUser("other");
  const ownerToken = signToken(owner);
  const otherToken = signToken(other);

  const created = await apiRequest("POST", "/api/calendar", {
    token: ownerToken,
    body: { date: "2026-12-12", text: "Private study plan" },
  });
  const taskId = created.body.id;

  // Scenario 2: Non-owner delete rejected (404) and record unchanged
  const nonOwnerDelete = await apiRequest("DELETE", `/api/calendar/${taskId}`, {
    token: otherToken,
  });
  assert.equal(nonOwnerDelete.status, 404);
  const stillActive = await CalendarTask.findByPk(taskId);
  assert.ok(stillActive);
  assert.equal(stillActive.deletedAt, null);

  // Owner soft-deletes task
  await apiRequest("DELETE", `/api/calendar/${taskId}`, { token: ownerToken });

  // Scenario 4: Non-owner list does not include owner's deleted (or active) task
  const otherList = await apiRequest("GET", "/api/calendar", { token: otherToken });
  assert.equal(otherList.status, 200);
  assert.equal(otherList.body.length, 0);

  // Scenario 6: Non-owner restore rejected (404) and task stays deleted
  const nonOwnerRestore = await apiRequest("POST", `/api/calendar/${taskId}/restore`, {
    token: otherToken,
  });
  assert.equal(nonOwnerRestore.status, 404);
  const stillDeleted = await CalendarTask.findByPk(taskId, { paranoid: false });
  assert.ok(stillDeleted.deletedAt instanceof Date);
});

test("scenarios 7, 8, 9, 12: unauthenticated requests, malformed IDs, and spoofed userId are handled safely", async () => {
  const owner = await createUser("owner");
  const victim = await createUser("victim");
  const ownerToken = signToken(owner);

  // Scenario 7 & 8: Unauthenticated delete and restore return 401
  const unauthDelete = await apiRequest(
    "DELETE",
    "/api/calendar/00000000-0000-4000-8000-000000000001",
  );
  assert.equal(unauthDelete.status, 401);

  const unauthRestore = await apiRequest(
    "POST",
    "/api/calendar/00000000-0000-4000-8000-000000000001/restore",
  );
  assert.equal(unauthRestore.status, 401);

  // Scenario 9: Malformed / nonexistent IDs return safe 404 (not 500)
  const badDelete = await apiRequest("DELETE", "/api/calendar/not-a-valid-uuid", {
    token: ownerToken,
  });
  assert.equal(badDelete.status, 404);

  const badRestore = await apiRequest("POST", "/api/calendar/not-a-valid-uuid/restore", {
    token: ownerToken,
  });
  assert.equal(badRestore.status, 404);

  // Postgres 22P02 invalid UUID error maps to 400 instead of 500
  mock.method(CalendarTask, "findOne", async () => {
    const err = new Error("invalid input syntax for type uuid");
    err.parent = { code: "22P02" };
    throw err;
  });
  let outcome = { statusCode: 200, body: null };
  await restoreCalendarTask(
    { user: { id: owner.id }, params: { id: "bad-uuid" } },
    {
      status(code) {
        outcome.statusCode = code;
        return this;
      },
      json(body) {
        outcome.body = body;
        return this;
      },
    },
  );
  assert.equal(outcome.statusCode, 400);
  mock.restoreAll();

  // Scenario 12: Spoofed userId in body and query is ignored
  const victimTask = await CalendarTask.create({
    userId: victim.id,
    date: "2026-12-12",
    text: "Victim task",
  });

  const spoofedCreate = await apiRequest("POST", "/api/calendar", {
    token: ownerToken,
    body: { userId: victim.id, date: "2026-12-12", text: "Owner task" },
  });
  assert.equal(spoofedCreate.status, 201);
  assert.equal(spoofedCreate.body.userId, owner.id);

  const spoofedDelete = await apiRequest(
    "DELETE",
    `/api/calendar/${victimTask.id}?userId=${victim.id}`,
    {
      token: ownerToken,
      body: { userId: victim.id },
    },
  );
  assert.equal(spoofedDelete.status, 404);

  await victimTask.destroy();
  const spoofedRestore = await apiRequest(
    "POST",
    `/api/calendar/${victimTask.id}/restore?userId=${victim.id}`,
    {
      token: ownerToken,
      body: { userId: victim.id },
    },
  );
  assert.equal(spoofedRestore.status, 404);
});

test("Issue #114 regression: deleteAccount permanently removes both active and soft-deleted CalendarTasks", async () => {
  mock.method(cloudinary.uploader, "destroy", async () => ({ result: "ok" }));
  const user = await createUser("account-delete");
  const activeTask = await CalendarTask.create({
    userId: user.id,
    date: "2026-12-12",
    text: "Active task",
  });
  const softDeletedTask = await CalendarTask.create({
    userId: user.id,
    date: "2026-12-13",
    text: "Soft-deleted task",
  });
  await softDeletedTask.destroy();

  const resState = { statusCode: 200, body: null };
  await deleteAccount(
    { user: { id: user.id } },
    {
      status(code) {
        resState.statusCode = code;
        return this;
      },
      json(body) {
        resState.body = body;
        return this;
      },
    },
  );

  assert.equal(resState.statusCode, 200);
  assert.equal(await User.findByPk(user.id), null);
  assert.equal(await CalendarTask.findByPk(activeTask.id, { paranoid: false }), null);
  assert.equal(await CalendarTask.findByPk(softDeletedTask.id, { paranoid: false }), null);
});

test("migration up adds deletedAt with existing rows active, and down reverts cleanly", async () => {
  const migDb = new Sequelize({
    dialect: "sqlite",
    storage: ":memory:",
    pool: { max: 1, min: 0, idle: 10000 },
    logging: false,
  });

  try {
    const qi = migDb.getQueryInterface();
    await qi.createTable("CalendarTasks", {
      id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      date: { type: DataTypes.STRING, allowNull: false },
      text: { type: DataTypes.STRING, allowNull: false },
      status: { type: DataTypes.STRING, defaultValue: "Upcoming" },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false },
    });

    const existingId = "00000000-0000-4000-8000-000000000099";
    await qi.bulkInsert("CalendarTasks", [
      {
        id: existingId,
        userId: "00000000-0000-4000-8000-000000000001",
        date: "2026-12-12",
        text: "Existing row",
        status: "Upcoming",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    await migration.up(qi, Sequelize);

    const colsAfterUp = await qi.describeTable("CalendarTasks");
    assert.ok(colsAfterUp.deletedAt);
    assert.equal(colsAfterUp.deletedAt.allowNull, true);

    const indexesAfterUp = await qi.showIndex("CalendarTasks");
    assert.ok(indexesAfterUp.some((idx) => idx.name === "calendar_tasks_user_id_deleted_at"));

    const [rows] = await migDb.query(
      `SELECT "deletedAt" FROM "CalendarTasks" WHERE id = '${existingId}'`,
    );
    assert.equal(rows[0].deletedAt, null);

    await migration.down(qi, Sequelize);

    const colsAfterDown = await qi.describeTable("CalendarTasks");
    assert.equal(colsAfterDown.deletedAt, undefined);

    const indexesAfterDown = await qi.showIndex("CalendarTasks");
    assert.equal(
      indexesAfterDown.some((idx) => idx.name === "calendar_tasks_user_id_deleted_at"),
      false,
    );
  } finally {
    await migDb.close();
  }
});
