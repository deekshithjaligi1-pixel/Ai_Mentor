// Weekly activity must come from verified analytics data.
export const EMPTY_WEEKLY_ACTIVITY = [];

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Creates a local calendar date key.
 * Example: 2026-12-20
 */
export const formatDateKey = (date) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return null;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

/**
 * Parses a session date without allowing invalid dates.
 */
export const getSessionDateKey = (value) => {
  if (!value) return null;

  // A date-only value should remain the same calendar day.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  const date = new Date(value);

  return formatDateKey(date);
};

/**
 * Converts a verified study session into hours.
 *
 * The existing Analytics page treats both `hours` and `duration`
 * as hours. Keep that convention here for consistency.
 */
export const getSessionHours = (session) => {
  const value = Number(session?.hours ?? session?.duration ?? 0);

  return Number.isFinite(value) && value > 0 ? value : 0;
};

/**
 * Aggregates actual study sessions by local calendar day.
 */
export const getDailyActivity = (sessions = []) => {
  if (!Array.isArray(sessions)) return {};

  const activity = {};

  sessions.forEach((session) => {
    const dateKey = getSessionDateKey(session?.date);

    if (!dateKey) return;

    const hours = getSessionHours(session);

    // A session must have a valid date and positive study time.
    if (hours <= 0) return;

    activity[dateKey] = (activity[dateKey] || 0) + hours;
  });

  return activity;
};

/**
 * Returns current and best streak based only on recorded study days.
 *
 * Current streak:
 * - Ends today if the learner studied today.
 * - Otherwise may end yesterday.
 *
 * No activity means no streak.
 */
export const calculateStudyStreaks = (activity, today = new Date()) => {
  const dates = Object.keys(activity || {})
    .filter((key) => activity[key] > 0)
    .sort();

  if (dates.length === 0) {
    return {
      currentStreak: 0,
      bestStreak: 0,
    };
  }

  const studiedDates = new Set(dates);

  let bestStreak = 0;
  let runningStreak = 0;
  let previousDate = null;

  dates.forEach((key) => {
    const date = new Date(`${key}T00:00:00`);

    if (previousDate && date.getTime() - previousDate.getTime() === DAY_MS) {
      runningStreak += 1;
    } else {
      runningStreak = 1;
    }

    bestStreak = Math.max(bestStreak, runningStreak);
    previousDate = date;
  });

  const todayKey = formatDateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const yesterdayKey = formatDateKey(yesterday);

  let currentStreak = 0;

  let cursor = studiedDates.has(todayKey)
    ? new Date(today)
    : studiedDates.has(yesterdayKey)
      ? yesterday
      : null;

  while (cursor && studiedDates.has(formatDateKey(cursor))) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    currentStreak,
    bestStreak,
  };
};

/**
 * Generates calendar cells for the selected month.
 * Monday is the first day of the week.
 */
export const getCalendarDays = (year, month) => {
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const mondayOffset = (firstDay.getDay() + 6) % 7;

  return [
    ...Array(mondayOffset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
};
