const table = "AIVideos";
const fields = ["courseId", "lessonId", "celebrity"];
const previous = "a_i_videos_course_id_lesson_id_celebrity";
const current = "ai_video_voice_variant";
module.exports = {
  async up(q, S) {
    await q.sequelize.transaction(async (transaction) => {
      const columns = await q.describeTable(table, { transaction });
      if (!columns.voiceKey)
        await q.addColumn(
          table,
          "voiceKey",
          { type: S.STRING(64), allowNull: false, defaultValue: "" },
          { transaction },
        );
      const indexes = await q.showIndex(table, { transaction });
      if (!indexes.some((i) => i.name === current))
        await q.addIndex(table, [...fields, "voiceKey"], {
          name: current,
          unique: true,
          transaction,
        });
      if (indexes.some((i) => i.name === previous))
        await q.removeIndex(table, previous, { transaction });
    });
  },
  async down(q) {
    await q.sequelize.transaction(async (transaction) => {
      // Fail atomically if multiple variants exist. Do not discard videos.
      await q.addIndex(table, fields, { name: previous, unique: true, transaction });
      await q.removeIndex(table, current, { transaction });
    });
  },
};
