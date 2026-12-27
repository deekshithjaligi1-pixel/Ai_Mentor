import { test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.TEST_DB_DIALECT = "sqlite";
process.env.TEST_DB_STORAGE = ":memory:";

const { sequelize } = await import("../config/db.js");
const { AdminAuditEvent, Course } = await import("../models/index.js");
const { recordAdminAudit, sanitizeAuditMetadata } =
  await import("../services/adminAuditService.js");
const { changeCourseStatus } = await import("../services/courseStateService.js");

test.before(async () => {
  await AdminAuditEvent.sync({ force: true });
  await Course.sync({ force: true });
});

test.after(async () => {
  await sequelize.close();
});

test("recordAdminAudit persists a structured event with safe metadata", async () => {
  const event = await recordAdminAudit({
    actorId: "admin-1",
    action: "user.status_changed",
    targetType: "user",
    targetId: "user-1",
    metadata: {
      previousStatus: "active",
      status: "on-hold",
      password: "do-not-store",
      nested: { token: "do-not-store", reason: "policy" },
    },
  });

  assert.equal(event.actorId, "admin-1");
  assert.equal(event.action, "user.status_changed");
  assert.equal(event.targetType, "user");
  assert.equal(event.targetId, "user-1");
  assert.deepEqual(event.metadata, {
    previousStatus: "active",
    status: "on-hold",
    nested: { reason: "policy" },
  });
  assert.ok(event.timestamp instanceof Date);
});

test("audit metadata excludes sensitive keys recursively", () => {
  assert.deepEqual(
    sanitizeAuditMetadata({
      password: "secret",
      authToken: "secret",
      paymentSecret: "secret",
      safe: {
        apiKey: "secret",
        reason: "reviewed",
      },
    }),
    { safe: { reason: "reviewed" } },
  );
});

test("audit failure rolls back the course status mutation", async () => {
  const course = await Course.create({
    title: "Audit rollback",
    status: "published",
  });

  await assert.rejects(
    changeCourseStatus(
      {
        courseId: course.id,
        status: "disabled",
        actorRole: "admin",
        actorId: "admin-1",
      },
      {
        AuditEventModel: {
          create: async () => {
            throw new Error("audit persistence failed");
          },
        },
      },
    ),
    /audit persistence failed/,
  );

  await course.reload();
  assert.equal(course.status, "published");
});

test("audit persistence failure rolls back the audit transaction", async () => {
  const countBefore = await AdminAuditEvent.count();

  await assert.rejects(
    sequelize.transaction(async (transaction) => {
      await recordAdminAudit(
        {
          actorId: "admin-1",
          action: "admin.status_changed",
          targetType: "admin",
          targetId: "admin-2",
          metadata: { status: "on-hold" },
        },
        { transaction },
      );
      throw new Error("rollback");
    }),
    /rollback/,
  );

  assert.equal(await AdminAuditEvent.count(), countBefore);
});
