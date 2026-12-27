const TABLE_NAME = "CourseChunks";
// Must match RAG_EMBEDDING_DIMENSIONS default in
// ai_service/backend/config.py. pgvector vector dimensions
// must not exceed 2000 for this HNSW index.
const EMBEDDING_DIMENSIONS = 768;

module.exports = {
  async up(queryInterface, Sequelize) {
    if (EMBEDDING_DIMENSIONS <= 0 || EMBEDDING_DIMENSIONS > 2000) {
      throw new Error("Invalid embedding dimensions");
    }

    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        TABLE_NAME,
        {
          id: {
            type: Sequelize.UUID,
            defaultValue: Sequelize.UUIDV4,
            primaryKey: true,
            allowNull: false,
          },

          courseId: {
            type: Sequelize.INTEGER,
            allowNull: false,
            references: { model: "Courses", key: "id" },
            onDelete: "CASCADE",
          },

          lessonId: {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: { model: "Lessons", key: "id" },
            onDelete: "CASCADE",
          },

          materialId: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: "CourseMaterials", key: "id" },
            onDelete: "CASCADE",
          },

          sourceType: {
            type: Sequelize.STRING,
            allowNull: false,
          },

          sourceKey: {
            type: Sequelize.STRING,
            allowNull: false,
          },

          chunkIndex: {
            type: Sequelize.INTEGER,
            allowNull: false,
          },

          content: {
            type: Sequelize.TEXT,
            allowNull: false,
          },

          contentHash: {
            type: Sequelize.STRING(64),
            allowNull: false,
          },

          tokenEstimate: {
            type: Sequelize.INTEGER,
            allowNull: true,
          },

          metadata: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: {},
          },

          embeddingModel: {
            type: Sequelize.STRING,
            allowNull: true,
          },

          embeddingDimensions: {
            type: Sequelize.INTEGER,
            allowNull: true,
          },

          createdAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.NOW,
          },

          updatedAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.NOW,
          },
        },
        { transaction },
      );

      await queryInterface.sequelize.query(
        `ALTER TABLE "${TABLE_NAME}"
         ADD COLUMN "embedding" vector(${EMBEDDING_DIMENSIONS}),
         ADD CONSTRAINT "course_chunks_source_type_check"
           CHECK ("sourceType" IN ('lesson_content', 'material')),
         ADD CONSTRAINT "course_chunks_unique_source"
           UNIQUE ("sourceType", "sourceKey", "chunkIndex")`,
        { transaction },
      );

      await queryInterface.addIndex(TABLE_NAME, ["courseId"], {
        name: "course_chunks_course_id_idx",
        transaction,
      });

      await queryInterface.addIndex(TABLE_NAME, ["lessonId"], {
        name: "course_chunks_lesson_id_idx",
        transaction,
      });

      await queryInterface.addIndex(TABLE_NAME, ["materialId"], {
        name: "course_chunks_material_id_idx",
        transaction,
      });

      await queryInterface.sequelize.query(
        `CREATE INDEX "course_chunks_embedding_hnsw_idx"
         ON "${TABLE_NAME}"
         USING hnsw ("embedding" vector_cosine_ops)`,
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable(TABLE_NAME);
  },
};
