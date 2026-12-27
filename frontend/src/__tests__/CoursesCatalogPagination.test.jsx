import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import CoursesPage from "../pages/CoursesPage.jsx";

vi.mock("react-helmet-async", () => ({
  Helmet: ({ children }) => <>{children}</>,
}));

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: "user-1",
      firstName: "QA",
      purchasedCourses: [{ courseId: 1, progress: { completedLessons: [] } }],
    },
  }),
}));

vi.mock("../components/common/FloatingAssistant", () => ({
  default: () => null,
}));

vi.mock("../components/common/ReportModal", () => ({
  default: () => null,
}));

vi.mock("../components/common/LoadingSpinner", () => ({
  default: ({ label }) => <div role="status">{label}</div>,
}));

function LocationEcho() {
  const location = useLocation();
  return <div data-testid="location-search">{location.search}</div>;
}

const jsonResponse = (ok, body, status = ok ? 200 : 500) =>
  Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(body),
  });

const renderCourses = (initialEntry = "/courses") =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/courses"
          element={
            <>
              <CoursesPage />
              <LocationEcho />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.setItem("token", "learner-token");
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("CoursesPage server-paginated catalog filters (#724)", () => {
  it("restores filters, sort, and page from URL on initial mount and queries the server", async () => {
    const fetchMock = vi.fn((url) => {
      const target = String(url);
      if (target.includes("/api/courses/my-courses")) {
        return jsonResponse(true, []);
      }
      if (target.includes("/api/courses?")) {
        return jsonResponse(true, {
          courses: [
            {
              id: 21,
              title: "PostgreSQL Mastery",
              category: "Database",
              level: "Beginner",
              lessons: "8 lessons",
              priceValue: 0,
              rating: 4.9,
            },
          ],
          pagination: {
            page: 2,
            limit: 12,
            total: 15,
            totalPages: 2,
            hasNextPage: false,
            hasPrevPage: true,
          },
          facets: {
            categories: ["AI", "Database", "Web"],
            levels: ["Beginner", "Intermediate"],
          },
        });
      }
      return jsonResponse(true, []);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderCourses("/courses?q=postgres&category=Database&price=free&sort=price_asc&page=2");

    await waitFor(() => {
      expect(screen.getByText("PostgreSQL Mastery")).toBeTruthy();
    });

    const catalogCalls = fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes("/api/courses?"));
    expect(catalogCalls.length).toBeGreaterThan(0);
    expect(catalogCalls[0]).toContain("paginated=true");
    expect(catalogCalls[0]).toContain("q=postgres");
    expect(catalogCalls[0]).toContain("category=Database");
    expect(catalogCalls[0]).toContain("price=free");
    expect(catalogCalls[0]).toContain("sort=price_asc");
    expect(catalogCalls[0]).toContain("page=2");

    expect(screen.getByRole("button", { name: "Remove category Database" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove price free" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reset sort Price: Low to High" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Course catalog pagination" })).toBeTruthy();
  });

  it("requests next page, changes sort, and resets page to 1 when removing active filter chips", async () => {
    const requestedUrls = [];
    const fetchMock = vi.fn((url) => {
      const target = String(url);
      requestedUrls.push(target);
      if (target.includes("/api/courses/my-courses")) {
        return jsonResponse(true, []);
      }
      const parsed = new URL(target, "http://localhost:5000");
      const reqPage = Number(parsed.searchParams.get("page") || "1");
      return jsonResponse(true, {
        courses: [
          {
            id: reqPage === 2 ? 102 : 101,
            title: reqPage === 2 ? "Page Two Course" : "Page One Course",
            category: "Web",
            level: "Beginner",
            lessons: "4 lessons",
            priceValue: 499,
          },
        ],
        pagination: {
          page: reqPage,
          limit: 12,
          total: 24,
          totalPages: 2,
          hasNextPage: reqPage < 2,
          hasPrevPage: reqPage > 1,
        },
        facets: { categories: ["Web"], levels: ["Beginner"] },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderCourses("/courses?category=Web&page=1");

    await waitFor(() => {
      expect(screen.getByText("Page One Course")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Next/i }));

    await waitFor(() => {
      expect(screen.getByText("Page Two Course")).toBeTruthy();
    });
    expect(screen.getByTestId("location-search").textContent).toContain("page=2");

    fireEvent.click(screen.getByRole("button", { name: "Remove category Web" }));

    await waitFor(() => {
      expect(screen.getByText("Page One Course")).toBeTruthy();
    });
    expect(screen.getByTestId("location-search").textContent).not.toContain("category=");
    expect(screen.getByTestId("location-search").textContent).not.toContain("page=2");

    fireEvent.change(screen.getByLabelText("Sort courses"), { target: { value: "newest" } });

    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes("sort=newest"))).toBe(true);
    });
  });

  it("renders accessible empty and retryable API error states", async () => {
    let failCatalog = true;
    const fetchMock = vi.fn((url) => {
      const target = String(url);
      if (target.includes("/api/courses/my-courses")) {
        return jsonResponse(true, []);
      }
      if (failCatalog) {
        return jsonResponse(false, { error: { message: "Catalog service unavailable" } }, 503);
      }
      return jsonResponse(true, {
        courses: [],
        pagination: {
          page: 1,
          limit: 12,
          total: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPrevPage: false,
        },
        facets: { categories: ["Web"], levels: ["Beginner"] },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderCourses("/courses?q=unknown");

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/Catalog service unavailable/i);
    });

    failCatalog = false;
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("No courses match these controls")).toBeTruthy();
    });
  });
});
