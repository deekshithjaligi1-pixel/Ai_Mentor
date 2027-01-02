const table = "CommunityPosts";
const column = "acceptedReplyId";

module.exports = {
  async up(q, S) {
    await q.sequelize.transaction(async (transaction) => {
      const columns = await q.describeTable(table, { transaction });
      if (!columns[column]) {
        await q.addColumn(
          table,
          column,
          {
            type: S.UUID,
            allowNull: true,
            defaultValue: null,
          },
          { transaction },
        );
      }
    });
  },

  async down(q) {
    await q.sequelize.transaction(async (transaction) => {
      const columns = await q.describeTable(table, { transaction });
      if (columns[column]) {
        await q.removeColumn(table, column, { transaction });
      }
    });
  },
};
