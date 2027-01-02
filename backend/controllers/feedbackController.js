import CourseFeedback from "../models/CourseFeedback.js";
import Course from "../models/Course.js";
import { sequelize } from "../config/db.js";
import {
  AppError,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  forwardError,
} from "../utils/error.js";
import Module from "../models/Module.js";
import Lesson from "../models/Lesson.js";
const MAX_REVIEW_LENGTH = 1000;

const validateReviewCompletion = async (courseId, purchasedCourses) => {
  const enrollment = (purchasedCourses || []).find(
    (course) => String(course.courseId) === String(courseId),
  );

  if (!enrollment) {
    return {
      enrolled: false,
      completed: false,
    };
  }

  const modules = await Module.findAll({
    attributes: ["id"],
    where: { courseId },
  });

  const moduleIds = modules.map((module) => module.id);

  if (moduleIds.length === 0) {
    return {
      enrolled: true,
      completed: false,
    };
  }

  const lessons = await Lesson.findAll({
    attributes: ["id"],
    where: {
      moduleId: moduleIds,
    },
  });

  if (lessons.length === 0) {
    return {
      enrolled: true,
      completed: false,
    };
  }

  const completedLessonIds = new Set(
    (enrollment.progress?.completedLessons || []).map((lesson) =>
      lesson && typeof lesson === "object" ? String(lesson.lessonId) : String(lesson),
    ),
  );

  const completed = lessons.every((lesson) => completedLessonIds.has(String(lesson.id)));

  return {
    enrolled: true,
    completed,
  };
};

/* ===========================
   SUBMIT / UPDATE FEEDBACK
=========================== */
export const submitFeedback = async (req, res, next) => {
  try {
    const courseId = Number(req.params.courseId);
    const { rating, review = "" } = req.body;
    const userId = req.user.id;

    if (!Number.isSafeInteger(courseId) || courseId <= 0) {
      return forwardError(next, res, new BadRequestError("Invalid course ID"));
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return forwardError(
        next,
        res,
        new BadRequestError("Rating must be an integer between 1 and 5"),
      );
    }

    if (typeof review !== "string") {
      return forwardError(next, res, new BadRequestError("Review must be valid text"));
    }

    const trimmedReview = review.trim();

    if (trimmedReview.length > MAX_REVIEW_LENGTH) {
      return forwardError(
        next,
        res,
        new BadRequestError(`Review cannot exceed ${MAX_REVIEW_LENGTH} characters`),
      );
    }

    const course = await Course.findByPk(courseId);

    if (!course) {
      return forwardError(next, res, new NotFoundError("Course not found"));
    }

    const eligibility = await validateReviewCompletion(courseId, req.user.purchasedCourses);

    if (!eligibility.enrolled) {
      return forwardError(
        next,
        res,
        new ForbiddenError("You must be enrolled in this course to review it"),
      );
    }

    if (!eligibility.completed) {
      return forwardError(
        next,
        res,
        new ForbiddenError("You must complete all lessons before submitting a review"),
      );
    }

    const [feedback, created] = await CourseFeedback.findOrCreate({
      where: {
        courseId,
        userId,
      },
      defaults: {
        courseId,
        userId,
        rating,
        review: trimmedReview,
      },
    });

    if (!created) {
      await feedback.update({
        rating,
        review: trimmedReview,
        userName: req.user.name || req.user.firstName || "Student",
        userAvatar: req.user.avatar_url || null,
      });
    }

    const [aggregate] = await CourseFeedback.findAll({
      attributes: [
        [sequelize.fn("AVG", sequelize.col("rating")), "avgRating"],
        [sequelize.fn("COUNT", sequelize.col("id")), "totalReviews"],
      ],
      where: { courseId },
      raw: true,
    });

    const avgRating = Number(aggregate?.avgRating || 0).toFixed(1);
    const totalReviews = Number(aggregate?.totalReviews || 0);

    await Course.update({ rating: Number(avgRating) }, { where: { id: courseId } });

    return res.status(created ? 201 : 200).json({
      message: created ? "Review submitted successfully" : "Review updated successfully",
      feedback,
      avgRating,
      totalReviews,
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Server error",
      ),
      error,
    );
  }
};

