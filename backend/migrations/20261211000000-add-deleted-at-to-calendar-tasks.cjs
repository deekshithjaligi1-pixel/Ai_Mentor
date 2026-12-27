"use strict";

const MIGRATION_NAME = "20261211000000-add-deleted-at-to-calendar-tasks.cjs";
const INDEX_NAME = "calendar_tasks_user_id_deleted_at";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableExists = tables.some(
      (table) =>
        (typeof table === "string" ? table : table.tableName).toLowerCase() === "calendartasks",
    );

    if (!tableExists) {
      throw new Error(
        "CalendarTasks table does not exist. Run the application schema setup first.",
      );
    }

    const columns = await queryInterface.describeTable("CalendarTasks");
    if (!columns.deletedAt) {
      await queryInterface.addColumn("CalendarTasks", "deletedAt", {
        type: Sequelize.DATE,
        allowNull: true,
      });

      if (typeof queryInterface.recordOwnership === "function") {
        await queryInterface.recordOwnership(MIGRATION_NAME, "column", "CalendarTasks.deletedAt");
      }
    }

    const indexes = await queryInterface.showIndex("CalendarTasks");
    const indexExists = indexes.some((index) => index.name === INDEX_NAME);
    if (!indexExists) {
      await queryInterface.addIndex("CalendarTasks", ["userId", "deletedAt"], {
        name: INDEX_NAME,
      });

      if (typeof queryInterface.recordOwnership === "function") {
        await queryInterface.recordOwnership(MIGRATION_NAME, "index", INDEX_NAME);
      }
    }
  },

  /**
   * Rolling back permanently removes soft-delete state.
   * Purge or restore soft-deleted rows (`WHERE "deletedAt" IS NOT NULL`) before running `down`.
   */
  async down(queryInterface) {
    const tables = await queryInterface.showAllTables();
    const tableExists = tables.some(
      (table) =>
        (typeof table === "string" ? table : table.tableName).toLowerCase() === "calendartasks",
    );

    if (!tableExists) return;

    const ownsIndex =
      typeof queryInterface.hasOwnership === "function"
        ? await queryInterface.hasOwnership(MIGRATION_NAME, "index", INDEX_NAME)
        : true;

    if (ownsIndex) {
      const indexes = await queryInterface.showIndex("CalendarTasks");
      if (indexes.some((index) => index.name === INDEX_NAME)) {
        await queryInterface.removeIndex("CalendarTasks", INDEX_NAME);
      }
      if (typeof queryInterface.clearOwnership === "function") {
        await queryInterface.clearOwnership(MIGRATION_NAME, "index", INDEX_NAME);
      }
    }

    const ownsColumn =
      typeof queryInterface.hasOwnership === "function"
        ? await queryInterface.hasOwnership(MIGRATION_NAME, "column", "CalendarTasks.deletedAt")
        : true;

    if (ownsColumn) {
      const columns = await queryInterface.describeTable("CalendarTasks");
      if (columns.deletedAt) {
        await queryInterface.removeColumn("CalendarTasks", "deletedAt");
      }
      if (typeof queryInterface.clearOwnership === "function") {
        await queryInterface.clearOwnership(MIGRATION_NAME, "column", "CalendarTasks.deletedAt");
      }
    }
  },
};
