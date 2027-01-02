import { z } from "zod";

const positiveIntId = z
  .string({ error: "Course ID is required" })
  .regex(/^[1-9]\d*$/, "Course ID must be a positive integer");

const uuidParam = (label) =>
  z.string({ error: `${label} is required` }).uuid(`${label} must be a valid UUID`);

const requiredBoundedText = (label, min, max) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(min, min === 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
    .max(max, `${label} cannot exceed ${max} characters`);

// 1. Contact Us
export const contactMessageSchema = z.object({
  email: z
    .string({ error: "Email is required" })
    .trim()
    .max(255, "Email cannot exceed 255 characters")
    .email("Email must be a valid email address"),
  subject: requiredBoundedText("Subject", 3, 200),
  message: requiredBoundedText("Message", 10, 5000),
});

// 2. Course Feedback
export const courseIdParamsSchema = z.object({
  courseId: positiveIntId,
});

export const submitFeedbackSchema = z.object({
  rating: z.coerce
    .number({ error: "Rating must be a number between 1 and 5" })
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5"),
  review: z.string().max(2000, "Review cannot exceed 2000 characters").optional().nullable(),
});

// 3. Learner Preferences
export const preferenceSchema = z.object({
  explanation_type: requiredBoundedText("Explanation type", 1, 100),
  learning_style: requiredBoundedText("Learning style", 1, 100),
  teaching_pace: requiredBoundedText("Teaching pace", 1, 100),
  example_type: requiredBoundedText("Example type", 1, 100),
  focus_area: requiredBoundedText("Focus area", 1, 100),
});

// 4. Notifications & Course Announcements
export const notificationIdParamsSchema = z.object({
  id: uuidParam("Notification ID"),
});

export const announcementParamsSchema = z.object({
  courseId: positiveIntId,
  announcementId: uuidParam("Announcement ID"),
});

export const listAnnouncementsQuerySchema = z.object({
  includeArchived: z.enum(["true", "false"]).optional(),
});

export const createAnnouncementSchema = z.object({
  title: requiredBoundedText("Title", 1, 180),
  message: requiredBoundedText("Message", 1, 5000),
});

export const updateAnnouncementSchema = z
  .object({
    title: requiredBoundedText("Title", 1, 180).optional(),
    message: requiredBoundedText("Message", 1, 5000).optional(),
  })
  .refine((data) => data.title !== undefined || data.message !== undefined, {
    message: "At least one of title or message is required",
  });