/* ===========================
   GET FEEDBACK FOR A COURSE
=========================== */
export const getCourseFeedback = async (req, res, next) => {
  try {
    const courseId = Number(req.params.courseId);

    if (!Number.isSafeInteger(courseId) || courseId <= 0) {
      return forwardError(next, res, new BadRequestError("Invalid course ID"));
    }

    // Pagination: 10 reviews per page, maximum 50.
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 10);

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 50
    ) {
      return forwardError(next, res, new BadRequestError("Invalid pagination parameters"));
    }

    const offset = (page - 1) * limit;

    // Fetch only the reviews required for the current page.
    const reviews = await CourseFeedback.findAll({
      where: { courseId },
      attributes: ["id", "rating", "review", "userName", "userAvatar", "createdAt", "updatedAt"],
      order: [
        ["createdAt", "DESC"],
        ["id", "DESC"],
      ],
      limit,
      offset,
    });

    // Calculate overall rating and review count.
    const [aggregate] = await CourseFeedback.findAll({
      where: { courseId },
      attributes: [
        [sequelize.fn("AVG", sequelize.col("rating")), "avgRating"],
        [sequelize.fn("COUNT", sequelize.col("id")), "totalReviews"],
      ],
      raw: true,
    });

    const totalReviews = Number(aggregate?.totalReviews || 0);
    const avgRating = Number(aggregate?.avgRating || 0).toFixed(1);

    // Calculate rating breakdown across ALL reviews, not just this page.
    const ratingCounts = await CourseFeedback.findAll({
      where: { courseId },
      attributes: ["rating", [sequelize.fn("COUNT", sequelize.col("id")), "count"]],
      group: ["rating"],
      raw: true,
    });

    const breakdown = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };

    ratingCounts.forEach((item) => {
      breakdown[item.rating] = Number(item.count);
    });

    const totalPages = Math.ceil(totalReviews / limit);

    return res.json({
      avgRating,
      totalReviews,
      breakdown,
      reviews,
      pagination: {
        currentPage: page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to load reviews",
      ),
      error,
    );
  }
};

/* ===========================
   GET CURRENT USER'S FEEDBACK
=========================== */
export const getMyFeedback = async (req, res, next) => {
  try {
    const courseId = parseInt(req.params.courseId, 10);
    const userId = req.user.id;

    const feedback = await CourseFeedback.findOne({ where: { courseId, userId } });

    if (!feedback) {
      return res.json({ exists: false });
    }

    return res.json({
      exists: true,
      feedback: {
        id: feedback.id,
        rating: feedback.rating,
        review: feedback.review,
        createdAt: feedback.createdAt,
      },
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to load your review",
      ),
      error,
    );
  }
};

/* ===========================
   DELETE FEEDBACK
=========================== */
export const deleteFeedback = async (req, res, next) => {
  try {
    const courseId = parseInt(req.params.courseId, 10);
    const userId = req.user.id;

    const feedback = await CourseFeedback.findOne({ where: { courseId, userId } });
    if (!feedback) {
      return forwardError(next, res, new NotFoundError("Review not found"));
    }

    await feedback.destroy();

    // Recompute average after deletion
    const result = await CourseFeedback.findAll({
      where: { courseId },
      attributes: [
        [sequelize.fn("AVG", sequelize.col("rating")), "avgRating"],
        [sequelize.fn("COUNT", sequelize.col("id")), "totalReviews"],
      ],
      raw: true,
    });

    const avgRating = parseFloat(result[0]?.avgRating || 0).toFixed(1);
    await Course.update({ rating: parseFloat(avgRating) || null }, { where: { id: courseId } });

    return res.json({
      message: "Review deleted",
      avgRating,
      totalReviews: parseInt(result[0]?.totalReviews || 0, 10),
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to delete review",
      ),
      error,
    );
  }
};
