import { Lesson } from "../models/index.js";
import {
  acceptSummary,
  getSummaryVersion,
  persistSummary,
  requestSummary,
  SummaryServiceError,
} from "../services/summaryService.js";

const MAX_TOPIC_LENGTH = 200;

const logSummaryFailure = (req, code) => {
  console.error(
    JSON.stringify({
      level: "error",
      requestId: req.id,
      context: "summaryController.generate",
      method: req.method,
      route: req.originalUrl.split("?")[0],
      adminId: req.admin?.id,
      errorCode: code,
    }),
  );
};

/**
 * @desc    Generate an introduction + key concepts for a lesson with the AI
 *          service and save them in LessonContent
 * @route   POST /api/admin/lessons/:id/generate-summary
 * @body    { topic?: string }  (defaults to the lesson title)
 * @access  Private
 */
export const generateLessonSummary = async (req, res) => {
  const controller = new AbortController();
  const abortOnDisconnect = () => {
    if (!res.writableEnded) controller.abort();
  };
  req.on("aborted", abortOnDisconnect);
  res.on("close", abortOnDisconnect);

  try {
    const lesson = await Lesson.findByPk(req.params.id);
    if (!lesson) {
      return res.status(404).json({ success: false, message: "Lesson not found" });
    }

    const rawTopic = req.body?.topic ?? lesson.title;
    const topic = typeof rawTopic === "string" ? rawTopic.trim() : "";
    if (!topic || topic.length > MAX_TOPIC_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Topic is required and must be at most ${MAX_TOPIC_LENGTH} characters`,
      });
    }
    const isPreview = req.query.preview === "true";
    // Capture the saved version before AI generation starts.
    const previewVersion = isPreview ? await getSummaryVersion(lesson.id) : undefined;

    let data;
    try {
      data = await requestSummary(topic, { signal: controller.signal });
    } catch (error) {
      if (error instanceof SummaryServiceError) {
        if (error.code === "CLIENT_DISCONNECT") return;
        logSummaryFailure(req, error.code);
        return res.status(error.status).json({
          success: false,
          retryable: error.retryable,
          code: error.code,
          message: "Summary generation is temporarily unavailable",
          requestId: req.id,
        });
      }
      if (controller.signal.aborted) return;
      throw error;
    }

    if (controller.signal.aborted) return;

    if (isPreview) {
      return res.status(200).json({
        success: true,
        message: "Summary preview generated successfully",
        data: {
          lessonId: lesson.id,
          introduction: data.introduction,
          keyConcepts: data.keyConcepts,
          version: previewVersion,
        },
      });
    }

    const content = await persistSummary(lesson.id, data);

    return res.status(200).json({
      success: true,
      message: "Summary generated successfully",
      data: {
        lessonId: lesson.id,
        introduction: content.introduction,
        keyConcepts: content.keyConcepts,
      },
    });
  } catch {
    logSummaryFailure(req, "PERSISTENCE_FAILURE");
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      requestId: req.id,
    });
  } finally {
    req.off("aborted", abortOnDisconnect);
    res.off("close", abortOnDisconnect);
  }
};
/**
 * @desc Accept and persist a reviewed AI lesson summary
 * @route POST /api/admin/lessons/:id/accept-summary
 * @access Private
 */
export const acceptLessonSummary = async (req, res) => {
  try {
    const lesson = await Lesson.findByPk(req.params.id);

    if (!lesson) {
      return res.status(404).json({
        success: false,
        message: "Lesson not found",
      });
    }

    const { introduction, keyConcepts, version } = req.body ?? {};

    if (
      typeof introduction !== "string" ||
      !introduction.trim() ||
      introduction.trim().length > 5000 ||
      !Array.isArray(keyConcepts) ||
      keyConcepts.length < 1 ||
      keyConcepts.length > 20 ||
      !keyConcepts.every(
        (concept) =>
          typeof concept === "string" && concept.trim().length > 0 && concept.trim().length <= 300,
      ) ||
      !(
        version === null ||
        (version &&
          typeof version === "object" &&
          Number.isInteger(version.id) &&
          typeof version.updatedAt === "string" &&
          !Number.isNaN(Date.parse(version.updatedAt)))
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid summary content or preview version",
      });
    }

    const content = await acceptSummary(
      lesson.id,
      {
        introduction: introduction.trim(),
        keyConcepts: keyConcepts.map((concept) => concept.trim()),
      },
      version,
    );

    return res.status(200).json({
      success: true,
      message: "Reviewed summary saved successfully",
      data: {
        lessonId: lesson.id,
        introduction: content.introduction,
        keyConcepts: content.keyConcepts,
      },
    });
  } catch (error) {
    if (error.code === "SUMMARY_VERSION_CONFLICT") {
      return res.status(409).json({
        success: false,
        code: error.code,
        message: "Summary has changed. Reload and review the latest version.",
      });
    }

    logSummaryFailure(req, "PERSISTENCE_FAILURE");

    return res.status(500).json({
      success: false,
      message: "Internal server error",
      requestId: req.id,
    });
  }
};
