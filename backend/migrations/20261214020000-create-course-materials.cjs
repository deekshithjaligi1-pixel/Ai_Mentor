const TABLE_NAME = "CourseMaterials";

const STATUS_CHECK = "course_materials_status_check";

module.exports = {
  async up(queryInterface, Sequelize) {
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
            references: {
              model: "Courses",
              key: "id",
            },
            onDelete: "CASCADE",
          },

          lessonId: {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: {
              model: "Lessons",
              key: "id",
            },
            onDelete: "SET NULL",
          },

          title: {
            type: Sequelize.STRING,
            allowNull: false,
          },

          originalFilename: {
            type: Sequelize.STRING,
            allowNull: false,
          },

          mimeType: {
            type: Sequelize.STRING,
            allowNull: false,
          },

          sizeBytes: {
            type: Sequelize.BIGINT,
            allowNull: false,
          },

          contentHash: {
            type: Sequelize.STRING(64),
            allowNull: false,
          },

          extractedText: {
            type: Sequelize.TEXT,
            allowNull: true,
          },

          status: {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: "pending",
          },

          errorCode: {
            type: Sequelize.STRING,
            allowNull: true,
          },

          chunkCount: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },

          indexedAt: {
            type: Sequelize.DATE,
            allowNull: true,
          },

          uploadedBy: {
            type: Sequelize.UUID,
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
         ADD CONSTRAINT "${STATUS_CHECK}"
         CHECK ("status" IN ('pending', 'processing', 'indexed', 'failed'))`,
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable(TABLE_NAME);
  },
};
