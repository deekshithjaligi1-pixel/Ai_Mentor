import { test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.TEST_DB_DIALECT = "sqlite";

const { baseline, rollbackMigrationNames, selectRollbackMigration } =
  await import("../scripts/migrate.js");

test("selects CalendarTask migration for rollback when it is the latest executed migration", () => {
  const executed = [
    { name: "20250531000000-create-payment.cjs" },
    { name: "20261008190000-add-userId-to-aivideo.cjs" },
    { name: "20261008191600-add-meta-to-aivideos.cjs" },
    { name: "20261206190000-enable-pgvector-extension.cjs" },
    { name: "20261211000000-add-deleted-at-to-calendar-tasks.cjs" },
  ];

  const selected = selectRollbackMigration(executed, rollbackMigrationNames);
  assert.equal(selected?.name, "20261211000000-add-deleted-at-to-calendar-tasks.cjs");
});

test("selects the newest supported target migration without mutating execution order", () => {
  const executed = [
    { name: "20261214010000-video-voice-key.cjs" },
    { name: "20261214000000-align-shared-schema.cjs" },
  ];

  const selected = selectRollbackMigration(executed, rollbackMigrationNames);
  assert.equal(selected?.name, "20261214010000-video-voice-key.cjs");
  assert.equal(executed[0].name, "20261214010000-video-voice-key.cjs");
});

test("refuses to roll back CalendarTask migration when a newer migration is executed", () => {
  const executed = [
    { name: "20250531000000-create-payment.cjs" },
    { name: "20261211000000-add-deleted-at-to-calendar-tasks.cjs" },
    { name: "20261218000000-newer-unlisted-migration.cjs" },
  ];

  assert.throws(
    () => selectRollbackMigration(executed, rollbackMigrationNames),
    /Refusing to roll back: latest executed migration "20261218000000-newer-unlisted-migration\.cjs" is not eligible for rollback/,
  );
});

test("refuses to roll back the protected bootstrap migration", () => {
  assert.throws(
    () =>
      selectRollbackMigration([{ name: "20250530000000-bootstrap.cjs" }], rollbackMigrationNames),
    /not eligible for rollback/,
  );
});

test("returns null when no migrations have been executed", () => {
  assert.equal(selectRollbackMigration([], rollbackMigrationNames), null);
});

test("baseline logs only the original baseline migrations and does not baseline CalendarTask migration", async () => {
  const logged = [];
  const mockQueryInterface = {
    showAllTables: async () => ["Payments", "AIVideos", "CalendarTasks"],
    describeTable: async (table) => {
      if (table === "Payments") {
        return {
          id: {},
          userId: {},
          courseId: {},
          courseTitle: {},
          amount: {},
          status: {},
          idempotencyKey: {},
          gateway: {},
          createdAt: {},
          updatedAt: {},
        };
      }
      return { id: {}, userId: {}, meta: {}, createdAt: {}, updatedAt: {} };
    },
  };

  await baseline({
    queryInterface: mockQueryInterface,
    sequelizeInstance: { query: async () => [[{ extversion: "0.7.0" }]] },
    storage: {
      logMigration: async ({ name }) => {
        logged.push(name);
      },
    },
    umzugInstance: { executed: async () => [] },
  });

  assert.deepEqual(logged, [
    "20250531000000-create-payment.cjs",
    "20261008190000-add-userId-to-aivideo.cjs",
    "20261008191600-add-meta-to-aivideos.cjs",
    "20261206190000-enable-pgvector-extension.cjs",
  ]);
  assert.equal(logged.includes("20261211000000-add-deleted-at-to-calendar-tasks.cjs"), false);
});
