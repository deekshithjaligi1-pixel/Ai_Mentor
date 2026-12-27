import Notification from "../models/Notification.js";
import { sendServerError, describeError } from "../utils/apiError.js";
import buildLogger from "../utils/logger.js";
import User from "../models/User.js";
import { CourseAnnouncement, CourseAnnouncementRead } from "../models/CourseAnnouncement.js";
const log = buildLogger("NOTIFICATION");

// @desc    Get unread notification count
// @route   GET /api/notifications/unread-count
// @access  Private
export const getUnreadCount = async (req, res, _next) => {
  try {
    const count = await Notification.count({
      where: {
        userId: req.user.id,
        unread: true,
      },
    });

    res.status(200).json({ count });
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.getUnreadCount");
  }
};

export const getNotifications = async (req, res, _next) => {
  try {
    const notifications = await Notification.findAll({
      where: { userId: req.user.id },
      order: [["createdAt", "DESC"]],
      limit: 50,
    });

    res.status(200).json(notifications);
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.getNotifications");
  }
};

// @desc    Mark notification as read
// @route   PATCH /api/notifications/:id/read
// @access  Private
export const markAsRead = async (req, res, _next) => {
  try {
    const notification = await Notification.findOne({
      where: { id: req.params.id, userId: req.user.id },
    });

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found",
        requestId: req.id,
      });
    }

    notification.unread = false;
    await notification.save();

    res.status(200).json(notification);
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.markAsRead");
  }
};

// @desc    Mark all notifications as read
// @route   PATCH /api/notifications/read-all
// @access  Private
export const markAllAsRead = async (req, res, _next) => {
  try {
    await Notification.update({ unread: false }, { where: { userId: req.user.id, unread: true } });

    res.status(200).json({ message: "All notifications marked as read" });
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.markAllAsRead");
  }
};

// @desc    Clear all notifications
// @route   DELETE /api/notifications/clear
// @access  Private
export const clearAll = async (req, res, _next) => {
  try {
    await Notification.destroy({
      where: { userId: req.user.id },
    });

    res.status(200).json({ message: "All notifications cleared" });
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.clearAll");
  }
};

/**
 * Utility function to create a notification
 * Can be used from other controllers
 */
export const createNotification = async (
  userId,
  { title, message, type, metadata = null, transaction } = {},
) => {
  try {
    const options = transaction ? { transaction } : {};

    const notification = await Notification.create(
      {
        userId,
        title,
        message,
        type,
        metadata,
      },
      options,
    );

    return notification;
  } catch (error) {
    if (transaction) {
      throw error;
    }
    log.error(describeError(error), "Error creating notification");
    return null;
  }
};

const STAFF_ROLES = new Set(["admin", "superadmin"]);

const isStaffUser = (user) => STAFF_ROLES.has(user?.role);

const isEnrolledInCourse = (user, courseId) =>
  Array.isArray(user?.purchasedCourses) &&
  user.purchasedCourses.some((course) => Number(course?.courseId) === Number(courseId));

const parseCourseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// @desc    List course announcements with per-learner read state
// @route   GET /api/notifications/courses/:courseId/announcements
// @access  Private (enrolled learners or staff)
export const listCourseAnnouncements = async (req, res) => {
  try {
    const courseId = parseCourseId(req.params.courseId);
    if (!courseId) {
      return res.status(400).json({ message: "Invalid course ID" });
    }

    const staff = isStaffUser(req.user);
    if (!staff && !isEnrolledInCourse(req.user, courseId)) {
      return res.status(403).json({ message: "Enrollment required to view announcements" });
    }

    const includeArchived = staff && req.query.includeArchived === "true";
    const where = includeArchived ? { courseId } : { courseId, status: "active" };

    const announcements = await CourseAnnouncement.findAll({
      where,
      order: [["createdAt", "DESC"]],
    });

    const ids = announcements.map((a) => a.id);
    const reads = ids.length
      ? await CourseAnnouncementRead.findAll({
          where: { userId: req.user.id, announcementId: ids },
          attributes: ["announcementId", "readAt"],
        })
      : [];

    const readMap = new Map(reads.map((r) => [r.announcementId, r.readAt]));

    const items = announcements.map((announcement) => {
      const json = typeof announcement.toJSON === "function" ? announcement.toJSON() : announcement;
      const readAt = readMap.get(json.id) || null;
      return {
        ...json,
        isRead: Boolean(readAt),
        readAt,
      };
    });

    const unreadCount = items.filter((item) => item.status === "active" && !item.isRead).length;

    return res.status(200).json({
      announcements: items,
      unreadCount,
      canManage: staff,
    });
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.listCourseAnnouncements");
  }
};

