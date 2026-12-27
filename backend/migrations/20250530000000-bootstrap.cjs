// Register the learner schema once, in dependency order. Payments has its own migration.
// Existing tables are never re-synced or auto-altered.
module.exports = {
  async up(q) {
    await import("../models/modelAssociations.js");
    for (const name of [
      "Admin",
      "AdminNotification",
      "CommunityPost",
      "Notification",
      "Report",
      "Contactmessage",
      "CourseReport",
    ]) {
      await import("../models/" + name + ".js");
    }
    const tables = new Set(await q.showAllTables());
    const models = q.sequelize.modelManager.getModelsTopoSortedByForeignKey();
    if (!models) throw new Error("Cannot bootstrap a cyclic model dependency");
    await q.sequelize.transaction(async (transaction) => {
      for (const model of models.reverse()) {
        if (!tables.has(model.tableName)) await model.sync({ transaction });
      }
    });
  },
  async down() {
    throw new Error("Bootstrap cannot be undone automatically without dropping application data.");
  },
};
