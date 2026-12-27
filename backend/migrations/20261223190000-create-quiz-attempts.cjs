"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const migrationName = "20261223190000-create-quiz-attempts.cjs";
    const tables = await queryInterface.showAllTables();

    const tableExists = tables.some(
      (table) =>
        (typeof table === "string" ? table : table.tableName).toLowerCase() === "quizattempts",
    );

    if (tableExists) {
      console.log("QuizAttempts table already exists; skipping creation.");
      return;
    }

    await queryInterface.createTable("QuizAttempts", {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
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
      },
      lessonId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "Lessons", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      questions: {
        type: Sequelize.JSONB,
        allowNull: false,
      },
      answers: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      score: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      correctCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      incorrectCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      completed: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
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

    await queryInterface.recordOwnership(migrationName, "table", "QuizAttempts");
  },

  async down(queryInterface) {
    const migrationName = "20261223190000-create-quiz-attempts.cjs";
    const ownsTable = await queryInterface.hasOwnership(migrationName, "table", "QuizAttempts");

    if (ownsTable) {
      await queryInterface.dropTable("QuizAttempts");
      await queryInterface.clearOwnership(migrationName, "table", "QuizAttempts");
    }
  },
};
