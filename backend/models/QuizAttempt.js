import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";

const QuizAttempt = sequelize.define(
  "QuizAttempt",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: "Users",
        key: "id",
      },
    },
    courseId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    lessonId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "Lessons",
        key: "id",
      },
    },
    questions: {
      type: DataTypes.JSONB,
      allowNull: false,
    },
    answers: {
      type: DataTypes.JSONB,
      allowNull: true,
    },
    score: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    correctCount: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    incorrectCount: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    completed: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
  },
  {
    timestamps: true,
  },
);

export default QuizAttempt;
