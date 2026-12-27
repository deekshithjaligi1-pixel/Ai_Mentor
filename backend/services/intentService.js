import { detectNavigation } from "./navigationService.js";
export const detectIntent = (message) => {
  const text = message.toLowerCase();

  // =========================
  // INFORMATION INTENTS FIRST
  // =========================

  if (
    text.includes("enrolled course") ||
    text.includes("my courses") ||
    text.includes("courses enrolled") ||
    text.includes("what courses") ||
    text.includes("which courses")
  ) {
    return {
      type: "course_info",
    };
  }

  if (
    text.includes("my preferences") ||
    text.includes("what are my preferences") ||
    text.includes("show my preferences") ||
    text.includes("explanation type") ||
    text.includes("learning style") ||
    text.includes("teaching pace") ||
    text.includes("example type") ||
    text.includes("focus area") ||
    text.includes("learning goal") ||
    text.includes("experience level") ||
    text.includes("weekly commitment")
  ) {
    return {
      type: "preference_info",
    };
  }

  if (
    text.includes("theme") ||
    text.includes("language setting") ||
    text.includes("current language") ||
    text.includes("my settings")
  ) {
    return {
      type: "settings_info",
    };
  }

  if (
    text.includes("progress") ||
    text.includes("how am i doing") ||
    text.includes("completed lessons") ||
    text.includes("learning progress") ||
    text.includes("course progress")
  ) {
    return {
      type: "progress_info",
    };
  }

  if (
    text.includes("current lesson") ||
    text.includes("where was i") ||
    text.includes("continue learning")
  ) {
    return {
      type: "current_lesson",
    };
  }

  const route = detectNavigation(message);
  if (route) return { type: "navigation", route };
  return { type: "ai" };
};
