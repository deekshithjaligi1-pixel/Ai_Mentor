import express from "express";
import validate from "../middleware/validate.js";
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  googleLoginSchema,
  updateSessionAliasSchema,
} from "../schemas/authSchema.js";
import {
  register,
  login,
  googleLogin,
  forgotPassword,
  resetPassword,
  getSessions,
  revokeSession,
  updateSessionAlias,
} from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";
import {
  loginLimiter,
  registerLimiter,
  googleLoginLimiter,
  forgotLimiter,
  resetPasswordLimiter,
} from "../middleware/rateLimiter.js";

const router = express.Router();
router.post("/register", registerLimiter, validate(registerSchema), register);
router.post("/login", loginLimiter, validate(loginSchema), login);
router.post("/google-login", googleLoginLimiter, validate(googleLoginSchema), googleLogin);
router.post("/forgot-password", forgotLimiter, validate(forgotPasswordSchema), forgotPassword);
router.post(
  "/reset-password/:token",
  resetPasswordLimiter,
  validate(resetPasswordSchema),
  resetPassword,
);
router.get("/sessions", protect, getSessions);
router.patch(
  "/sessions/:sessionId",
  protect,
  validate(updateSessionAliasSchema),
  updateSessionAlias,
);
router.delete("/sessions/:sessionId", protect, revokeSession);

export default router;
