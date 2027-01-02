import { detectNavigation } from "./navigationService.js";
export const detectIntent = (message) => {
  const text = message
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "");

  if (
    /^(?:what|which) courses (?:am i enrolled in|have i enrolled in|did i enroll in)$/.test(text) ||
    /^(?:show|list)(?: me)? my courses$/.test(text) ||
    /^(?:what are my courses|my courses)$/.test(text) ||
    /^list my enrolled courses$/.test(text)
  ) {
    return {
      type: "course_info",
    };
  }

  if (
    /^(?:(?:what is|what's) my|what are my|show(?: me)? my|tell me my|my) (?:preferences|learning goal|experience level|explanation type|learning style|teaching pace|example type|focus area|weekly commitment)$/.test(
      text,
    )
  ) {
    return {
      type: "preference_info",
    };
  }

  if (
    /^(?:(?:what is|what's) my|what are my|show(?: me)? my|tell me my|my) (?:settings|theme|language)$/.test(
      text,
    ) ||
    /^(?:what is my current (?:language|theme)|what language am i using)$/.test(text)
  ) {
    return {
      type: "settings_info",
    };
  }

  if (
    /^(?:what is my|how is my|show my|my) (?:course )?progress$/.test(text) ||
    /^(?:how am i doing|show my completed lessons|how many lessons have i completed)$/.test(text)
  ) {
    return {
      type: "progress_info",
    };
  }

  if (
    /^(?:what is my current lesson|current lesson|where was i|continue learning|resume learning)$/.test(
      text,
    )
  ) {
    return {
      type: "current_lesson",
    };
  }

  const route = detectNavigation(message);
  if (route) return { type: "navigation", route };
  return { type: "ai" };
};
