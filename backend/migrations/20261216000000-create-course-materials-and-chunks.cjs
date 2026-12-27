"use strict";

/**
 * Creates the CourseMaterials and CourseChunks tables for RAG.
 *
 * VECTOR_DIMENSIONS must equal the RAG_EMBEDDING_DIMENSIONS default (768)
 * and must not exceed 2000.
 */
const VECTOR_DIMENSIONS = 768;

module.exports = {
  async up(queryInterface) {
    const sequelize = queryInterface.sequelize;
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(
        `CREATE TABLE "CourseMaterials" (
          "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          "courseId" INTEGER NOT NULL
            REFERENCES "Courses" ("id") ON DELETE CASCADE,
          "lessonId" INTEGER
            REFERENCES "Lessons" ("id") ON DELETE SET NULL,
          "title" VARCHAR(255) NOT NULL,
          "originalFilename" VARCHAR(255) NOT NULL,
          "mimeType" VARCHAR(255) NOT NULL,
          "sizeBytes" BIGINT NOT NULL,
          "contentHash" CHAR(64) NOT NULL,
          "extractedText" TEXT,
          "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
          "errorCode" VARCHAR(100),
          "chunkCount" INTEGER NOT NULL DEFAULT 0,
          "indexedAt" TIMESTAMPTZ,
          "uploadedBy" UUID,
          "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT "CourseMaterials_status_check"
            CHECK ("status" IN ('pending', 'processing', 'indexed', 'failed'))
        );`,
        { transaction },
      );

      await sequelize.query(
        `CREATE TABLE "CourseChunks" (
          "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          "courseId" INTEGER NOT NULL
            REFERENCES "Courses" ("id") ON DELETE CASCADE,
          "lessonId" INTEGER
            REFERENCES "Lessons" ("id") ON DELETE CASCADE,
          "materialId" UUID
            REFERENCES "CourseMaterials" ("id") ON DELETE CASCADE,
          "sourceType" VARCHAR(20) NOT NULL,
          "sourceKey" VARCHAR(255) NOT NULL,
          "chunkIndex" INTEGER NOT NULL,
          "content" TEXT NOT NULL,
          "contentHash" CHAR(64) NOT NULL,
          "tokenEstimate" INTEGER NOT NULL DEFAULT 0,
          "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
          "embedding" vector(${VECTOR_DIMENSIONS}) NOT NULL,
          "embeddingModel" VARCHAR(100) NOT NULL,
          "embeddingDimensions" INTEGER NOT NULL,
          "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT "CourseChunks_sourceType_check"
            CHECK ("sourceType" IN ('lesson_content', 'material')),
          CONSTRAINT "CourseChunks_source_unique"
            UNIQUE ("sourceType", "sourceKey", "chunkIndex")
        );`,
        { transaction },
      );

      await sequelize.query(
        `CREATE INDEX "CourseChunks_courseId_idx"
           ON "CourseChunks" ("courseId");`,
        { transaction },
      );
      await sequelize.query(
        `CREATE INDEX "CourseChunks_lessonId_idx"
           ON "CourseChunks" ("lessonId");`,
        { transaction },
      );
      await sequelize.query(
        `CREATE INDEX "CourseChunks_materialId_idx"
           ON "CourseChunks" ("materialId");`,
        { transaction },
      );
      await sequelize.query(
        `CREATE INDEX "CourseChunks_embedding_hnsw_idx"
           ON "CourseChunks" USING hnsw ("embedding" vector_cosine_ops);`,
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    const sequelize = queryInterface.sequelize;

    await sequelize.transaction(async (transaction) => {
      // Chunks first, because they reference materials.
      await sequelize.query(`DROP TABLE IF EXISTS "CourseChunks";`, {
        transaction,
      });
      await sequelize.query(`DROP TABLE IF EXISTS "CourseMaterials";`, {
        transaction,
      });
    });
  },
};
