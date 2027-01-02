// backend/routes/userRoutes.js
import express from "express";
import fs from "fs";
import multer from "multer";
import path from "path";
import { protect, admin } from "../middleware/authMiddleware.js";
import validate from "../middleware/validate.js";
import {
  updateProfileSchema,
  changePasswordSchema,
  purchaseCourseSchema,
  courseProgressSchema,
  updateSettingsSchema,
  removeCourseSchema,
} from "../schemas/userSchema.js";

import {
  getUserProfile,
  updateUserProfile,
  removeProfileAvatar,
  purchaseCourse,
  updateCourseProgress,
  getWatchedVideos,
  getUserSettings,
  updateUserSettings,
  removePurchasedCourse,
  deleteAccount,
  changePassword,
  completeProfile,
  requestDataExport,
  getLatestDataExport,
  getDataExportStatus,
  downloadDataExport,
} from "../controllers/userController.js";
import crypto from "crypto";

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/");
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeName = `${crypto.randomBytes(16).toString("hex")}${ext}`;
    cb(null, safeName);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
    return cb(new Error("Only JPEG, PNG, and WebP images are allowed"), false);
  }
  cb(null, true);
};

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB max
  fileFilter,
});

const hasValidImageSignature = (filePath, mimetype) => {
  const fd = fs.openSync(filePath, "r");
  try {
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    if (bytesRead < 8) return false;

    const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    const isPng =
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a;
    const isWebp =
      bytesRead >= 12 &&
      header.toString("ascii", 0, 4) === "RIFF" &&
      header.toString("ascii", 8, 12) === "WEBP";

    if (mimetype === "image/jpeg") return isJpeg;
    if (mimetype === "image/png") return isPng;
    if (mimetype === "image/webp") return isWebp;
    return false;
  } finally {
    fs.closeSync(fd);
  }
};

const uploadAvatar = (req, res, next) => {
  upload.single("avatar")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          success: false,
          error: {
            code: "BAD_REQUEST",
            message: "Avatar file size must not exceed 2MB",
            details: [],
          },
        });
      }
      return res.status(400).json({
        success: false,
        error: { code: "BAD_REQUEST", message: err.message || "File upload error", details: [] },
      });
    }
    if (req.file?.path && !hasValidImageSignature(req.file.path, req.file.mimetype)) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({
        success: false,
        error: {
          code: "BAD_REQUEST",
          message: "Invalid or spoofed image file content",
          details: [],
        },
      });
    }
    next();
  });
};

/* ---------- AUTH ROUTES ---------- */

/* ---------- FIRST-TIME ONBOARDING ---------- */
// Accepts avatar via multipart form data, requires JWT auth
router.post("/complete-profile", protect, uploadAvatar, completeProfile);

/* ---------- USER ROUTES ---------- */

router
  .route("/profile")
  .get(protect, getUserProfile)
  .put(protect, uploadAvatar, validate(updateProfileSchema), updateUserProfile);
router.delete("/profile/avatar", protect, removeProfileAvatar);

router.put("/change-password", protect, validate(changePasswordSchema), changePassword);

router.post("/purchase-course", protect, validate(purchaseCourseSchema), purchaseCourse);

router.put("/course-progress", protect, validate(courseProgressSchema), updateCourseProgress);

router.get("/watched-videos", protect, getWatchedVideos);

router
  .route("/settings")
  .get(protect, getUserSettings)
  .put(protect, validate(updateSettingsSchema), updateUserSettings);

router.post("/remove-course", protect, admin, validate(removeCourseSchema), removePurchasedCourse);

router.delete("/delete-account", protect, deleteAccount);

router.post("/data-export", protect, requestDataExport);
router.get("/data-export", protect, getLatestDataExport);
router.get("/data-export/:jobId", protect, getDataExportStatus);
router.get("/data-export/:jobId/download", protect, downloadDataExport);

export default router;
