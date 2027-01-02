import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CertificatesPage from "../pages/CertificatesPage";

vi.mock("../lib/api", () => ({
  apiFetch: (...args) => globalThis.fetch(...args),
  default: "http://localhost:5000",
}));

vi.mock("../components/common/FloatingAssistant", () => ({
  default: () => <div data-testid="floating-assistant" />,
}));

vi.mock("../components/common/LoadingSpinner", () => ({
  default: () => <div>Loading...</div>,
}));

const { mockAuthState } = vi.hoisted(() => ({
  mockAuthState: { user: { id: 1, name: "Alex" } },
}));

vi.mock("../context/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key) => (key === "common.retry" ? "Try again" : key),
    i18n: { language: "en" },
  }),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <CertificatesPage />
    </MemoryRouter>,
  );

const renderVerifyPage = (initialEntry = "/verify-certificate") =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/verify-certificate" element={<CertificatesPage verifyMode />} />
        <Route
          path="/verify-certificate/:certificateId"
          element={<CertificatesPage verifyMode />}
        />
      </Routes>
    </MemoryRouter>,
  );

describe("Certificates API error handling (Issue #629)", () => {
  beforeEach(() => {
    mockAuthState.user = { id: 1, name: "Alex" };
    localStorage.clear();
    localStorage.setItem("token", "test-token");
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("shows an error state when the API request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));

    renderPage();

    expect(await screen.findByRole("alert")).toBeDefined();
  });

  it("retries the request when Try again is clicked", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    });

    vi.stubGlobal("fetch", fetchMock);

    renderPage();

    const retryButton = await screen.findByRole("button", {
      name: "Try again",
    });

    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ courses: [] }),
    });

    fireEvent.click(retryButton);
    expect(fetchMock).toHaveBeenCalled();

    expect(await screen.findByText("certificates.no_courses_title")).toBeDefined();
  });
  it("shows the existing empty state when the API succeeds with no courses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ courses: [] }),
      }),
    );

    renderPage();

    expect(await screen.findByText("certificates.no_courses_title")).toBeDefined();

    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Certificate Verification Page (verifyMode - Issue #719)", () => {
  beforeEach(() => {
    mockAuthState.user = null;
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("renders valid certificate details publicly and supports copy and share actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const shareMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", {
      clipboard: { writeText },
      share: shareMock,
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          status: "valid",
          valid: true,
          certificateId: "CERT-A1B2C3D4E5F67890",
          recipientName: "Alex Rivera",
          courseTitle: "Full-Stack React & Node",
          issuedAt: "2026-05-01T10:00:00.000Z",
          issuer: "UptoSkills",
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    renderVerifyPage("/verify-certificate/CERT-A1B2C3D4E5F67890");

    expect(await screen.findByText("Valid Certificate")).toBeDefined();
    expect(screen.getByText("VERIFIED")).toBeDefined();
    expect(screen.getByText("Alex Rivera")).toBeDefined();
    expect(screen.getByText("Full-Stack React & Node")).toBeDefined();
    expect(screen.getByText("CERT-A1B2C3D4E5F67890")).toBeDefined();
    expect(screen.getByText("Go to Login")).toBeDefined();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:5000/api/certificate/verify/CERT-A1B2C3D4E5F67890",
    );

    fireEvent.click(screen.getByRole("button", { name: /Copy Verification URL/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/verify-certificate/CERT-A1B2C3D4E5F67890`,
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Share/i }));
    await waitFor(() => {
      expect(shareMock).toHaveBeenCalledWith({
        title: "Certificate Verification - Full-Stack React & Node",
        text: "Verify this UptoSkills course completion certificate (CERT-A1B2C3D4E5F67890)",
        url: `${window.location.origin}/verify-certificate/CERT-A1B2C3D4E5F67890`,
      });
    });
  });

  it("renders revoked certificate state without exposing private learner details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            status: "revoked",
            valid: false,
            certificateId: "CERT-REVOKED12345678",
            courseTitle: "System Design",
            issuedAt: "2026-04-01T10:00:00.000Z",
            revokedAt: "2026-04-15T12:00:00.000Z",
          }),
      }),
    );

    renderVerifyPage("/verify-certificate/CERT-REVOKED12345678");

    expect(await screen.findByText("Certificate Revoked")).toBeDefined();
    expect(screen.getByText("REVOKED")).toBeDefined();
    expect(screen.getByText("System Design")).toBeDefined();
    expect(screen.getByText("CERT-REVOKED12345678")).toBeDefined();
    expect(screen.queryByText("Recipient")).toBeNull();
  });

  it("renders invalid certificate state for 404 responses and supports searching", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: () =>
        Promise.resolve({
          status: "invalid",
          valid: false,
          message: "Certificate not found or invalid.",
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    renderVerifyPage("/verify-certificate");

    const input = screen.getByLabelText("Certificate ID");
    fireEvent.change(input, { target: { value: "CERT-UNKNOWN123456" } });
    fireEvent.submit(input.closest("form"));

    expect(await screen.findByText("Invalid Certificate")).toBeDefined();
    expect(screen.getByText("INVALID")).toBeDefined();
    expect(screen.getByText("Certificate not found or invalid.")).toBeDefined();
  });
});
