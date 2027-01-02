import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, ChevronLeft, ChevronRight, Clock3, Flame, Trophy } from "lucide-react";

import {
  formatMonthLabel,
  getActivityLevel,
  getCalendarDays,
  getMonthDate,
  getTodayDateKey,
  shiftDateKey,
} from "./learningActivityData";

const formatHours = (value) => {
  const hours = Number(value);

  if (!Number.isFinite(hours)) return "0";

  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
};

const getValidHours = (value) => {
  const hours = Number(value);
  return Number.isFinite(hours) && hours > 0 ? hours : 0;
};

const ActivityTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;

  return (
    <div
      role="tooltip"
      className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md"
    >
      <div className="font-semibold text-main">{label}</div>
      <div className="text-muted">{formatHours(payload[0].value)} hours</div>
    </div>
  );

const LearningActivityCard = ({
  data = [],
  summary = null,
  dailyActivity = [],
  streaks = { currentStreak: 0, bestStreak: 0 },
  timeZone = "Asia/Kolkata",
}) => {
  const today = getTodayDateKey(new Date(), timeZone);

  const [visibleMonth, setVisibleMonth] = useState(() => getMonthDate(today));
  const [focusedDate, setFocusedDate] = useState(today);

  const dayRefs = useRef({});

  const activityEntries = useMemo(
    () => (Array.isArray(dailyActivity) ? dailyActivity : []),
    [dailyActivity],
  );

  const weeklyEntries = useMemo(() => (Array.isArray(data) ? data : []), [data]);
  const calendarDays = useMemo(
    () => getCalendarDays(visibleMonth, activityEntries, today),
    [visibleMonth, activityEntries, today],
  );

  const calendarWeeks = useMemo(() => {
    const weeks = [];

    for (let index = 0; index < calendarDays.length; index += 7) {
      weeks.push(calendarDays.slice(index, index + 7));
    }

    return weeks;
  }, [calendarDays]);

  const monthLabel = formatMonthLabel(visibleMonth);

  const hasActivity = activityEntries.some((entry) => getValidHours(entry?.hours) > 0);

  const calculatedWeeklyTotal = weeklyEntries.reduce(
    (total, entry) => total + getValidHours(entry?.hours),
    0,
  );

  const summaryHours = Number(summary?.hours);

  const weeklyTotal =
    summary?.hours !== null && summary?.hours !== undefined && Number.isFinite(summaryHours)
      ? summaryHours
      : calculatedWeeklyTotal;

  const currentStreak = Math.max(0, Number(streaks?.currentStreak) || 0);

  const bestStreak = Math.max(0, Number(streaks?.bestStreak) || 0);

  useEffect(() => {
    dayRefs.current[focusedDate]?.focus();
  }, [focusedDate, visibleMonth]);

  const handleDayKeyDown = (event, dateKey) => {
    const movements = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };

    let nextDate = null;

    if (event.key in movements) {
      nextDate = shiftDateKey(dateKey, movements[event.key]);
    } else if (event.key === "Home" || event.key === "End") {
      const date = new Date(`${dateKey}T12:00:00Z`);
      const mondayOffset = (date.getUTCDay() + 6) % 7;

      nextDate = shiftDateKey(dateKey, event.key === "Home" ? -mondayOffset : 6 - mondayOffset);
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      const amount = event.key === "PageUp" ? -1 : 1;
      const [year, month, day] = dateKey.split("-").map(Number);

      const target = new Date(Date.UTC(year, month - 1 + amount, 1, 12));

      const lastDay = new Date(
        Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
      ).getUTCDate();

      nextDate = shiftDateKey(
        `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(
          Math.min(day, lastDay),
        ).padStart(2, "0")}`,
        0,
      );
    }

    if (!nextDate) return;

    event.preventDefault();

    const [year, month] = nextDate.split("-").map(Number);

    setVisibleMonth((current) =>
      current.getUTCFullYear() === year && current.getUTCMonth() === month - 1
        ? current
        : getMonthDate(nextDate),
    );

    setFocusedDate(nextDate);
  };

  const changeMonth = (amount) => {
    const nextMonth = new Date(
      Date.UTC(visibleMonth.getUTCFullYear(), visibleMonth.getUTCMonth() + amount, 1, 12),
    );

    const nextDate = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(
      2,
      "0",
    )}-01`;

    setVisibleMonth(nextMonth);
    setFocusedDate(nextDate);
  };

  return (
    <section
      className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800"
      aria-labelledby="learning-activity-title"
    >
      <header className="mb-5 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/10 text-[#3867D6]">
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
        </div>

        <div>
          <h2 id="learning-activity-title" className="text-lg font-extrabold text-main">
            Learning activity
          </h2>
          <p className="text-xs text-muted">Your recorded study activity and streaks</p>
        </div>
      </header>

      <div className="mb-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-canvas-alt p-4">
          <div className="flex items-center gap-2 text-muted">
            <Flame className="h-4 w-4 text-orange-500" aria-hidden="true" />
            <span className="text-xs font-bold">Current streak</span>
          </div>

          <p className="mt-2 text-2xl font-extrabold text-main" data-testid="current-streak">
            {currentStreak} <span className="text-sm font-semibold">days</span>
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-canvas-alt p-4">
          <div className="flex items-center gap-2 text-muted">
            <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <span className="text-xs font-bold">Best streak</span>
          </div>

          <p className="mt-2 text-2xl font-extrabold text-main" data-testid="best-streak">
            {bestStreak} <span className="text-sm font-semibold">days</span>
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-border p-3 sm:p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="font-extrabold text-main" aria-live="polite" aria-atomic="true">
            {monthLabel}
          </h3>

          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => changeMonth(-1)}
              className="dashboard-icon-button"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="Next month"
              onClick={() => changeMonth(1)}
              className="dashboard-icon-button"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div role="grid" aria-label={`Study activity calendar for ${monthLabel}`}>
          <div role="rowgroup">
            <div role="row" className="mb-2 grid grid-cols-7 gap-1">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                <div
                  role="columnheader"
                  key={day}
                  className="py-1 text-center text-[11px] font-bold text-muted"
                >
                  {day}
                </div>
              ))}
            </div>
          </div>

          <div role="rowgroup">
            {calendarWeeks.map((week, weekIndex) => (
              <div
                role="row"
                key={week[0]?.dateKey ?? weekIndex}
                className="mb-1 grid grid-cols-7 gap-1"
              >
                {week.map((day) => {
                  const level = getActivityLevel(day.hours);
                  const focused = focusedDate === day.dateKey;

                  return (
                    <div key={day.dateKey} role="gridcell" className="min-w-0">
                      <button
                        ref={(node) => {
                          if (node) {
                            dayRefs.current[day.dateKey] = node;
                          } else {
                            delete dayRefs.current[day.dateKey];
                          }
                        }}
                        type="button"
                        aria-label={day.label}
                        aria-current={day.dateKey === today ? "date" : undefined}
                        tabIndex={focused ? 0 : -1}
                        onFocus={() => setFocusedDate(day.dateKey)}
                        onKeyDown={(event) => handleDayKeyDown(event, day.dateKey)}
                        title={day.label}
                        className={`flex aspect-square w-full min-w-0 items-center justify-center rounded-lg border text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3867D6] ${
                          day.inCurrentMonth ? "text-main" : "text-muted opacity-40"
                        } ${
                          level === 0
                            ? "border-border bg-canvas-alt"
                            : level === 1
                              ? "border-emerald-200 bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950"
                              : level === 2
                                ? "border-emerald-300 bg-emerald-300 dark:border-emerald-800 dark:bg-emerald-800"
                                : level === 3
                                  ? "border-emerald-500 bg-emerald-500 text-white"
                                  : "border-emerald-700 bg-emerald-700 text-white"
                        }`}
                      >
                        {day.day}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">Less activity</p>

          <div className="flex items-center gap-1" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((level) => (
              <span
                key={level}
                className={`h-3 w-3 rounded-sm ${
                  [
                    "border border-border bg-canvas-alt",
                    "bg-emerald-100 dark:bg-emerald-950",
                    "bg-emerald-300 dark:bg-emerald-800",
                    "bg-emerald-500",
                    "bg-emerald-700",
                  ][level]
                }`}
              />
            ))}
          </div>

          <p className="text-xs text-muted">More activity</p>
        </div>

        <p className="mt-2 text-xs text-muted">
          Each day is labeled with its date and recorded study hours for screen readers.
        </p>
      </div>

      {!hasActivity && (
        <div
          className="mt-4 rounded-2xl border border-dashed border-border bg-canvas-alt p-4"
          data-testid="learning-activity-empty"
        >
          <div className="flex items-center gap-3">
            <Clock3 className="h-5 w-5 shrink-0 text-[#3867D6]" aria-hidden="true" />

            <div>
              <h3 className="font-extrabold text-main">No study activity recorded yet</h3>

              <p className="mt-1 text-sm text-muted">
                Complete a lesson with study-time tracking enabled. Your activity will appear here.
              </p>
            </div>
          </div>
        </div>
      )}

      {weeklyEntries.length > 0 && (
        <div className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_170px]">
          <div className="h-48 min-w-0" data-testid="learning-activity-chart">
            <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
              <BarChart data={weeklyEntries} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <XAxis dataKey="day" axisLine={false} tickLine={false} />
                <YAxis axisLine={false} tickLine={false} />
                <Tooltip content={<ActivityTooltip />} />
                <Bar dataKey="hours" fill="#3867D6" radius={[7, 7, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="rounded-2xl border border-border bg-canvas-alt p-4">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted">This week</p>

            <p className="mt-2 text-2xl font-extrabold text-main" data-testid="weekly-total">
              {formatHours(weeklyTotal)} <span className="text-sm">hours</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

export default LearningActivityCard;
