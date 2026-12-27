module.exports = {
  async up(q, S) {
    const additions = [
      ["Users", "isBlocked", { type: S.BOOLEAN, allowNull: false, defaultValue: false }],
      ["Users", "sessions", { type: S.JSONB, defaultValue: [] }],
      ["Users", "passwordChangedAt", { type: S.DATE }],
      ["Admins", "passwordChangedAt", { type: S.DATE }],
      ["Admins", "status", { type: S.STRING, defaultValue: "active" }],
      ["Users", "status", { type: S.STRING, defaultValue: "active" }],
      ["Courses", "status", { type: S.STRING, defaultValue: "published" }],
    ];
    await q.sequelize.transaction(async (transaction) => {
      for (const [table, field, definition] of additions) {
        const columns = await q.describeTable(table, { transaction });
        if (!columns[field]) await q.addColumn(table, field, definition, { transaction });
      }
      for (const [type, values] of [
        ["enum_Admins_role", ["superAdmin", "superadmin"]],
        ["enum_CourseReports_status", ["rejected"]],
      ]) {
        const [rows] = await q.sequelize.query(
          "SELECT 1 FROM pg_type WHERE typname = :type AND pg_type_is_visible(oid)",
          { replacements: { type }, transaction },
        );
        if (rows.length)
          for (const value of values) {
            await q.sequelize.query('ALTER TYPE "' + type + '" ADD VALUE IF NOT EXISTS :value', {
              replacements: { value },
              transaction,
            });
          }
      }
    });
  },
  // Values may be in use. Older application versions can ignore these additions.
  async down() {},
};
