import { DataTypes, Model } from "sequelize";
import { sequelize } from "../config/db.js";

class AIVideo extends Model {}

AIVideo.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: true,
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
    celebrity: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    voiceKey: { type: DataTypes.STRING(64), allowNull: false, defaultValue: "" },
    videoUrl: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    transcript: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    transcriptName: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    jobId: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("pending", "processing", "completed", "failed"),
      defaultValue: "pending",
    },
    error: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    meta: {
      type: DataTypes.JSON,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: "AIVideo",
    timestamps: true,
    indexes: [
      {
        unique: true,
        name: "ai_video_voice_variant",
        fields: ["courseId", "lessonId", "celebrity", "voiceKey"],
      },
    ],
  },
);

export default AIVideo;
