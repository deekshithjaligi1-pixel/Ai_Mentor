import jwt from "jsonwebtoken";
import { Admin } from "../models/index.js";
import {
  adminLoginSchema,
  adminRegisterSchema,
  changePasswordSchema,
} from "../schemas/adminAuthSchema.js";
import { sendServerError } from "../utils/apiError.js";
import { sequelize } from "../config/db.js";
import { recordAdminAudit } from "../services/adminAuditService.js";

const generateToken = (id, role) => {
  return jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: "30d" });
};

export const registerAdmin = async (req, res) => {
  const validation = adminRegisterSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: validation.error.errors,
    });
  }

  const { name, email, password } = validation.data;

  try {
    const adminExists = await Admin.findOne({ where: { email } });
    if (adminExists) return res.status(400).json({ message: "Admin already exists" });

    const admin = await Admin.create({ name, email, password, role: "admin" });
    res.status(201).json({ id: admin.id, name: admin.name, email: admin.email, role: admin.role });
  } catch (error) {
    return sendServerError(req, res, error, "authController.registerAdmin");
  }
};

export const loginAdmin = async (req, res) => {
  const validation = adminLoginSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: validation.error.errors,
    });
  }

  const { email, password } = validation.data;

  try {
    const admin = await Admin.findOne({ where: { email } });

    if (admin && (await admin.matchPassword(password))) {
      if (admin.status === "on-hold") {
        return res
          .status(403)
          .json({ message: "Your account has been suspended. Please contact a superadmin." });
      }
      res.json({
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        token: generateToken(admin.id, admin.role),
        status: admin.status,
      });
    } else {
      res.status(401).json({ message: "Invalid email or password" });
    }
  } catch (error) {
    return sendServerError(req, res, error, "authController.loginAdmin");
  }
};

export const getAdminProfile = async (req, res) => {
  if (req.admin) {
    res.json({
      id: req.admin.id,
      name: req.admin.name,
      email: req.admin.email,
      role: req.admin.role,
      status: req.admin.status,
    });
  } else {
    res.status(404).json({ message: "Admin not found" });
  }
};

export const logoutAdmin = async (req, res) => {
  res.json({ message: "Logged out successfully. Please remove your token on the client side." });
};

export const deleteAdmin = async (req, res) => {
  const { id } = req.params;
  try {
    const adminToDelete = await Admin.findByPk(id);
    if (!adminToDelete) return res.status(404).json({ message: "Admin not found" });
    if (adminToDelete.id === req.admin.id)
      return res.status(400).json({ message: "You cannot delete yourself" });
    await adminToDelete.destroy();
    res.json({ message: "Admin removed" });
  } catch (error) {
    return sendServerError(req, res, error, "authController.deleteAdmin");
  }
};

export const getAllAdmins = async (req, res) => {
  try {
    const admins = await Admin.findAll({
      attributes: ["id", "name", "email", "role", "status", "createdAt"],
      order: [["createdAt", "DESC"]],
    });
    res.status(200).json({ success: true, data: admins });
  } catch (error) {
    return sendServerError(req, res, error, "authController.getAllAdmins");
  }
};

export const changePassword = async (req, res) => {
  const validation = changePasswordSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: validation.error.errors,
    });
  }

  try {
    const { currentPassword, newPassword } = req.body;

    if (!req.admin) {
      return res.status(401).json({ message: "Not authorized" });
    }

    const admin = await Admin.findByPk(req.admin.id);

    if (!admin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    if (!admin.password) {
      return res.status(400).json({ message: "Password is not set for this account" });
    }

    const isMatch = await admin.matchPassword(currentPassword);

    if (!isMatch) {
      return res.status(400).json({ message: "Current password incorrect" });
    }

    admin.password = newPassword;
    admin.passwordChangedAt = new Date();

    await admin.save();

    res.json({ message: "Password updated successfully" });
  } catch (error) {
    return sendServerError(req, res, error, "authController.changePassword");
  }
};
export const updateAdminStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!["active", "on-hold"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }

    let admin;
    await sequelize.transaction(async (transaction) => {
      admin = await Admin.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!admin) {
        throw new AdminStatusError(404, "Admin not found");
      }

      if (admin.id === req.admin.id) {
        throw new AdminStatusError(400, "You cannot change your own status");
      }

      if (admin.role === "superadmin") {
        throw new AdminStatusError(400, "Super admin status cannot be changed");
      }

      const previousStatus = admin.status;
      admin.status = status;
      await admin.save({ transaction });
      await recordAdminAudit(
        {
          actorId: req.admin?.id,
          action: "admin.status_changed",
          targetType: "admin",
          targetId: admin.id,
          metadata: { previousStatus, status },
        },
        { transaction },
      );
    });

    res.status(200).json({ success: true, data: admin });
  } catch (error) {
    if (error instanceof AdminStatusError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    return sendServerError(req, res, error, "authController.updateAdminStatus");
  }
};

class AdminStatusError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
