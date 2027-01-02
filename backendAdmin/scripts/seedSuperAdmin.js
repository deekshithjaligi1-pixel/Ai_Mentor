import dotenv from "dotenv";
import { connectDB, sequelize } from "../config/db.js";
import { Admin } from "../models/index.js";
import path from "node:path";
import { pathToFileURL } from "node:url";

dotenv.config();

export const seedSuperAdmin = async ({ connectDatabase = true, closeDatabase = true } = {}) => {
  const name = process.env.SUPER_ADMIN_NAME || process.env.ADMIN_NAME;
  const email = process.env.SUPER_ADMIN_EMAIL || process.env.ADMIN_EMAIL;
  const password = process.env.SUPER_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;

  if (!name || !email || !password) {
    console.error(
      "Missing super admin env vars. Set SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL, and SUPER_ADMIN_PASSWORD in backendAdmin/.env",
    );
    throw new Error(
      "Missing super admin env vars. Set SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL, and SUPER_ADMIN_PASSWORD in backendAdmin/.env",
    );
  }

  try {
    if (connectDatabase) await connectDB();

    const existingAdmin = await Admin.findOne({ where: { email } });
    if (existingAdmin) {
      console.log("Super admin already exists for this email.");
      return { status: "skipped" };
    }

    await Admin.create({
      name,
      email,
      password,
      role: "superadmin",
    });

    console.log("Super admin created successfully in backendAdmin.");
    return { status: "seeded" };
  } catch (error) {
    console.error("Failed to seed super admin:", error.message);
    throw error;
  } finally {
    if (closeDatabase) await sequelize.close().catch(() => {});
  }
};

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedSuperAdmin()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
