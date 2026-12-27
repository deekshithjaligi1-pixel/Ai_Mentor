import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CourseProgressCard from "../components/CourseProgressCard";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key, options = {}) => {
      let text = options.defaultValue || _key;
      Object.entries(options).forEach(([k, v]) => {
        if (k !== "defaultValue") {
          text = text.replace(`{{${k}}}`, String(v));
        }
      });
      return text;
    },
  }),
}));

afterEach(() => {
  cleanup();
});

describe("CourseProgressCard", () => {
  it("renders empty state with link to /courses when no courses exist", () => {
    render(
      <MemoryRouter>
        <CourseProgressCard courses={[]} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Course Progress")).toBeDefined();
    expect(screen.getByText("Enrol in a course to see your progress")).toBeDefined();
    expect(screen.getByRole("link", { name: "Browse Courses" })).toHaveAttribute(
      "href",
      "/courses",
    );
  });

  it("renders top 4 courses sorted by highest progress with progress bars", () => {
    const courses = [
      { id: 1, title: "Course A", progress: 20, completedLessons: 2, totalLessons: 10 },
      { id: 2, title: "Course B", progress: 90, completedLessons: 9, totalLessons: 10 },
      { id: 3, title: "Course C", progress: 50, completedLessons: 5, totalLessons: 10 },
      { id: 4, title: "Course D", progress: 100, completedLessons: 8, totalLessons: 8 },
      { id: 5, title: "Course E", progress: 10, completedLessons: 1, totalLessons: 10 },
    ];

    render(
      <MemoryRouter>
        <CourseProgressCard courses={courses} />
      </MemoryRouter>,
    );

    const bars = screen.getAllByRole("progressbar");
    expect(bars).toHaveLength(4);
    expect(bars[0]).toHaveAttribute("aria-valuenow", "100");
    expect(bars[1]).toHaveAttribute("aria-valuenow", "90");
    expect(bars[2]).toHaveAttribute("aria-valuenow", "50");
    expect(bars[3]).toHaveAttribute("aria-valuenow", "20");

    expect(screen.queryByText("Course E")).toBeNull();
    expect(screen.getByRole("link", { name: /Course D/i })).toHaveAttribute("href", "/learning/4");

    const fillClasses = bars.map((bar) => bar.firstElementChild?.className);
    expect(new Set(fillClasses).size).toBe(4);
  });
});
