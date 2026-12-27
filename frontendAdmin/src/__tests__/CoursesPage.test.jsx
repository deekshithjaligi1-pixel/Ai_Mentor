import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CoursesPage from "../pages/CoursesPage.jsx";

const mocks = vi.hoisted(() => ({
  callApi: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock("../utils/api", () => ({
  callApi: mocks.callApi,
}));

vi.mock("../context/ToastContext", () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));

vi.mock("../components/CourseStatusDropdown", () => ({
  default: () => null,
}));

vi.mock("../components/ConfirmDeleteModal", () => ({
  default: () => null,
}));

vi.mock("../components/CourseBuilderModal", () => ({
  default: () => null,
}));

vi.mock("../components/DetailDrawer", () => ({
  default: () => null,
}));

const courses = [
  {
    id: 1,
    title: "Free Course",
    category: "Programming",
    priceValue: 0,
    currency: "INR",
    status: "Published",
    createdAt: "2026-12-20T10:00:00.000Z",
  },
  {
    id: 2,
    title: "Paid Course",
    category: "Programming",
    priceValue: 499,
    currency: "INR",
    status: "Published",
    createdAt: "2026-12-21T10:00:00.000Z",
  },
];

beforeEach(() => {
  mocks.callApi.mockResolvedValue({ data: courses });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CoursesPage price filters", () => {
  it("shows only free courses when Free price type is selected", async () => {
    render(
      <MemoryRouter>
        <CoursesPage />
      </MemoryRouter>,
    );

    await screen.findAllByText("Free Course");
    expect(screen.getAllByText("Paid Course").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /filter/i }));
    fireEvent.click(screen.getByRole("button", { name: /price type/i }));
    fireEvent.click(screen.getByRole("button", { name: "Free" }));

    expect(screen.getAllByText("Free Course").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Paid Course")).toHaveLength(0);
  });

  it("shows only paid courses when Paid price type is selected", async () => {
    render(
      <MemoryRouter>
        <CoursesPage />
      </MemoryRouter>,
    );

    await screen.findAllByText("Free Course");

    fireEvent.click(screen.getByRole("button", { name: /filter/i }));
    fireEvent.click(screen.getByRole("button", { name: /price type/i }));
    fireEvent.click(screen.getByRole("button", { name: "Paid" }));

    expect(screen.getAllByText("Paid Course").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Free Course")).toHaveLength(0);
  });

  it("shows both free and paid courses when both price types are selected", async () => {
    render(
      <MemoryRouter>
        <CoursesPage />
      </MemoryRouter>,
    );

    await screen.findAllByText("Free Course");

    fireEvent.click(screen.getByRole("button", { name: /filter/i }));
    fireEvent.click(screen.getByRole("button", { name: /price type/i }));
    fireEvent.click(screen.getByRole("button", { name: "Free" }));
    fireEvent.click(screen.getByRole("button", { name: "Paid" }));

    expect(screen.getAllByText("Free Course").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Paid Course").length).toBeGreaterThan(0);
  });
});
