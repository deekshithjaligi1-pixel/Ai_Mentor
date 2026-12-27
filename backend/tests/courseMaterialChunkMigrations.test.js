import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const materialsMigration = require("../migrations/20261214020000-create-course-materials.cjs");
const chunksMigration = require("../migrations/20261214030000-create-course-chunks.cjs");

const Sequelize = {
  UUID: "UUID",
  UUIDV4: "UUIDV4",
  INTEGER: "INTEGER",
  STRING: (length) => `STRING(${length ?? "default"})`,
  TEXT: "TEXT",
  BIGINT: "BIGINT",
  DATE: "DATE",
  JSONB: "JSONB",
  NOW: "NOW",
};

function createHarness() {
  const calls = {
    tables: [],
    indexes: [],
    queries: [],
    dropped: [],
  };

  const queryInterface = {
    sequelize: {
      async transaction(callback) {
        return callback({});
      },
      async query(sql) {
        calls.queries.push(sql);
        return [[], {}];
      },
    },

    async createTable(name, columns) {
      calls.tables.push({ name, columns });
    },

    async addIndex(table, fields, options) {
      calls.indexes.push({ table, fields, options });
    },

    async dropTable(name) {
      calls.dropped.push(name);
    },
  };

  return { queryInterface, calls };
}

test("CourseMaterials creates required columns and foreign keys", async () => {
  const { queryInterface, calls } = createHarness();

  await materialsMigration.up(queryInterface, Sequelize);

  const table = calls.tables.find((item) => item.name === "CourseMaterials");

  assert.ok(table);
  assert.equal(table.columns.id.type, Sequelize.UUID);
  assert.equal(table.columns.courseId.allowNull, false);
  assert.equal(table.columns.courseId.onDelete, "CASCADE");
  assert.equal(table.columns.lessonId.onDelete, "SET NULL");
  assert.equal(table.columns.uploadedBy.type, Sequelize.UUID);
  assert.equal(table.columns.contentHash.type, "STRING(64)");
  assert.equal(table.columns.extractedText.type, Sequelize.TEXT);

  assert.ok(
    calls.queries.some((sql) => sql.includes("'pending', 'processing', 'indexed', 'failed'")),
  );
});

test("CourseMaterials rollback drops only its own table", async () => {
  const { queryInterface, calls } = createHarness();

  await materialsMigration.down(queryInterface);

  assert.deepEqual(calls.dropped, ["CourseMaterials"]);
});

test("CourseChunks creates required columns and foreign keys", async () => {
  const { queryInterface, calls } = createHarness();

  await chunksMigration.up(queryInterface, Sequelize);

  const table = calls.tables.find((item) => item.name === "CourseChunks");

  assert.ok(table);
  assert.equal(table.columns.id.type, Sequelize.UUID);
  assert.equal(table.columns.courseId.onDelete, "CASCADE");
  assert.equal(table.columns.lessonId.onDelete, "CASCADE");
  assert.equal(table.columns.materialId.onDelete, "CASCADE");
  assert.equal(table.columns.metadata.type, Sequelize.JSONB);
  assert.equal(table.columns.content.type, Sequelize.TEXT);
});

test("CourseChunks creates vector column with 768 dimensions", async () => {
  const { queryInterface, calls } = createHarness();

  await chunksMigration.up(queryInterface, Sequelize);

  assert.ok(calls.queries.some((sql) => sql.includes('ADD COLUMN "embedding" vector(768)')));
});

test("CourseChunks enforces source type and unique source constraint", async () => {
  const { queryInterface, calls } = createHarness();

  await chunksMigration.up(queryInterface, Sequelize);

  const sql = calls.queries.join("\n");

  assert.ok(sql.includes("'lesson_content', 'material'"));
  assert.ok(sql.includes('UNIQUE ("sourceType", "sourceKey", "chunkIndex")'));
});

test("CourseChunks creates all three B-tree indexes", async () => {
  const { queryInterface, calls } = createHarness();

  await chunksMigration.up(queryInterface, Sequelize);

  assert.deepEqual(
    calls.indexes.map((index) => index.options.name),
    ["course_chunks_course_id_idx", "course_chunks_lesson_id_idx", "course_chunks_material_id_idx"],
  );
});

test("CourseChunks creates HNSW cosine index", async () => {
  const { queryInterface, calls } = createHarness();

  await chunksMigration.up(queryInterface, Sequelize);

  assert.ok(
    calls.queries.some((sql) => sql.includes("USING hnsw") && sql.includes("vector_cosine_ops")),
  );
});

test("CourseChunks rollback drops only its own table", async () => {
  const { queryInterface, calls } = createHarness();

  await chunksMigration.down(queryInterface);

  assert.deepEqual(calls.dropped, ["CourseChunks"]);
});
