// Activity dates are grouped using the configured activity timezone.
export const ACTIVITY_TIME_ZONE = "Asia/Kolkata";

// Kept for backward compatibility with existing imports.
export const EMPTY_WEEKLY_ACTIVITY = [];

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

const DATE_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "long",
  day: "numeric",
  year: "numeric",
});

const isValidDateKey = (dateKey) => {
  if (typeof dateKey !== "string" || !DATE_KEY_PATTERN.test(dateKey)) {
    return false;
  }

  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));

  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};

const getDateParts = (date, timeZone = ACTIVITY_TIME_ZONE) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

const getValidHours = (value) => {
  const hours = Number(value);

  return Number.isFinite(hours) && hours > 0 ? hours : 0;
};

export const getDateKey = (value, timeZone = ACTIVITY_TIME_ZONE) => {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const { year, month, day } = getDateParts(date, timeZone);

  return `${year}-${month}-${day}`;
};

export const getTodayDateKey = (now = new Date(), timeZone = ACTIVITY_TIME_ZONE) =>
  getDateKey(now, timeZone);

export const shiftDateKey = (dateKey, amount) => {
  if (!isValidDateKey(dateKey) || !Number.isInteger(amount)) {
    return null;
  }

  const [year, month, day] = dateKey.split("-").map(Number);

  const date = new Date(Date.UTC(year, month - 1, day + amount, 12));

  return date.toISOString().slice(0, 10);
};

export const getMonthDate = (dateKey) => {
  if (!isValidDateKey(dateKey)) {
    return null;
  }

  const [year, month] = dateKey.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, 1, 12));
};

export const formatMonthLabel = (date) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return "";
  }

  return MONTH_FORMATTER.format(date);
};

export const formatActivityDate = (dateKey) => {
  if (!isValidDateKey(dateKey)) {
    return "Unknown date";
  }

  const [year, month, day] = dateKey.split("-").map(Number);

  return DATE_LABEL_FORMATTER.format(new Date(Date.UTC(year, month - 1, day, 12)));
};

export const buildDailyActivity = (sessions = [], timeZone = ACTIVITY_TIME_ZONE) => {
  const totals = new Map();

  if (!Array.isArray(sessions)) {
    return [];
  }

  sessions.forEach((session) => {
    const dateKey = getDateKey(session?.date, timeZone);

    const hours = getValidHours(session?.hours ?? session?.duration ?? 0);

    if (!dateKey || hours <= 0) {
      return;
    }

    const total = (totals.get(dateKey) || 0) + hours;

    if (Number.isFinite(total)) {
      totals.set(dateKey, total);
    }
  });

  return [...totals.entries()]
    .map(([date, hours]) => ({
      date,
      hours: Number(hours.toFixed(4)),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
};

export const calculateStreaks = (
  dailyActivity = [],
  now = new Date(),
  timeZone = ACTIVITY_TIME_ZONE,
) => {
  const today = getTodayDateKey(now, timeZone);

  if (!today) {
    return {
      currentStreak: 0,
      bestStreak: 0,
    };
  }

  const activeDates = new Set(
    (Array.isArray(dailyActivity) ? dailyActivity : [])
      .filter(
        (entry) =>
          isValidDateKey(entry?.date) && getValidHours(entry?.hours) > 0 && entry.date <= today,
      )
      .map((entry) => entry.date),
  );

  const yesterday = shiftDateKey(today, -1);

  let currentStreak = 0;

  let cursor = activeDates.has(today) ? today : yesterday;

  while (cursor && activeDates.has(cursor)) {
    currentStreak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  const sortedDates = [...activeDates].sort();

  let bestStreak = 0;
  let runningStreak = 0;
  let previousDate = null;

  sortedDates.forEach((date) => {
    runningStreak = previousDate && shiftDateKey(previousDate, 1) === date ? runningStreak + 1 : 1;

    bestStreak = Math.max(bestStreak, runningStreak);
    previousDate = date;
  });

  return {
    currentStreak,
    bestStreak,
  };
};

export const buildWeeklyActivity = (
  dailyActivity = [],
  now = new Date(),
  timeZone = ACTIVITY_TIME_ZONE,
) => {
  const today = getTodayDateKey(now, timeZone);

  if (!today) {
    return [];
  }

  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(now);

  const weekdayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);

  if (weekdayIndex === -1) {
    return [];
  }

  const mondayOffset = weekdayIndex === 0 ? -6 : 1 - weekdayIndex;

  const monday = shiftDateKey(today, mondayOffset);

  if (!monday) {
    return [];
  }

  const totals = new Map();

  (Array.isArray(dailyActivity) ? dailyActivity : []).forEach((entry) => {
    if (!isValidDateKey(entry?.date)) {
      return;
    }

    const hours = getValidHours(entry?.hours);

    if (hours > 0 && entry.date <= today) {
      const total = (totals.get(entry.date) || 0) + hours;

      if (Number.isFinite(total)) {
        totals.set(entry.date, total);
      }
    }
  });

  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, index) => {
    const date = shiftDateKey(monday, index);
    const hours = date ? totals.get(date) || 0 : 0;

    return {
      day,
      date,
      hours: Number(hours.toFixed(1)),
    };
  });
};

export const getCalendarDays = (
  monthDate,
  dailyActivity = [],
  referenceDateKey = getTodayDateKey(),
) => {
  if (!(monthDate instanceof Date) || Number.isNaN(monthDate.getTime())) {
    return [];
  }

  const year = monthDate.getUTCFullYear();
  const month = monthDate.getUTCMonth();

  const firstDay = new Date(Date.UTC(year, month, 1, 12));

  const mondayFirstOffset = (firstDay.getUTCDay() + 6) % 7;

  const daysInMonth = new Date(Date.UTC(year, month + 1, 0, 12)).getUTCDate();

  const cellCount = Math.ceil((mondayFirstOffset + daysInMonth) / 7) * 7;

  const activityByDate = new Map();

  (Array.isArray(dailyActivity) ? dailyActivity : []).forEach((entry) => {
    if (!isValidDateKey(entry?.date)) {
      return;
    }

    const hours = getValidHours(entry?.hours);

    if (hours > 0 && isValidDateKey(referenceDateKey) && entry.date <= referenceDateKey) {
      const total = (activityByDate.get(entry.date) || 0) + hours;

      if (Number.isFinite(total)) {
        activityByDate.set(entry.date, total);
      }
    }
  });

  return Array.from({ length: cellCount }, (_, index) => {
    const date = new Date(Date.UTC(year, month, index - mondayFirstOffset + 1, 12));

    const dateKey = date.toISOString().slice(0, 10);
    const hours = activityByDate.get(dateKey) || 0;

    return {
      dateKey,
      day: date.getUTCDate(),
      inCurrentMonth: date.getUTCMonth() === month,
      hours,
      hasActivity: hours > 0,
      label: `${formatActivityDate(dateKey)}: ${hours.toFixed(1)} study hours`,
    };
  });
};

export const getActivityLevel = (hours) => {
  const value = Number(hours);

  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  if (value < 0.5) return 1;
  if (value < 1.5) return 2;
  if (value < 3) return 3;

  return 4;
};
