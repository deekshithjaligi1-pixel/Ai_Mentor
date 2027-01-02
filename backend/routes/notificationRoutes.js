import express from "express";
import {
  getUnreadCount,
  getNotifications,
  markAsRead,
  markAllAsRead,
  clearAll,
  listCourseAnnouncements,
  createCourseAnnouncement,
  updateCourseAnnouncement,
  archiveCourseAnnouncement,
  markCourseAnnouncementRead,
} from "../controllers/notificationController.js";
import { protect } from "../middleware/authMiddleware.js";
import validate from "../middleware/validate.js";
import {
  courseIdParamsSchema,
  announcementParamsSchema,
  listAnnouncementsQuerySchema,
  createAnnouncementSchema,
  updateAnnouncementSchema,
} from "../schemas/learnerRoutesSchema.js";

const router = express.Router();
router.get("/unread-count", protect, getUnreadCount);
router.get("/", protect, getNotifications);
router.patch("/read-all", protect, markAllAsRead);
router.delete("/clear", protect, clearAll);
router.get(
  "/courses/:courseId/announcements",
  protect,
  validate({ params: courseIdParamsSchema, query: listAnnouncementsQuerySchema }),
  listCourseAnnouncements,
);
router.post(
  "/courses/:courseId/announcements",
  protect,
  validate({ params: courseIdParamsSchema, body: createAnnouncementSchema }),
  createCourseAnnouncement,
);
router.patch(
  "/courses/:courseId/announcements/:announcementId",
  protect,
  validate({ params: announcementParamsSchema, body: updateAnnouncementSchema }),
  updateCourseAnnouncement,
);
router.patch(
  "/courses/:courseId/announcements/:announcementId/archive",
  protect,
  validate({ params: announcementParamsSchema }),
  archiveCourseAnnouncement,
);
router.patch(
  "/courses/:courseId/announcements/:announcementId/read",
  protect,
  validate({ params: announcementParamsSchema }),
  markCourseAnnouncementRead,
);
router.patch("/:id/read", protect, markAsRead);

export default router;