// @desc    Publish a course announcement
// @route   POST /api/notifications/courses/:courseId/announcements
// @access  Private (admin/superadmin only)
export const createCourseAnnouncement = async (req, res) => {
  try {
    const courseId = parseCourseId(req.params.courseId);
    if (!courseId) {
      return res.status(400).json({ message: "Invalid course ID" });
    }

    if (!isStaffUser(req.user)) {
      return res.status(403).json({ message: "Only authorized staff can publish announcements" });
    }

    const title = String(req.body?.title || "").trim();
    const message = String(req.body?.message || "").trim();

    if (!title || !message) {
      return res.status(400).json({ message: "Title and message are required" });
    }

    const announcement = await CourseAnnouncement.create({
      courseId,
      authorId: req.user.id,
      title,
      message,
      status: "active",
    });

    // Notify enrolled learners through the existing notification system
    try {
      const users = await User.findAll({ attributes: ["id", "purchasedCourses"] });
      const recipients = users.filter(
        (u) => u.id !== req.user.id && isEnrolledInCourse(u, courseId),
      );
      await Promise.all(
        recipients.map((recipient) =>
          createNotification(recipient.id, {
            title: `Announcement: ${title}`,
            message,
            type: "course",
            metadata: {
              kind: "course_announcement",
              courseId,
              announcementId: announcement.id,
            },
          }),
        ),
      );
    } catch (notifyErr) {
      log.error(describeError(notifyErr), "Failed to fan out announcement notifications");
    }

    const json = typeof announcement.toJSON === "function" ? announcement.toJSON() : announcement;
    return res.status(201).json({ ...json, isRead: false, readAt: null });
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.createCourseAnnouncement");
  }
};

// @desc    Update a course announcement
// @route   PATCH /api/notifications/courses/:courseId/announcements/:announcementId
// @access  Private (admin/superadmin only)
export const updateCourseAnnouncement = async (req, res) => {
  try {
    const courseId = parseCourseId(req.params.courseId);
    if (!courseId) {
      return res.status(400).json({ message: "Invalid course ID" });
    }

    if (!isStaffUser(req.user)) {
      return res.status(403).json({ message: "Only authorized staff can update announcements" });
    }

    const announcement = await CourseAnnouncement.findOne({
      where: { id: req.params.announcementId, courseId },
    });

    if (!announcement) {
      return res.status(404).json({ message: "Announcement not found" });
    }

    const title =
      req.body?.title !== undefined ? String(req.body.title).trim() : announcement.title;
    const message =
      req.body?.message !== undefined ? String(req.body.message).trim() : announcement.message;

    if (!title || !message) {
      return res.status(400).json({ message: "Title and message cannot be empty" });
    }

    announcement.title = title;
    announcement.message = message;
    await announcement.save();

    return res.status(200).json(announcement);
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.updateCourseAnnouncement");
  }
};

// @desc    Archive a course announcement
// @route   PATCH /api/notifications/courses/:courseId/announcements/:announcementId/archive
// @access  Private (admin/superadmin only)
export const archiveCourseAnnouncement = async (req, res) => {
  try {
    const courseId = parseCourseId(req.params.courseId);
    if (!courseId) {
      return res.status(400).json({ message: "Invalid course ID" });
    }

    if (!isStaffUser(req.user)) {
      return res.status(403).json({ message: "Only authorized staff can archive announcements" });
    }

    const announcement = await CourseAnnouncement.findOne({
      where: { id: req.params.announcementId, courseId },
    });

    if (!announcement) {
      return res.status(404).json({ message: "Announcement not found" });
    }

    announcement.status = "archived";
    announcement.archivedAt = new Date();
    await announcement.save();

    return res.status(200).json(announcement);
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.archiveCourseAnnouncement");
  }
};

// @desc    Mark a course announcement as read for the current learner
// @route   PATCH /api/notifications/courses/:courseId/announcements/:announcementId/read
// @access  Private (enrolled learners or staff)
export const markCourseAnnouncementRead = async (req, res) => {
  try {
    const courseId = parseCourseId(req.params.courseId);
    if (!courseId) {
      return res.status(400).json({ message: "Invalid course ID" });
    }

    const staff = isStaffUser(req.user);
    if (!staff && !isEnrolledInCourse(req.user, courseId)) {
      return res.status(403).json({ message: "Enrollment required to mark announcement as read" });
    }

    const where = staff
      ? { id: req.params.announcementId, courseId }
      : { id: req.params.announcementId, courseId, status: "active" };

    const announcement = await CourseAnnouncement.findOne({ where });
    if (!announcement) {
      return res.status(404).json({ message: "Announcement not found" });
    }

    const [readRecord] = await CourseAnnouncementRead.findOrCreate({
      where: { announcementId: announcement.id, userId: req.user.id },
      defaults: { readAt: new Date() },
    });

    return res.status(200).json({
      announcementId: announcement.id,
      isRead: true,
      readAt: readRecord.readAt,
    });
  } catch (error) {
    return sendServerError(req, res, error, "notificationController.markCourseAnnouncementRead");
  }
};
