import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DataTypes, QueryTypes, Sequelize } from "sequelize";
import { Umzug, SequelizeStorage } from "umzug";
import { validateMigrations } from "../scripts/checkMigrations.js";

const require = createRequire(import.meta.url);
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(currentDir, "..");
const repoRoot = path.resolve(backendDir, "..");
const migrationsDir = path.join(backendDir, "migrations");

const OWNERSHIP_TABLE = "MigrationOwnership";

const SQLITE_COMPATIBLE_MIGRATIONS = [
  "20250531000000-create-payment.cjs",
  "20261008190000-add-userId-to-aivideo.cjs",
  "20261008191600-add-meta-to-aivideos.cjs",
  "20261127193000-add-payment-integrity-constraints.cjs",
  "20261211000000-add-deleted-at-to-calendar-tasks.cjs",
  "20261214010000-video-voice-key.cjs",
  "20261218000000-create-course-wishlists.cjs",
  "20261223190000-create-quiz-attempts.cjs",
];

function normalizeTableName(table) {
  return typeof table === "string" ? table : table.tableName;
}

async function attachOwnershipHelpers(db) {
  const qi = db.getQueryInterface();

  await qi.createTable(OWNERSHIP_TABLE, {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    migrationName: { type: DataTypes.STRING, allowNull: false },
    objectType: { type: DataTypes.STRING, allowNull: false },
    objectName: { type: DataTypes.STRING, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  });

  qi.recordOwnership = async (migrationName, objectType, objectName) => {
    const rows = await db.query(
      `SELECT id FROM "${OWNERSHIP_TABLE}"
       WHERE "migrationName" = :migrationName
       AND "objectType" = :objectType
       AND "objectName" = :objectName
       LIMIT 1`,
      { replacements: { migrationName, objectType, objectName }, type: QueryTypes.SELECT },
    );

    if (rows.length === 0) {
      await qi.bulkInsert(OWNERSHIP_TABLE, [
        {
          id: randomUUID(),
          migrationName,
          objectType,
          objectName,
          createdAt: new Date(),
        },
      ]);
    }
  };

  qi.hasOwnership = async (migrationName, objectType, objectName) => {
    const rows = await db.query(
      `SELECT id FROM "${OWNERSHIP_TABLE}"
       WHERE "migrationName" = :migrationName
       AND "objectType" = :objectType
       AND "objectName" = :objectName
       LIMIT 1`,
      { replacements: { migrationName, objectType, objectName }, type: QueryTypes.SELECT },
    );

    return rows.length > 0;
  };

  qi.clearOwnership = async (migrationName, objectType, objectName) => {
    await qi.bulkDelete(OWNERSHIP_TABLE, { migrationName, objectType, objectName });
  };

  return qi;
}

async function createBaseTables(qi) {
  await qi.createTable("Users", {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    name: { type: DataTypes.STRING, allowNull: false },
    email: { type: DataTypes.STRING, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  });

  await qi.createTable("Courses", {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
    title: { type: DataTypes.STRING, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  });

  await qi.createTable("Lessons", {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
    title: { type: DataTypes.STRING, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  });

  await qi.createTable("AIVideos", {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    courseId: { type: DataTypes.INTEGER, allowNull: false },
    lessonId: { type: DataTypes.INTEGER, allowNull: false },
    celebrity: { type: DataTypes.STRING, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  });

  await qi.addIndex("AIVideos", ["courseId", "lessonId", "celebrity"], {
    name: "a_i_videos_course_id_lesson_id_celebrity",
    unique: true,
  });

  await qi.createTable("CalendarTasks", {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    userId: { type: DataTypes.UUID, allowNull: false },
    date: { type: DataTypes.STRING, allowNull: false },
    text: { type: DataTypes.STRING, allowNull: false },
    status: { type: DataTypes.STRING, defaultValue: "Upcoming" },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false },
  });
}

async function assertMigratedSchema(qi) {
  const tables = (await qi.showAllTables()).map(normalizeTableName);
  assert.ok(tables.includes("Payments"));
  assert.ok(tables.includes("CourseWishlists"));
  assert.ok(tables.includes("QuizAttempts"));

  const paymentIndexes = (await qi.showIndex("Payments")).map((idx) => idx.name);
  assert.ok(paymentIndexes.includes("payments_success_user_course_unique"));
  assert.ok(paymentIndexes.includes("payments_razorpay_order_id_unique"));
  assert.ok(paymentIndexes.includes("payments_razorpay_payment_id_unique"));

  const aiVideoColumns = await qi.describeTable("AIVideos");
  assert.ok(aiVideoColumns.userId);
  assert.ok(aiVideoColumns.meta);
  assert.ok(aiVideoColumns.voiceKey);

  const aiVideoIndexes = (await qi.showIndex("AIVideos")).map((idx) => idx.name);
  assert.ok(aiVideoIndexes.includes("ai_video_voice_variant"));
  assert.equal(aiVideoIndexes.includes("a_i_videos_course_id_lesson_id_celebrity"), false);

  const calendarColumns = await qi.describeTable("CalendarTasks");
  assert.ok(calendarColumns.deletedAt);

  const calendarIndexes = (await qi.showIndex("CalendarTasks")).map((idx) => idx.name);
  assert.ok(calendarIndexes.includes("calendar_tasks_user_id_deleted_at"));
}

test("startup entrypoints and database config never run sequelize.sync() or auto-alter", () => {
  const files = [
    path.join(backendDir, "server.js"),
    path.join(backendDir, "config/db.js"),
    path.join(repoRoot, "backendAdmin/server.js"),
  ];

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, "utf8");
    assert.doesNotMatch(content, /\.sync\s*\(/, `${filePath} must not call .sync()`);
    assert.doesNotMatch(content, /alter\s*:\s*true/, `${filePath} must not enable alter: true`);
    assert.doesNotMatch(
      content,
      /development auto-alter enabled/i,
      `${filePath} must not log that auto-alter is enabled`,
    );
  }

  const architectureDoc = fs.readFileSync(
    path.join(repoRoot, "docs/backend/architecture.md"),
    "utf8",
  );
  assert.doesNotMatch(
    architectureDoc,
    /production starts with `sequelize\.sync\(/i,
    "docs/backend/architecture.md must not claim production starts with sequelize.sync()",
  );
});

test("connectDB in development mode authenticates without calling sync or altering schema", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-mentor-db-startup-"));
  const dbPath = path.join(tempDir, "dev.sqlite");

  const probe = `
    import assert from "node:assert/strict";
    import { DataTypes, Sequelize } from "sequelize";

    // Create a pre-existing table whose schema intentionally lacks model columns.
    const setupDb = new Sequelize({
      dialect: "sqlite",
      storage: ${JSON.stringify(dbPath)},
      logging: false,
    });
    const setupQi = setupDb.getQueryInterface();
    await setupQi.createTable("Users", {
      id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
      email: { type: DataTypes.STRING, allowNull: false },
    });
    await setupDb.close();

    // Intercept any sync call on Sequelize instances or models.
    let syncCalls = 0;
    const origSequelizeSync = Sequelize.prototype.sync;
    Sequelize.prototype.sync = async function () {
      syncCalls += 1;
      throw new Error("sequelize.sync() must not be called during startup");
    };

    try {
      const { sequelize, connectDB } = await import("./config/db.js");
      assert.equal(process.env.NODE_ENV, "development");
      // Swap the dialect target to the temp SQLite DB only for offline verification.
      const sqliteDb = new Sequelize({
        dialect: "sqlite",
        storage: ${JSON.stringify(dbPath)},
        logging: false,
      });
      const origAuth = sequelize.authenticate.bind(sequelize);
      sequelize.authenticate = () => sqliteDb.authenticate();

      await connectDB();

      const cols = await sqliteDb.getQueryInterface().describeTable("Users");
      assert.deepEqual(Object.keys(cols).sort(), ["email", "id"]);
      assert.equal(syncCalls, 0);

      sequelize.authenticate = origAuth;
      await sqliteDb.close();
      await sequelize.close();
      console.log("dev-startup-verified");
    } finally {
      Sequelize.prototype.sync = origSequelizeSync;
    }
  `;

  try {
    const result = spawnSync(process.execPath, ["--input-type=module", "--eval", probe], {
      cwd: backendDir,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "development",
        NEON_DATABASE_URL: "",
        DB_NAME: "unused_local",
        DB_USER: "unused_user",
        DB_PASSWORD: "unused_password",
      },
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /dev-startup-verified/);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("validateMigrations passes on backend/migrations and rejects invalid files", () => {
  const actual = validateMigrations(migrationsDir);
  assert.equal(actual.ok, true, actual.errors.join("\n"));
  assert.ok(actual.count > 0);

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-mentor-migrations-"));
  try {
    fs.writeFileSync(path.join(tempDir, "20261225000000-wrong-ext.js"), "module.exports = {};\n");
    fs.writeFileSync(
      path.join(tempDir, "20261225000001-missing-down.cjs"),
      "module.exports = { async up() {} };\n",
    );

    const invalid = validateMigrations(tempDir);
    assert.equal(invalid.ok, false);
    assert.ok(invalid.errors.some((msg) => msg.includes(".cjs")));
    assert.ok(invalid.errors.some((msg) => msg.includes("down()")));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("migrations apply, roll back cleanly, and reapply to a consistent schema state", async () => {
  const db = new Sequelize({
    dialect: "sqlite",
    storage: ":memory:",
    pool: { max: 1, min: 0, idle: 10000 },
    logging: false,
  });

  try {
    const qi = await attachOwnershipHelpers(db);
    await createBaseTables(qi);

    const umzug = new Umzug({
      migrations: SQLITE_COMPATIBLE_MIGRATIONS.map((name) => {
        const mod = require(path.join(migrationsDir, name));
        return {
          name,
          up: async () => mod.up(qi, db.constructor),
          down: async () => mod.down(qi, db.constructor),
        };
      }),
      context: qi,
      storage: new SequelizeStorage({ sequelize: db }),
      logger: undefined,
    });

    // 1. Apply from clean base schema
    const appliedFirst = await umzug.up();
    assert.equal(appliedFirst.length, SQLITE_COMPATIBLE_MIGRATIONS.length);
    await assertMigratedSchema(qi);

    // 2. Roll back the voice-key migration first and verify index restoration
    // before SQLite's removeColumn table rebuild rewrites index names on later downs.
    const revertedVoiceKey = await umzug.down({
      migrations: ["20261214010000-video-voice-key.cjs"],
    });
    assert.equal(revertedVoiceKey.length, 1);

    const aiVideoIndexesAfterVoiceDown = (await qi.showIndex("AIVideos")).map((idx) => idx.name);
    assert.ok(aiVideoIndexesAfterVoiceDown.includes("a_i_videos_course_id_lesson_id_celebrity"));
    assert.equal(aiVideoIndexesAfterVoiceDown.includes("ai_video_voice_variant"), false);

    // Roll back remaining migrations to a clean base schema
    const revertedRemaining = await umzug.down({ to: 0 });
    assert.equal(revertedRemaining.length, SQLITE_COMPATIBLE_MIGRATIONS.length - 1);

    const tablesAfterDown = (await qi.showAllTables()).map(normalizeTableName);
    assert.equal(tablesAfterDown.includes("Payments"), false);
    assert.equal(tablesAfterDown.includes("CourseWishlists"), false);
    assert.equal(tablesAfterDown.includes("QuizAttempts"), false);

    const aiVideoColsAfterDown = await qi.describeTable("AIVideos");
    assert.equal(aiVideoColsAfterDown.userId, undefined);
    assert.equal(aiVideoColsAfterDown.meta, undefined);

    const calendarColsAfterDown = await qi.describeTable("CalendarTasks");
    assert.equal(calendarColsAfterDown.deletedAt, undefined);

    const remainingOwnership = await db.query(
      `SELECT COUNT(*) AS count FROM "${OWNERSHIP_TABLE}"`,
      {
        type: QueryTypes.SELECT,
      },
    );
    assert.equal(Number(remainingOwnership[0].count), 0);

    // 3. Reapply cleanly and verify consistent final state
    const appliedSecond = await umzug.up();
    assert.equal(appliedSecond.length, SQLITE_COMPATIBLE_MIGRATIONS.length);
    await assertMigratedSchema(qi);
  } finally {
    await db.close();
  }
});
