import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Flame, CalendarDays } from "lucide-react";

import {
  getDailyActivity,
  calculateStudyStreaks,
  getCalendarDays,
  formatDateKey,
} from "./learningActivityData";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const LearningActivityCard = ({ data = [] }) => {
  const today = new Date();

  const [currentMonth, setCurrentMonth] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1),
  );

  const dailyActivity = useMemo(() => getDailyActivity(data), [data]);

  const streaks = useMemo(() => calculateStudyStreaks(dailyActivity), [dailyActivity]);

  const calendarDays = useMemo(
    () => getCalendarDays(currentMonth.getFullYear(), currentMonth.getMonth()),
    [currentMonth],
  );

  const monthLabel = currentMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const todayKey = formatDateKey(today);

  const totalStudyDays = Object.keys(dailyActivity).length;

  const totalHours = Object.values(dailyActivity).reduce((total, hours) => total + hours, 0);

  const previousMonth = () => {
    setCurrentMonth((previous) => new Date(previous.getFullYear(), previous.getMonth() - 1, 1));
  };

  const nextMonth = () => {
    setCurrentMonth((previous) => new Date(previous.getFullYear(), previous.getMonth() + 1, 1));
  };

  const getActivityLevel = (hours) => {
    if (!hours) return 0;
    if (hours < 1) return 1;
    if (hours < 2) return 2;
    if (hours < 4) return 3;

    return 4;
  };

  const getActivityClass = (level) => {
    const classes = {
      0: "bg-gray-100 dark:bg-gray-700",
      1: "bg-emerald-200 dark:bg-emerald-900",
      2: "bg-emerald-300 dark:bg-emerald-700",
      3: "bg-emerald-500 dark:bg-emerald-500",
      4: "bg-emerald-700 dark:bg-emerald-300",
    };

    return classes[level];
  };

  const getAccessibleDescription = (dateKey, hours) => {
    const date = new Date(`${dateKey}T00:00:00`);

    const label = date.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    if (!hours) {
      return `${label}: No recorded study activity.`;
    }

    return `${label}: ${hours.toFixed(1)} hours of recorded study activity.`;
  };

  return (
    <section
      className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800"
      aria-labelledby="learning-activity-title"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-emerald-500" />

          <h2
            id="learning-activity-title"
            className="text-lg font-semibold text-gray-900 dark:text-white"
          >
            Learning Activity
          </h2>
        </div>
      </div>

      {/* Streak information */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-orange-50 p-4 dark:bg-orange-950/30">
          <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400">
            <Flame className="h-5 w-5" />

            <span className="text-sm font-medium">Current streak</span>
          </div>

          <p
            className="mt-2 text-2xl font-bold text-gray-900 dark:text-white"
            data-testid="current-streak"
          >
            {streaks.currentStreak} days
          </p>
        </div>

        <div className="rounded-xl bg-blue-50 p-4 dark:bg-blue-950/30">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
            <Flame className="h-5 w-5" />

            <span className="text-sm font-medium">Best streak</span>
          </div>

          <p
            className="mt-2 text-2xl font-bold text-gray-900 dark:text-white"
            data-testid="best-streak"
          >
            {streaks.bestStreak} days
          </p>
        </div>
      </div>

      {/* Activity summary */}
      <div
        className="mb-5 text-sm text-gray-600 dark:text-gray-300"
        aria-live="polite"
        data-testid="activity-summary"
      >
        You studied on {totalStudyDays} recorded {totalStudyDays === 1 ? "day" : "days"}, with{" "}
        {totalHours.toFixed(1)} total study hours.
      </div>

      {/* Month navigation */}
      <div className="mb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={previousMonth}
          aria-label="Previous month"
          className="rounded-lg p-2 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 dark:hover:bg-gray-700"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <h3
          className="font-semibold text-gray-900 dark:text-white"
          aria-live="polite"
          data-testid="calendar-month"
        >
          {monthLabel}
        </h3>

        <button
          type="button"
          onClick={nextMonth}
          aria-label="Next month"
          className="rounded-lg p-2 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 dark:hover:bg-gray-700"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {totalStudyDays === 0 && (
        <div
          className="mb-4 rounded-lg bg-gray-50 p-4 text-center text-sm text-gray-600 dark:bg-gray-700 dark:text-gray-300"
          data-testid="learning-activity-empty"
        >
          No study activity has been recorded yet. Start learning to build your activity history.
        </div>
      )}

      {/* Weekday labels */}
      <div className="mb-2 grid grid-cols-7 gap-2">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="text-center text-xs font-medium text-gray-500 dark:text-gray-400"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar */}
      <div
        className="grid grid-cols-7 gap-2"
        role="group"
        aria-label={`Learning activity for ${monthLabel}`}
      >
        {calendarDays.map((day, index) => {
          if (day === null) {
            return <div key={`empty-${index}`} aria-hidden="true" className="aspect-square" />;
          }

          const dateKey = formatDateKey(
            new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day),
          );

          const hours = dailyActivity[dateKey] || 0;
          const level = getActivityLevel(hours);
          const isToday = dateKey === todayKey;

          return (
            <div
              key={dateKey}
              className={`flex aspect-square flex-col items-center justify-center rounded-lg border text-xs ${getActivityClass(
                level,
              )} ${isToday ? "border-orange-500 ring-2 ring-orange-300" : "border-transparent"}`}
              role="img"
              aria-label={getAccessibleDescription(dateKey, hours)}
              title={getAccessibleDescription(dateKey, hours)}
            >
              <span
                className={
                  level >= 3
                    ? "font-semibold text-white dark:text-gray-900"
                    : "font-medium text-gray-800 dark:text-white"
                }
              >
                {day}
              </span>

              {hours > 0 && (
                <span
                  className={
                    level >= 3
                      ? "text-[9px] text-white dark:text-gray-900"
                      : "text-[9px] text-gray-700 dark:text-gray-200"
                  }
                >
                  {hours.toFixed(1)}h
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-700">
        <p className="mb-2 text-xs font-medium text-gray-600 dark:text-gray-300">
          Study hours per day
        </p>

        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 dark:text-gray-300">
          {[
            { level: 0, label: "No activity" },
            { level: 1, label: "Under 1h" },
            { level: 2, label: "1–2h" },
            { level: 3, label: "2–4h" },
            { level: 4, label: "4h or more" },
          ].map(({ level, label }) => (
            <div key={level} className="flex items-center gap-1.5">
              <span
                className={`h-3 w-3 rounded-sm ${getActivityClass(level)}`}
                aria-hidden="true"
              />

              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default LearningActivityCard;
