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

const router = express.Router();
router.get("/unread-count", protect, getUnreadCount);
router.get("/", protect, getNotifications);
router.patch("/read-all", protect, markAllAsRead);
router.delete("/clear", protect, clearAll);
router.get("/courses/:courseId/announcements", protect, listCourseAnnouncements);
router.post("/courses/:courseId/announcements", protect, createCourseAnnouncement);
router.patch("/courses/:courseId/announcements/:announcementId", protect, updateCourseAnnouncement);
router.patch(
  "/courses/:courseId/announcements/:announcementId/archive",
  protect,
  archiveCourseAnnouncement,
);
router.patch(
  "/courses/:courseId/announcements/:announcementId/read",
  protect,
  markCourseAnnouncementRead,
);
router.patch("/:id/read", protect, markAsRead);

export default router;
