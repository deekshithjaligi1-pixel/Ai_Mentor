import React from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";

import LearningActivityCard from "../components/dashboard/LearningActivityCard";

import {
  buildDailyActivity,
  calculateStreaks,
  getCalendarDays,
  getDateKey,
  shiftDateKey,
} from "../components/dashboard/learningActivityData";

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

describe("learningActivityData", () => {
  it("groups sessions by India calendar date and sums their hours", () => {
    const sessions = [
      { date: "2026-12-24T20:00:00.000Z", hours: 1 },
      { date: "2026-12-24T21:00:00.000Z", hours: 0.5 },
      { date: "2026-12-25T20:00:00.000Z", hours: 2 },
      { date: "not-a-date", hours: 10 },
      { date: "2026-12-25T10:00:00.000Z", hours: -2 },
    ];

    expect(buildDailyActivity(sessions)).toEqual([
      { date: "2026-12-25", hours: 1.5 },
      { date: "2026-12-26", hours: 2 },
    ]);
  });

  it("returns an empty activity list for missing or invalid history", () => {
    expect(buildDailyActivity()).toEqual([]);
    expect(buildDailyActivity([{ date: "bad-date", hours: 1 }])).toEqual([]);
  });

  it("calculates current and best streaks and ignores future dates", () => {
    const activity = [
      { date: "2026-12-20", hours: 1 },
      { date: "2026-12-21", hours: 1 },
      { date: "2026-12-22", hours: 1 },
      { date: "2026-12-24", hours: 1 },
      { date: "2026-12-25", hours: 1 },
      { date: "2026-12-26", hours: 1 },
      { date: "2026-12-27", hours: 1 },
    ];

    const result = calculateStreaks(activity, new Date("2026-12-26T06:30:00.000Z"));

    expect(result).toEqual({
      currentStreak: 3,
      bestStreak: 3,
    });
  });

  it("handles date shifting across month and leap-year boundaries", () => {
    expect(shiftDateKey("2024-02-28", 1)).toBe("2024-02-29");
    expect(shiftDateKey("2024-02-29", 1)).toBe("2024-03-01");
    expect(shiftDateKey("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("maps UTC timestamps into the India date correctly", () => {
    expect(getDateKey("2026-12-24T20:00:00.000Z")).toBe("2026-12-25");
  });

  it("builds complete calendar weeks for leap-year February", () => {
    const days = getCalendarDays(new Date(Date.UTC(2024, 1, 1, 12)), []);

    expect(days.length % 7).toBe(0);
    expect(days.some((day) => day.dateKey === "2024-02-29")).toBe(true);
  });
});
it("ignores future activity in the calendar", () => {
  const activity = [
    { date: "2024-02-14", hours: 2 },
    { date: "2024-02-15", hours: 1 },
    { date: "2024-02-16", hours: 3 },
  ];

  const days = getCalendarDays(new Date(Date.UTC(2024, 1, 1, 12)), activity, "2024-02-15");

  const pastDay = days.find((day) => day.dateKey === "2024-02-14");

  const today = days.find((day) => day.dateKey === "2024-02-15");

  const futureDay = days.find((day) => day.dateKey === "2024-02-16");

  expect(pastDay.hours).toBe(2);
  expect(today.hours).toBe(1);
  expect(futureDay.hours).toBe(0);
  expect(futureDay.hasActivity).toBe(false);
});

describe("LearningActivityCard", () => {
  it("shows an honest empty state and zero streaks without history", () => {
    render(<LearningActivityCard />);

    expect(screen.getByTestId("learning-activity-empty")).toBeTruthy();
    expect(screen.getByTestId("current-streak").textContent).toContain("0");
    expect(screen.getByTestId("best-streak").textContent).toContain("0");
  });

  it("renders recorded activity and weekly total", () => {
    render(
      <LearningActivityCard
        dailyActivity={[{ date: "2026-12-25", hours: 2 }]}
        data={[{ day: "Mon", hours: 2 }]}
        summary={{ hours: 2 }}
        streaks={{ currentStreak: 1, bestStreak: 1 }}
      />,
    );

    expect(screen.queryByTestId("learning-activity-empty")).toBeNull();
    expect(screen.getByTestId("weekly-total").textContent).toContain("2");
  });

  it("supports month navigation", () => {
    render(<LearningActivityCard />);

    const calendar = screen.getByRole("grid", {
      name: /study activity calendar/i,
    });

    const initialMonth = calendar.getAttribute("aria-label");

    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));

    const previousMonth = screen
      .getByRole("grid", { name: /study activity calendar/i })
      .getAttribute("aria-label");

    expect(previousMonth).not.toBe(initialMonth);

    fireEvent.click(screen.getByRole("button", { name: "Next month" }));

    const restoredMonth = screen
      .getByRole("grid", { name: /study activity calendar/i })
      .getAttribute("aria-label");

    expect(restoredMonth).toBe(initialMonth);
  });

  it("moves calendar focus to the previous day with ArrowLeft", () => {
    render(<LearningActivityCard />);

    const todayButton = document.querySelector('button[aria-current="date"]');

    expect(todayButton).toBeTruthy();

    const initialLabel = todayButton.getAttribute("aria-label");

    todayButton.focus();

    fireEvent.keyDown(todayButton, { key: "ArrowLeft" });

    expect(document.activeElement).not.toBe(todayButton);
    expect(document.activeElement?.getAttribute("aria-label")).not.toBe(initialLabel);
  });
});
