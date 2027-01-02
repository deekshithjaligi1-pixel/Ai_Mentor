import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CoursesPage from "../pages/CoursesPage.jsx";
import CoursePreview from "../pages/CoursePreview.jsx";
import SavedCourses from "../pages/SavedCourses.jsx";

vi.mock("react-helmet-async", () => ({
  Helmet: ({ children }) => <>{children}</>,
}));

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: "user-1",
      firstName: "Ava",
      name: "Ava Learner",
      purchasedCourses: [],
    },
    fetchUserProfile: vi.fn(),
  }),
}));

vi.mock("../components/Header", () => ({
  default: () => <header>Mock Header</header>,
}));

vi.mock("../components/common/FloatingAssistant", () => ({
  default: () => null,
}));

vi.mock("../components/common/ReportModal", () => ({
  default: () => null,
}));

vi.mock("../components/common/LoadingSpinner", () => ({
  default: ({ label }) => <div role="status">{label || "Loading..."}</div>,
}));

vi.mock("../components/common/CourseFeedback", () => ({
  default: () => null,
}));

vi.mock("../components/CourseLearningOutcomes", () => ({
  default: () => null,
}));

vi.mock("../lib/courseFeedback", () => ({
  getCourseFeedback: vi.fn().mockResolvedValue(null),
}));

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const jsonResponse = (ok, body, status = ok ? 200 : 500) =>
  Promise.resolve({
    ok,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
    json: () => Promise.resolve(body),
  });

