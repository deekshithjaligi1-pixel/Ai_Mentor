import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import validate from "../middleware/validate.js";
import { preferenceSchema } from "../schemas/learnerRoutesSchema.js";
import {
  getPreferences,
  createPreferences,
  updatePreferences,
} from "../controllers/preferenceController.js";

const router = express.Router();

router
  .route("/")
  .get(protect, getPreferences)
  .post(protect, validate({ body: preferenceSchema }), createPreferences)
  .put(protect, validate({ body: preferenceSchema }), updatePreferences);

export default router;
