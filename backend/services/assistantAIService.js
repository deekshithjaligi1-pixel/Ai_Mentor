import { getAIServiceHeaders } from "../../shared/server/ai-client.mjs";
import buildLogger from "../utils/logger.js";
import { APP_ROUTES } from "./routeMap.js";
import { sanitizeCourseChunk, extractSafeNavigationRoute } from "../../chunkGuard.mjs";

const logger = buildLogger("ASSISTANT_AI");

const ALLOWED_APP_ROUTES = new Set(Object.values(APP_ROUTES));
const DEFAULT_TIMEOUT_MS = 20000;
const timeoutSetting = process.env.CHAT_TIMEOUT_MS;
const TIMEOUT_MS = timeoutSetting === undefined ? DEFAULT_TIMEOUT_MS : Number(timeoutSetting);

if (!Number.isSafeInteger(TIMEOUT_MS) || TIMEOUT_MS < 1) {
  throw new Error("CHAT_TIMEOUT_MS must be a positive integer");
}

export const askAssistantAI = async ({
  context,
  message,
  history = [],
  requestId,
  courseId,
  userId,
  lessonContext,
  stream = false,
  signal,
}) => {
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;

  if (!url || !key) {
    return {
      ok: false,
      category: "config",
      message: null,
    };
  }

  const safeMessage = sanitizeCourseChunk(message);
  const safeContext =
    context && typeof context === "object" && Array.isArray(context.courseChunks)
      ? {
          ...context,
          courseChunks: context.courseChunks.map((chunk) => sanitizeCourseChunk(chunk)),
        }
      : context;

  try {
    const response = await fetch(`${url.replace(/\/+$/, "")}/assistant/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(stream ? { Accept: "text/event-stream" } : {}),
        ...(await getAIServiceHeaders(key, requestId)),
      },
      body: JSON.stringify({
        message: safeMessage,
        history,
        context: safeContext,
        ...(lessonContext !== undefined ? { lessonContext } : {}),
        ...(courseId !== undefined ? { courseId } : {}),
        ...(userId !== undefined ? { userId } : {}),
      }),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
        : AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      const category =
        response.status === 429
          ? "rate_limited"
          : [408, 504].includes(response.status)
            ? "timeout"
            : response.status >= 500
              ? "unavailable"
              : "generic";

      logger.warn({ requestId, category, status: response.status }, "Assistant AI request failed");

      return {
        ok: false,
        category,
        message: null,
      };
    }

    if (stream) {
      if (!response.headers.get("content-type")?.includes("text/event-stream") || !response.body) {
        return { ok: false, category: "malformed_response" };
      }
      return { ok: true, stream: response.body };
    }

    let data;

    try {
      data = await response.json();
    } catch {
      return {
        ok: false,
        category: "malformed_response",
        message: null,
      };
    }

    if (data?.error) {
      return {
        ok: false,
        category: data.error,
        message: null,
      };
    }

    if (!data || typeof data.reply !== "string" || !data.reply.trim()) {
      return {
        ok: false,
        category: "malformed_response",
        message: null,
      };
    }

    const safeRoute = extractSafeNavigationRoute({
      explicitSystemRoute: data.route,
      allowSourceRoutes: false,
      allowedRoutes: ALLOWED_APP_ROUTES,
    });

    return {
      ok: true,
      text: data.reply,
      route: safeRoute,
      refused: data.refused === true,
      notInLesson: data.notInLesson === true,
    };
  } catch (error) {
    const category =
      error.name === "TimeoutError" || error.name === "AbortError" ? "timeout" : "network";

    logger.warn({ requestId, category }, "Assistant AI request failed");

    return {
      ok: false,
      category,
      message: null,
    };
  }
};
