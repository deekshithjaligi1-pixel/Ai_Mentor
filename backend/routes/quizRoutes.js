import express from "express";
import { Course, Module, Lesson, LessonContent, QuizAttempt } from "../models/modelAssociations.js";
import { protect } from "../middleware/authMiddleware.js";
import validate from "../middleware/validate.js";
import { generateQuizSchema, submitQuizSchema } from "../schemas/aiSchema.js";

const router = express.Router();

async function getAccessibleLesson(req, res, courseId, lessonId) {
  const course = await Course.findByPk(courseId);

  if (!course || course.status === "deleted" || course.status === "disabled") {
    res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Course not found", details: [] },
    });
    return null;
  }

  const isAdmin = ["admin", "superadmin"].includes(req.user.role);
  const isFree = Number(course.priceValue) === 0;
  const isPurchased = req.user.purchasedCourses?.some(
    (item) => String(item.courseId) === String(courseId),
  );

  if (!isAdmin && !isFree && !isPurchased) {
    res.status(403).json({
      success: false,
      error: { code: "FORBIDDEN", message: "Course access denied", details: [] },
    });
    return null;
  }

  const lesson = await Lesson.findOne({
    where: { id: lessonId },
    include: [
      { model: Module, where: { courseId }, required: true },
      { model: LessonContent, as: "content", required: false },
    ],
  });

  if (!lesson) {
    res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Lesson not found", details: [] },
    });
    return null;
  }

  return lesson;
}

router.post("/generate", protect, validate(generateQuizSchema), async (req, res) => {
  try {
    const courseId = Number(req.body.courseId);
    const lessonId = Number(req.body.lessonId);

    const lesson = await getAccessibleLesson(req, res, courseId, lessonId);

    if (!lesson) return;

    if (!process.env.AI_SERVICE_URL) {
      return res.status(503).json({
        success: false,
        error: {
          code: "AI_SERVICE_UNAVAILABLE",
          message: "AI service is unavailable",
          details: [],
        },
      });
    }

    const keyConcepts =
      typeof lesson.content?.keyConcepts === "string"
        ? lesson.content.keyConcepts
        : JSON.stringify(lesson.content?.keyConcepts ?? "");

    const lessonText = [lesson.title, lesson.content?.introduction ?? "", keyConcepts]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 30000);

    if (lessonText.trim().length < 10) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INSUFFICIENT_LESSON_CONTENT",
          message: "This lesson does not have enough content to generate a quiz",
          details: [],
        },
      });
    }

    const response = await fetch(`${process.env.AI_SERVICE_URL}/generate-quiz`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lesson: lessonText }),
    });

    if (!response.ok) {
      return res.status(502).json({
        success: false,
        error: {
          code: "QUIZ_GENERATION_FAILED",
          message: "Quiz generation failed",
          details: [],
        },
      });
    }

    const generated = await response.json();
    const questions = generated?.questions;

    const validQuestions =
      Array.isArray(questions) &&
      questions.length > 0 &&
      questions.length <= 20 &&
      questions.every(
        (question) =>
          typeof question.question === "string" &&
          question.question.trim().length > 0 &&
          Array.isArray(question.options) &&
          question.options.length === 4 &&
          question.options.every(
            (option) => typeof option === "string" && option.trim().length > 0,
          ) &&
          Number.isInteger(question.correct_index) &&
          question.correct_index >= 0 &&
          question.correct_index <= 3 &&
          typeof question.explanation === "string",
      );

    if (!validQuestions) {
      return res.status(502).json({
        success: false,
        error: {
          code: "INVALID_QUIZ_RESPONSE",
          message: "AI service returned invalid quiz questions",
          details: [],
        },
      });
    }

    const attempt = await QuizAttempt.create({
      userId: req.user.id,
      courseId,
      lessonId,
      questions,
      completed: false,
    });

    return res.status(201).json({
      success: true,
      attemptId: attempt.id,
      courseId,
      lessonId,
      questions: questions.map(({ question, options }) => ({
        question,
        options,
      })),
    });
  } catch (error) {
    console.error("Quiz generation failed:", error.message);
    return res.status(500).json({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Quiz generation failed",
        details: [],
      },
    });
  }
});

router.post("/:attemptId/submit", protect, validate(submitQuizSchema), async (req, res) => {
  try {
    const attempt = await QuizAttempt.findOne({
      where: {
        id: req.params.attemptId,
        userId: req.user.id,
        completed: false,
      },
    });

    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Active quiz attempt not found",
          details: [],
        },
      });
    }

    const questions = attempt.questions;
    const answers = req.body.answers;

    if (!Array.isArray(questions) || answers.length !== questions.length) {
      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_ANSWERS",
          message: "Submit one answer for each question",
          details: [],
        },
      });
    }

    const correctCount = questions.reduce(
      (count, question, index) => count + (answers[index] === question.correct_index ? 1 : 0),
      0,
    );

    const incorrectCount = questions.length - correctCount;
    const score = Math.round((correctCount / questions.length) * 100);

    const reviewQuestions = questions.map((question, index) => {
      const selectedIndex = answers[index];
      const isCorrect = selectedIndex === question.correct_index;

      return {
        question: question.question,
        userAnswer: selectedIndex === null ? "Not answered" : question.options[selectedIndex],
        correctAnswer: question.options[question.correct_index],
        explanation: question.explanation || "",
        isCorrect,
      };
    });

    attempt.answers = answers;
    attempt.score = score;
    attempt.correctCount = correctCount;
    attempt.incorrectCount = incorrectCount;
    attempt.completed = true;
    await attempt.save();

    return res.json({
      success: true,
      attemptId: attempt.id,
      courseId: attempt.courseId,
      lessonId: attempt.lessonId,
      score,
      correctCount,
      incorrectCount,
      totalQuestions: questions.length,
      completed: true,
      questions: reviewQuestions,
    });
  } catch (error) {
    console.error("Quiz submission failed:", error.message);
    return res.status(500).json({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Quiz submission failed",
        details: [],
      },
    });
  }
});

export default router;