beforeEach(() => {
  localStorage.setItem("token", "learner-token");
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Course wishlist & Saved Courses UI (#714)", () => {
  it("saves and unsaves a course on CoursesPage and persists saved state across reload", async () => {
    const serverWishlist = new Set();
    const course = {
      id: 42,
      title: "React Architecture",
      category: "Frontend",
      level: "Intermediate",
      lessons: "6 lessons",
      priceValue: 499,
      rating: 4.8,
    };

    const fetchMock = vi.fn((url, options = {}) => {
      const target = String(url);
      const method = (options.method || "GET").toUpperCase();

      if (target.includes("/api/courses/my-courses")) {
        return jsonResponse(true, []);
      }

      if (target.includes("/api/courses/wishlist/42") && method === "POST") {
        serverWishlist.add(42);
        return jsonResponse(true, { success: true, isSaved: true, wishlistId: 10 }, 201);
      }

      if (target.includes("/api/courses/wishlist/42") && method === "DELETE") {
        serverWishlist.delete(42);
        return jsonResponse(true, { success: true, isSaved: false, removed: true });
      }

      if (target.includes("/api/courses/wishlist")) {
        return jsonResponse(true, {
          success: true,
          courses: serverWishlist.has(42) ? [{ ...course, isAvailable: true }] : [],
          pagination: {
            page: 1,
            limit: 50,
            total: serverWishlist.size,
            totalPages: serverWishlist.size > 0 ? 1 : 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        });
      }

      if (target.includes("/api/courses?")) {
        return jsonResponse(true, {
          courses: [course],
          pagination: {
            page: 1,
            limit: 12,
            total: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
          facets: { categories: ["Frontend"], levels: ["Intermediate"] },
        });
      }

      return jsonResponse(true, {});
    });

    vi.stubGlobal("fetch", fetchMock);

    const view = render(
      <MemoryRouter initialEntries={["/courses?tab=explore"]}>
        <Routes>
          <Route path="/courses" element={<CoursesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const saveBtn = await screen.findByRole("button", { name: "Save course" });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Remove from saved courses" })).toBeTruthy();
    });

    // Simulate reload/remount: saved state comes back from persisted backend wishlist
    view.unmount();

    render(
      <MemoryRouter initialEntries={["/courses?tab=explore"]}>
        <Routes>
          <Route path="/courses" element={<CoursesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("button", { name: "Remove from saved courses" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Remove from saved courses" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Save course" })).toBeTruthy();
    });
  });

  it("toggles save state on CoursePreview and displays unavailable state when course is blocked", async () => {
    let saved = false;
    const fetchMock = vi.fn((url, options = {}) => {
      const target = String(url);
      const method = (options.method || "GET").toUpperCase();

      if (target.endsWith("/api/courses/7")) {
        return jsonResponse(true, {
          id: 7,
          title: "System Design",
          category: "Architecture",
          level: "Advanced",
          priceValue: 999,
        });
      }
      if (target.endsWith("/api/courses/7/learning")) {
        return jsonResponse(true, {
          course: { id: 7, title: "System Design", subtitle: "Distributed systems" },
          modules: [],
        });
      }
      if (target.endsWith("/api/courses/99")) {
        return jsonResponse(false, { message: "This course is not currently available." }, 403);
      }
      if (target.endsWith("/api/courses/99/learning")) {
        return jsonResponse(false, { message: "This course is currently disabled." }, 403);
      }
      if (target.includes("/api/courses/wishlist/7") && method === "POST") {
        saved = true;
        return jsonResponse(true, { success: true, isSaved: true }, 201);
      }
      if (target.includes("/api/courses/wishlist/7") && method === "DELETE") {
        saved = false;
        return jsonResponse(true, { success: true, isSaved: false }, 200);
      }
      if (target.includes("/api/courses/wishlist/99") && method === "DELETE") {
        return jsonResponse(true, { success: true, isSaved: false, removed: true }, 200);
      }
      if (target.includes("/api/courses/wishlist")) {
        const list = [{ id: 99, isAvailable: false }];
        if (saved) list.unshift({ id: 7, isAvailable: true });
        return jsonResponse(true, {
          success: true,
          courses: list,
          pagination: { page: 1, limit: 50, total: list.length, totalPages: 1 },
        });
      }
      return jsonResponse(true, {});
    });

    vi.stubGlobal("fetch", fetchMock);

    const preview = render(
      <MemoryRouter initialEntries={["/course-preview/7"]}>
        <Routes>
          <Route path="/course-preview/:courseId" element={<CoursePreview />} />
        </Routes>
      </MemoryRouter>,
    );

    const saveCourseBtn = await screen.findByRole("button", { name: "Save Course" });
    fireEvent.click(saveCourseBtn);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Remove from Saved" })).toBeTruthy();
    });

    preview.unmount();

    // Unavailable saved course (403) renders clear unavailable state + remove option
    render(
      <MemoryRouter initialEntries={["/course-preview/99"]}>
        <Routes>
          <Route path="/course-preview/:courseId" element={<CoursePreview />} />
          <Route path="/saved-courses" element={<div>Saved Page</div>} />
          <Route path="/courses" element={<div>Courses Page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Course Unavailable")).toBeTruthy();
    const removeUnavailableBtn = screen.getByRole("button", { name: "Remove from Saved" });
    expect(removeUnavailableBtn).toBeTruthy();
    expect(screen.getByRole("link", { name: "Saved Courses" }).getAttribute("href")).toBe(
      "/saved-courses",
    );

    fireEvent.click(removeUnavailableBtn);
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Remove from Saved" })).toBeNull();
    });
  });

  it("renders pagination and unavailable course handling on SavedCourses", async () => {
    let page1Courses = [
      {
        id: 1,
        wishlistId: 101,
        title: "Available Course",
        category: "Backend",
        level: "Beginner",
        isAvailable: true,
      },
      {
        id: 2,
        wishlistId: 102,
        isAvailable: false,
        unavailable: true,
        status: "unavailable",
      },
    ];
    const page2Courses = [
      {
        id: 3,
        wishlistId: 103,
        title: "Second Page Course",
        category: "AI",
        level: "Intermediate",
        isAvailable: true,
      },
    ];

    const fetchMock = vi.fn((url, options = {}) => {
      const target = String(url);
      const method = (options.method || "GET").toUpperCase();

      if (target.includes("/api/courses/wishlist/2") && method === "DELETE") {
        page1Courses = page1Courses.filter((c) => c.id !== 2);
        return jsonResponse(true, { success: true, isSaved: false, removed: true });
      }

      if (target.includes("page=2")) {
        return jsonResponse(true, {
          success: true,
          courses: page2Courses,
          pagination: {
            page: 2,
            limit: 9,
            total: 3,
            totalPages: 2,
            hasNextPage: false,
            hasPrevPage: true,
          },
        });
      }

      return jsonResponse(true, {
        success: true,
        courses: page1Courses,
        pagination: {
          page: 1,
          limit: 9,
          total: page1Courses.length + page2Courses.length,
          totalPages: 2,
          hasNextPage: true,
          hasPrevPage: false,
        },
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/saved-courses"]}>
        <Routes>
          <Route path="/saved-courses" element={<SavedCourses />} />
          <Route path="/course-preview/:courseId" element={<div>Preview</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Available Course")).toBeTruthy();
    expect(screen.getByText("Course Unavailable")).toBeTruthy();
    expect(screen.getByText("No longer accessible")).toBeTruthy();
    expect(screen.getByRole("link", { name: /View Course/i }).getAttribute("href")).toBe(
      "/course-preview/1",
    );

    // Navigate to page 2
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    expect(await screen.findByText("Second Page Course")).toBeTruthy();

    // Navigate back to page 1 and remove the unavailable course
    fireEvent.click(screen.getByRole("button", { name: /Previous/i }));
    const removeUnavailableBtn = await screen.findByRole("button", {
      name: "Remove unavailable saved course",
    });
    fireEvent.click(removeUnavailableBtn);

    await waitFor(() => {
      expect(screen.queryByText("No longer accessible")).toBeNull();
    });
    expect(screen.getByText("Available Course")).toBeTruthy();
  });
});
