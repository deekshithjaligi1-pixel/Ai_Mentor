import express from "express";
import { sequelize } from "../config/db.js";

import { healthRouter } from "../../shared/server/health.mjs";
export default healthRouter(express.Router(), sequelize);
