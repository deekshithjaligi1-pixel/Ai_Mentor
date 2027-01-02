import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, it, expect } from "vitest";
import {
  CoursesPageSkeleton,
  LearningWorkspaceSkeleton,
  DashboardSkeleton,
} from "../components/common/CourseContentSkeletons";

afterEach(cleanup);

it.each([
  [<CoursesPageSkeleton />, "Loading courses"],
  [<CoursesPageSkeleton explore />, "Loading courses"],
  [<LearningWorkspaceSkeleton label="Lección" />, "Lección"],
  [<DashboardSkeleton />, "Loading dashboard"],
])("announces one loading message and hides the placeholders", (view, label) => {
  render(view);
  const status = screen.getByRole("status");
  expect(status.getAttribute("aria-busy")).toBe("true");
  expect(status.querySelector(".sr-only").textContent).toBe(label);
  expect(status.querySelector('[aria-hidden="true"]')).toBeTruthy();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});
