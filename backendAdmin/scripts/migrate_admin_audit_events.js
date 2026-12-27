import { AdminAuditEvent } from "../models/index.js";
import { sequelize } from "../config/db.js";

try {
  await AdminAuditEvent.sync();
  console.log("AdminAuditEvents table is ready.");
} finally {
  await sequelize.close();
}
