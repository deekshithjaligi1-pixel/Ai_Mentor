import express from "express";
import {
  submitFeedback,
  getCourseFeedback,
  getMyFeedback,
  deleteFeedback,
} from "../controllers/feedbackController.js";
import { protect } from "../middleware/authMiddleware.js";
import validate from "../middleware/validate.js";
import { courseIdParamsSchema, submitFeedbackSchema } from "../schemas/learnerRoutesSchema.js";

const router = express.Router({ mergeParams: true });

// GET all reviews for a course (public)
router.route("/").get(validate({ params: courseIdParamsSchema }), getCourseFeedback);

// GET current user's review (protected)
router.route("/my").get(protect, validate({ params: courseIdParamsSchema }), getMyFeedback);

// POST / PUT — submit or update review (protected)
router
  .route("/")
  .post(
    protect,
    validate({ params: courseIdParamsSchema, body: submitFeedbackSchema }),
    submitFeedback,
  );

// DELETE own review (protected)
router.route("/").delete(protect, validate({ params: courseIdParamsSchema }), deleteFeedback);

export default router;
