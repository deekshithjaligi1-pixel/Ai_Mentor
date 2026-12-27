import { afterEach, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute";
import CompleteProfilePage from "../pages/CompleteProfilePage";

const { learner } = vi.hoisted(() => ({ learner: { id: 42, isProfileComplete: true } }));
vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: learner, isAuthenticated: true }),
}));
vi.mock("../components/Preferences", () => ({
  default: ({ onSuccess }) => <button onClick={onSuccess}>Save preferences</button>,
}));
vi.mock("../components/auth/AuthLayout", () => ({
  default: ({ children }) => <main>{children}</main>,
}));
const renderSteps = () =>
  render(
    <MemoryRouter initialEntries={["/complete-profile"]}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/complete-profile" element={<CompleteProfilePage />} />
        </Route>
        <Route path="/dashboard" element={<div>Dashboard reached</div>} />
      </Routes>
    </MemoryRouter>,
  );
afterEach(() => {
  cleanup();
  localStorage.clear();
});
it("keeps the learner in onboarding after profile completion and resumes after a reload", async () => {
  const view = renderSteps();
  fireEvent.click(screen.getByText("Save preferences"));
  fireEvent.click(screen.getByLabelText("Python"));
  fireEvent.click(screen.getByText("Continue"));
  view.unmount();
  renderSteps();
  fireEvent.click(screen.getByLabelText("Build real-world projects"));
  fireEvent.click(screen.getByText("Continue"));
  fireEvent.click(screen.getByText("Go to Dashboard"));
  expect(await screen.findByText("Dashboard reached")).toBeTruthy();
  expect(JSON.parse(localStorage.getItem("student-onboarding:42")).complete).toBe(true);
});
it("ignores another account's completion and malformed progress", () => {
  localStorage.setItem("student-onboarding:99", JSON.stringify({ complete: true }));
  localStorage.setItem("student-onboarding:42", "{");
  renderSteps();
  expect(screen.getByText("Save preferences")).toBeTruthy();
});
