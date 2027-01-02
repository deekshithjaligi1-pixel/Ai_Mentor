import { Course } from "../models/index.js";
import {
  hasSyllabus,
  persistSyllabus,
  requestSyllabus,
  SyllabusConflictError,
  SyllabusServiceError,
} from "../services/syllabusService.js";
import { encodeEvent } from "../../shared/sse.mjs";

const logSyllabusFailure = (req, code) => {
  console.error(
    JSON.stringify({
      level: "error",
      requestId: req.id,
      context: "syllabusController.generate",
      method: req.method,
      route: req.originalUrl.split("?")[0],
      adminId: req.admin?.id,
      errorCode: code,
    }),
  );
};

export const generateCourseSyllabus = async (req, res) => {
  const controller = new AbortController();
  const abortOnDisconnect = () => {
    if (!res.writableEnded) controller.abort();
  };
  req.on("aborted", abortOnDisconnect);
  res.on("close", abortOnDisconnect);

  try {
    const course = await Course.findByPk(req.params.id);
    if (!course) return res.status(404).json({ message: "Course not found" });

    if (await hasSyllabus(course.id)) {
      throw new SyllabusConflictError();
    }

    let data;
    const streaming = req.headers?.accept?.includes("text/event-stream");
    const startStream = () => {
      if (res.headersSent) return;
      res.set({
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
    };
    try {
      data = await requestSyllabus(course, {
        signal: controller.signal,
        shutdownSignal: req.app.locals.shutdownSignal,
        ...(streaming
          ? {
              onProgress: (name, payload) => {
                if (controller.signal.aborted) return;
                startStream();
                res.write(encodeEvent(name, payload));
              },
            }
          : {}),
      });
    } catch (error) {
      if (res.headersSent) {
        if (!res.destroyed)
          res.end(encodeEvent("error", { message: "Syllabus generation failed" }));
        return;
      }
      if (error instanceof SyllabusServiceError) {
        if (error.code === "CLIENT_DISCONNECT") return;
        logSyllabusFailure(req, error.code);
        return res.status(error.status).json({
          success: false,
          retryable: error.retryable,
          code: error.code,
          message: "Syllabus generation is temporarily unavailable",
          requestId: req.id,
        });
      }
      if (controller.signal.aborted) return;
      throw error;
    }

    if (controller.signal.aborted) return;
    await persistSyllabus(course.id, data);

    if (streaming) {
      startStream();
      return res.end(encodeEvent("done", { message: "Syllabus generated successfully", data }));
    }
    return res.json({ message: "Syllabus generated successfully", data });
  } catch (error) {
    if (res.headersSent) {
      if (!res.destroyed) res.end(encodeEvent("error", { message: "Syllabus could not be saved" }));
      return;
    }
    if (error instanceof SyllabusConflictError) {
      return res.status(error.status).json({
        success: false,
        code: error.code,
        message: error.message,
        requestId: req.id,
      });
    }
    logSyllabusFailure(req, "PERSISTENCE_FAILURE");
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
