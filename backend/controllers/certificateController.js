import { Op } from "sequelize";
import Course from "../models/Course.js";
import { generateCertificatePDF } from "../templates/certificateTemplate.js";
import {
  AppError,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  forwardError,
} from "../utils/error.js";

const normalizeCourseId = (courseId) => {
  if (courseId === null || courseId === undefined) return null;
  if (typeof courseId === "string" && courseId.trim() === "") return null;
  if (typeof courseId === "number" && !Number.isFinite(courseId)) return null;

  const numericId = Number(courseId);
  if (Number.isInteger(numericId)) {
    return numericId;
  }

  return String(courseId);
};

const resolveTotalLessons = (dbCourse) => {
  if (!dbCourse) {
    return 10; // default fallback
  }

  const lessonsText = typeof dbCourse.lessons === "string" ? dbCourse.lessons : null;

  if (typeof dbCourse.lessonsCount === "number" && !Number.isNaN(dbCourse.lessonsCount)) {
    return dbCourse.lessonsCount;
  }

  if (lessonsText) {
    const parsedFromOf = lessonsText.includes(" of ")
      ? parseInt(lessonsText.split(" of ")[1])
      : NaN;

    const parsedFromFirst = Number.isNaN(parsedFromOf)
      ? parseInt(lessonsText.split(" ")[0])
      : parsedFromOf;

    return Number.isNaN(parsedFromFirst) ? 0 : parsedFromFirst;
  }

  return 0;
};

const resolveCourseProgress = (pCourse, dbCourse) => {
  const totalLessons = resolveTotalLessons(dbCourse);

  const completedLessonsList = pCourse?.progress?.completedLessons || [];
  let completedLessons = completedLessonsList.length;

  // Fallback checking lessonData as users might have watchHistory.progressPercent = 100
  const lessonData = pCourse?.progress?.lessonData || {};
  const actualCompleted = Object.values(lessonData).filter(
    (l) => l?.watchHistory?.progressPercent >= 95,
  ).length;
  if (actualCompleted > completedLessons) {
    completedLessons = actualCompleted;
  }

  if (completedLessons > totalLessons && totalLessons > 0) {
    completedLessons = totalLessons;
  }

  // Mark as completed
  const isCompleted = totalLessons > 0 && completedLessons >= totalLessons;

  return { totalLessons, completedLessons, isCompleted };
};

const normalizeName = (name = "") => {
  return name
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
};

const isValidSimilarName = (originalName, enteredName) => {
  const original = normalizeName(originalName);
  const entered = normalizeName(enteredName);

  if (!entered || entered.length < 3) return false;
  if (original === entered) return true;
  if (original.includes(entered) || entered.includes(original)) {
    return true;
  }
  let matchCount = 0;
  for (let char of entered) {
    if (original.includes(char)) {
      matchCount++;
    }
  }
  const similarity = matchCount / Math.max(original.length, entered.length);
  return similarity >= 0.7;
};

export const getCertificates = async (req, res, next) => {
  try {
    const user = req.user;
    if (!user) return forwardError(next, res, new NotFoundError("User not found"));

    const purchasedCourses = Array.isArray(user.purchasedCourses) ? user.purchasedCourses : [];
    const stats = {
      totalEnrolled: purchasedCourses.length,
      completed: 0,
      certificatesEarned: 0,
      inProgress: 0,
    };

    if (purchasedCourses.length === 0) {
      return res.json({ stats, courses: [] });
    }

    const courseIds = [
      ...new Set(
        purchasedCourses
          .map((pCourse) => normalizeCourseId(pCourse?.courseId))
          .filter((id) => id !== null),
      ),
    ];

    const coursesById = new Map();
    if (courseIds.length > 0) {
      const dbCourses =
        (await Course.findAll({
          where: { id: { [Op.in]: courseIds } },
          attributes: ["id", "title", "image", "category", "lessons", "lessonsCount"],
        })) || [];

      for (const course of dbCourses) {
        const normalizedId = normalizeCourseId(course?.id);
        if (normalizedId !== null) {
          coursesById.set(normalizedId, course);
        }
      }
    }

    const coursesData = [];

    for (const pCourse of purchasedCourses) {
      const normalizedId = normalizeCourseId(pCourse?.courseId);
      const dbCourse = normalizedId !== null ? coursesById.get(normalizedId) : undefined;
      const { totalLessons, completedLessons, isCompleted } = resolveCourseProgress(
        pCourse,
        dbCourse,
      );

      if (isCompleted) {
        stats.completed++;
        stats.certificatesEarned++;
      } else {
        stats.inProgress++;
      }

      coursesData.push({
        courseId: pCourse?.courseId,
        courseTitle: pCourse?.courseTitle || dbCourse?.title || "Unknown Course",
        courseImage: dbCourse?.image || null,
        category: dbCourse?.category || "General",
        isCompleted,
        completedLessons,
        totalLessons,
      });
    }

    res.json({ stats, courses: coursesData });
  } catch (err) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        err?.message || "Certificate lookup failed",
      ),
      err,
    );
  }
};

export const generateCertificate = async (req, res, next) => {
  try {
    const { courseId, enteredName } = req.query;
    if (!courseId) return forwardError(next, res, new BadRequestError("courseId is required"));

    const user = req.user;
    if (!user) return forwardError(next, res, new NotFoundError("User not found"));

    const originalName = user.name || "";
    // Validate entered name
    if (enteredName && !isValidSimilarName(originalName, enteredName)) {
      return forwardError(
        next,
        res,
        new BadRequestError("Entered name is too different from your account name."),
      );
    }
    const finalName = enteredName?.trim() || originalName;

    const purchasedCourses = user.purchasedCourses || [];
    const pCourse = purchasedCourses.find((c) => Number(c.courseId) === Number(courseId));

    if (!pCourse)
      return forwardError(next, res, new NotFoundError("Course not found for this user"));

    const dbCourse = await Course.findByPk(courseId);

    const { isCompleted } = resolveCourseProgress(pCourse, dbCourse);

    if (!isCompleted) {
      return forwardError(
        next,
        res,
        new ForbiddenError("You must complete the course before generating a certificate"),
      );
    }

    const courseTitle = pCourse.courseTitle || dbCourse?.title || "Unknown Course";

    // Format date text
    const dateText = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    // Call function to generate PDF
    const pdfBytes = await generateCertificatePDF(finalName, courseTitle, dateText);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=Certificate_${courseId}.pdf`);
    res.send(Buffer.from(pdfBytes));
  } catch (err) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        err?.message || "Certificate generation failed",
      ),
      err,
    );
  }
};
