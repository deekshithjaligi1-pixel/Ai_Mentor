import express from "express";
import { rateLimit } from "express-rate-limit";
import {
  getCertificates,
  generateCertificate,
  verifyCertificate,
} from "../controllers/certificateController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

const certificateVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
  handler: (_req, res) => {
    res.status(429).json({
      status: "rate_limited",
      valid: false,
      message: "Too many verification attempts. Please try again later.",
    });
  },
});

router.get("/list", protect, getCertificates);
router.get("/generate", protect, generateCertificate);
router.get("/verify/:certificateId", certificateVerifyLimiter, verifyCertificate);

export default router;
