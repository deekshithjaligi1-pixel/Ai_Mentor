import { APP_ROUTES } from "./routeMap.js";

const destinations = new Map([
  ...Object.entries(APP_ROUTES),
  ["my learning", APP_ROUTES.mylearning],
  ["course", APP_ROUTES.courses],
  ["watch history", APP_ROUTES.history],
  ["discussions", APP_ROUTES.community],
  ["theme", APP_ROUTES.settings],
  ["language", APP_ROUTES.settings],
  ["theme in settings", APP_ROUTES.settings],
]);

export function detectNavigation(message) {
  const text = message
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "");
  if (text === "watch history") return APP_ROUTES.history;
  const command = text.match(
    /^(?:please )?(?:open|go to|take me to|show(?: me)?|browse|visit|change) (?:(?:my|a|the) )?(.+)$/,
  );
  return command ? (destinations.get(command[1]) ?? null) : null;
}
