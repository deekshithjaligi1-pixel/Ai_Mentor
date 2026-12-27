import express from "express";
import {
  getCourses,
  getCourseById,
  getCourseLearningData,
  getStatsCards,
  getMyCourses,
  addCourse,
  deleteCourse,
  updateLessonVideo,
  addSubtopics,
  addLessons,
  addModules,
  generateCourseSyllabusWithAI,
  getRecommendedCourses,
  addCourseToWishlist,
  removeCourseFromWishlist,
  getWishlist,
} from "../controllers/courseController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/authMiddleware.js";
import validate from "../middleware/validate.js";
import {
  addCourseSchema,
  addModulesSchema,
  addLessonsSchema,
  updateLessonVideoSchema,
  addSubtopicsSchema,
  getCoursesQuerySchema,
} from "../schemas/courseSchema.js";
import { syllabusGenerationLimiter } from "../middleware/aiRateLimiter.js";
import feedbackRoutes from "./feedbackRoutes.js";

const router = express.Router();

/* =======================
   FIXED ORDER (IMPORTANT)
======================= */

// PUBLIC
router.route("/").get(validate({ query: getCoursesQuerySchema }), getCourses);

// PROTECTED (KEEP BEFORE :id)
router.route("/my-courses").get(protect, validate({ query: getCoursesQuerySchema }), getMyCourses);
router.route("/stats/cards").get(protect, getStatsCards);
router.route("/recommendations").get(protect, getRecommendedCourses);

// COURSE WISHLIST (PROTECTED)
router.route("/wishlist").get(protect, getWishlist);
router
  .route("/wishlist/:courseId")
  .post(protect, addCourseToWishlist)
  .delete(protect, removeCourseFromWishlist);

// COURSE LEARNING
router.route("/:id/learning").get(protect, getCourseLearningData);

// DYNAMIC
router.route("/:id").get(getCourseById);

// ADMIN (PROTECTED + ADMIN ONLY)
router.route("/").post(protect, admin, validate(addCourseSchema), addCourse);
router.route("/:id").delete(protect, admin, deleteCourse);
router
  .route("/:id/generate-syllabus")
  .post(protect, admin, syllabusGenerationLimiter, generateCourseSyllabusWithAI);
router.route("/:courseId/modules").post(protect, admin, validate(addModulesSchema), addModules);
router
  .route("/:courseId/modules/:moduleId/lessons")
  .post(protect, admin, validate(addLessonsSchema), addLessons);
router
  .route("/:courseId/lessons/:lessonId/video")
  .put(protect, admin, validate(updateLessonVideoSchema), updateLessonVideo);
router
  .route("/:courseId/subtopics")
  .post(protect, admin, validate(addSubtopicsSchema), addSubtopics);

// FEEDBACK (nested)
router.use("/:courseId/feedback", feedbackRoutes);

export default router;
