import { DataTypes, Model } from "sequelize";
import { sequelize } from "../config/db.js";
import User from "./User.js";

export class CourseAnnouncement extends Model {}

CourseAnnouncement.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    courseId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    authorId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    title: {
      type: DataTypes.STRING(180),
      allowNull: false,
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    status: {
      type: DataTypes.ENUM("active", "archived"),
      defaultValue: "active",
      allowNull: false,
    },
    archivedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: "CourseAnnouncement",
    timestamps: true,
    indexes: [{ fields: ["courseId", "status", "createdAt"] }, { fields: ["authorId"] }],
  },
);

export class CourseAnnouncementRead extends Model {}

CourseAnnouncementRead.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    announcementId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: CourseAnnouncement,
        key: "id",
      },
      onDelete: "CASCADE",
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
      onDelete: "CASCADE",
    },
    readAt: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
      allowNull: false,
    },
  },
  {
    sequelize,
    modelName: "CourseAnnouncementRead",
    timestamps: false,
    indexes: [{ unique: true, fields: ["announcementId", "userId"] }, { fields: ["userId"] }],
  },
);

CourseAnnouncement.belongsTo(User, { foreignKey: "authorId", as: "author" });
CourseAnnouncement.hasMany(CourseAnnouncementRead, {
  foreignKey: "announcementId",
  as: "reads",
});
CourseAnnouncementRead.belongsTo(CourseAnnouncement, {
  foreignKey: "announcementId",
  as: "announcement",
});

export default CourseAnnouncement;
