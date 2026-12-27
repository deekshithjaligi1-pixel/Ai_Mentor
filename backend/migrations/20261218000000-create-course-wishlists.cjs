"use strict";

const table = "CourseWishlists";
const uniqueIndex = "course_wishlists_user_course_unique";
const migrationName = "20261218000000-create-course-wishlists.cjs";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();

    const tableExists = tables.some((item) => {
      const name = typeof item === "string" ? item : item.tableName;
      return name.toLowerCase() === table.toLowerCase();
    });

    if (!tableExists) {
      await queryInterface.createTable(table, {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        userId: {
          type: Sequelize.UUID,
          allowNull: false,
          references: { model: "Users", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
        },
        courseId: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: "Courses", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });

      await queryInterface.recordOwnership(migrationName, "table", table);
    }

    const indexes = await queryInterface.showIndex(table);

    const equivalentExists = indexes.some((index) => {
      const fields = index.fields.map((field) => field.attribute || field.name);

      return (
        fields.length === 2 &&
        fields[0] === "userId" &&
        fields[1] === "courseId" &&
        Boolean(index.unique)
      );
    });

    if (!equivalentExists) {
      await queryInterface.addIndex(table, ["userId", "courseId"], {
        name: uniqueIndex,
        unique: true,
      });

      await queryInterface.recordOwnership(migrationName, "index", uniqueIndex);
    }
  },

  async down(queryInterface) {
    const ownsTable = await queryInterface.hasOwnership(migrationName, "table", table);

    if (ownsTable) {
      await queryInterface.dropTable(table);

      await queryInterface.clearOwnership(migrationName, "table", table);

      await queryInterface.clearOwnership(migrationName, "index", uniqueIndex);

      return;
    }

    const tables = await queryInterface.showAllTables();

    const tableExists = tables.some((item) => {
      const name = typeof item === "string" ? item : item.tableName;
      return name.toLowerCase() === table.toLowerCase();
    });

    if (!tableExists) return;

    const ownsIndex = await queryInterface.hasOwnership(migrationName, "index", uniqueIndex);

    if (ownsIndex) {
      await queryInterface.removeIndex(table, uniqueIndex);

      await queryInterface.clearOwnership(migrationName, "index", uniqueIndex);
    }
  },
};
