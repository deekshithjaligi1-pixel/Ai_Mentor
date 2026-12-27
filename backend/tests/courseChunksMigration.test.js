import { after, test } from "node:test";
import assert from "node:assert/strict";

try {
  await import("dotenv/config");
} catch {
  // dotenv is optional; env vars may already be set
}

const { sequelize } = await import("../config/db.js");

const hasDbConfig = Boolean(process.env.NEON_DATABASE_URL || process.env.DB_NAME);

let ready = false;
if (hasDbConfig) {
  try {
    const [rows] = await sequelize.query(
      `SELECT to_regclass('"CourseChunks"') AS chunks,
              to_regclass('"CourseMaterials"') AS materials;`,
    );
    ready = Boolean(rows[0].chunks && rows[0].materials);
  } catch {
    ready = false;
  }
}

const skip = ready ? false : "Needs PostgreSQL with pgvector and the CODE-07 migration applied";

const EMBEDDING = "array_fill(0.1::real, ARRAY[768])::vector";

// Every test runs inside a transaction that is rolled back, so no data stays.
async function withRollback(fn) {
  const transaction = await sequelize.transaction();
  try {
    await fn(transaction);
  } finally {
    await transaction.rollback();
  }
}

async function one(sql, transaction) {
  const [rows] = await sequelize.query(sql, { transaction });
  return rows[0];
}

async function createCourse(transaction) {
  const row = await one(
    `INSERT INTO "Courses" ("title","category","priceValue","createdAt","updatedAt")
     VALUES ('CODE-07 test course','test',0,NOW(),NOW()) RETURNING "id";`,
    transaction,
  );
  return row.id;
}

async function createLesson(transaction, courseId) {
  const mod = await one(
    `INSERT INTO "Modules" ("courseId","createdAt","updatedAt")
     VALUES (${courseId},NOW(),NOW()) RETURNING "id";`,
    transaction,
  );
  const lesson = await one(
    `INSERT INTO "Lessons" ("moduleId","createdAt","updatedAt")
     VALUES (${mod.id},NOW(),NOW()) RETURNING "id";`,
    transaction,
  );
  return lesson.id;
}

async function createMaterial(transaction, courseId, lessonId = null) {
  const row = await one(
    `INSERT INTO "CourseMaterials"
       ("courseId","lessonId","title","originalFilename","mimeType","sizeBytes","contentHash")
     VALUES (${courseId},${lessonId ?? "NULL"},'t','t.txt','text/plain',1,repeat('a',64))
     RETURNING "id";`,
    transaction,
  );
  return row.id;
}

async function createChunk(
  transaction,
  { courseId, materialId = null, lessonId = null, sourceType, sourceKey },
) {
  await sequelize.query(
    `INSERT INTO "CourseChunks"
       ("courseId","materialId","lessonId","sourceType","sourceKey","chunkIndex",
        "content","contentHash","embedding","embeddingModel","embeddingDimensions")
     VALUES (${courseId},${materialId ? `'${materialId}'` : "NULL"},${lessonId ?? "NULL"},
        '${sourceType}','${sourceKey}',0,'x',repeat('b',64),${EMBEDDING},'test',768);`,
    { transaction },
  );
}

async function countChunks(transaction, column, value) {
  const row = await one(
    `SELECT count(*)::int AS n FROM "CourseChunks" WHERE "${column}" = ${value};`,
    transaction,
  );
  return row.n;
}

after(async () => {
  await sequelize.close();
});

test("CODE-07: duplicate (sourceType, sourceKey, chunkIndex) is rejected", { skip }, async () => {
  await withRollback(async (t) => {
    const courseId = await createCourse(t);
    const chunk = { courseId, sourceType: "lesson_content", sourceKey: "dup-key" };
    await createChunk(t, chunk);
    await assert.rejects(() => createChunk(t, chunk), /unique|duplicate/i);
  });
});

test("CODE-07: invalid material status is rejected by CHECK", { skip }, async () => {
  await withRollback(async (t) => {
    const courseId = await createCourse(t);
    await assert.rejects(
      () =>
        sequelize.query(
          `INSERT INTO "CourseMaterials"
             ("courseId","title","originalFilename","mimeType","sizeBytes","contentHash","status")
           VALUES (${courseId},'t','t.txt','text/plain',1,repeat('a',64),'bogus');`,
          { transaction: t },
        ),
      /check/i,
    );
  });
});

test("CODE-07: deleting a material deletes its chunks", { skip }, async () => {
  await withRollback(async (t) => {
    const courseId = await createCourse(t);
    const materialId = await createMaterial(t, courseId);
    await createChunk(t, { courseId, materialId, sourceType: "material", sourceKey: materialId });
    await sequelize.query(`DELETE FROM "CourseMaterials" WHERE "id" = '${materialId}';`, {
      transaction: t,
    });
    assert.equal(await countChunks(t, "courseId", courseId), 0);
  });
});

test("CODE-07: deleting a course deletes its materials and chunks", { skip }, async () => {
  await withRollback(async (t) => {
    const courseId = await createCourse(t);
    const materialId = await createMaterial(t, courseId);
    await createChunk(t, { courseId, materialId, sourceType: "material", sourceKey: materialId });
    await sequelize.query(`DELETE FROM "Courses" WHERE "id" = ${courseId};`, { transaction: t });
    assert.equal(await countChunks(t, "courseId", courseId), 0);
    const mats = await one(
      `SELECT count(*)::int AS n FROM "CourseMaterials" WHERE "courseId" = ${courseId};`,
      t,
    );
    assert.equal(mats.n, 0);
  });
});

test(
  "CODE-07: deleting a lesson deletes its chunks and nulls the material lessonId",
  { skip },
  async () => {
    await withRollback(async (t) => {
      const courseId = await createCourse(t);
      const lessonId = await createLesson(t, courseId);
      const materialId = await createMaterial(t, courseId, lessonId);
      await createChunk(t, {
        courseId,
        lessonId,
        sourceType: "lesson_content",
        sourceKey: String(lessonId),
      });
      await sequelize.query(`DELETE FROM "Lessons" WHERE "id" = ${lessonId};`, { transaction: t });
      assert.equal(await countChunks(t, "lessonId", lessonId), 0);
      const mat = await one(
        `SELECT "lessonId" FROM "CourseMaterials" WHERE "id" = '${materialId}';`,
        t,
      );
      assert.equal(mat.lessonId, null);
    });
  },
);

test("CODE-07: embedding is vector(768), within the 2000 limit", { skip }, async () => {
  const row = await one(
    `SELECT format_type(atttypid, atttypmod) AS type
     FROM pg_attribute
     WHERE attrelid = '"CourseChunks"'::regclass AND attname = 'embedding';`,
  );
  assert.equal(row.type, "vector(768)");
  assert.ok(768 <= 2000);
});

test("CODE-07: HNSW cosine index exists on the embedding", { skip }, async () => {
  const row = await one(
    `SELECT indexdef FROM pg_indexes
     WHERE tablename = 'CourseChunks' AND indexname = 'CourseChunks_embedding_hnsw_idx';`,
  );
  assert.ok(row, "HNSW index is missing");
  assert.match(row.indexdef, /hnsw/i);
  assert.match(row.indexdef, /vector_cosine_ops/);
});
