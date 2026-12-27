import { DataTypes } from "sequelize";
import { sequelize } from "../config/db.js";

const CourseWishlist = sequelize.define(
  "CourseWishlist",
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },

    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },

    courseId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
  },
  {
    indexes: [
      {
        unique: true,
        fields: ["userId", "courseId"],
      },
    ],
  },
);

export default CourseWishlist;
