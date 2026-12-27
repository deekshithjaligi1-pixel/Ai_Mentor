import { jwtDecode } from "jwt-decode";
import { lazy, Suspense, useMemo, useState, useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";
import Header from "./components/Header";
import AdminSidebar from "./components/layout/AdminSidebar";
import Toast from "./components/Toast";
import { PAGE_TITLES } from "./constants/adminNavigation";
import { ToastProvider } from "./context/ToastContext";
const CoursesPage = lazy(() => import("./pages/CoursesPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const DiscussionsPage = lazy(() => import("./pages/DiscussionsPage"));
const EnrollmentsPage = lazy(() => import("./pages/EnrollmentsPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const PaymentsPage = lazy(() => import("./pages/PaymentsPage"));
const UsersPage = lazy(() => import("./pages/UsersPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
const CourseDetailsPage = lazy(() => import("./pages/CourseDetailsPage"));

const PAGE_COMPONENTS = {
  dashboard: DashboardPage,
  courses: CoursesPage,
  users: UsersPage,
  enrollments: EnrollmentsPage,
  payments: PaymentsPage,
  reports: ReportsPage,
  profile: ProfilePage,
  settings: SettingsPage,
  discussions: DiscussionsPage,
};

function App() {
  const location = useLocation();
  const [sessionExpired, setSessionExpired] = useState(false);
  const token = localStorage.getItem("token");
  useEffect(() => {
    const handleSessionExpired = () => {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      setSessionExpired(true);
    };

    window.addEventListener("admin-session-expired", handleSessionExpired);

    return () => {
      window.removeEventListener("admin-session-expired", handleSessionExpired);
    };
  }, []);

  let isAuthenticated = false;
  let isAccessDenied = false;

  try {
    if (token) {
      const decoded = jwtDecode(token);
      const now = Date.now() / 1000;

      const notExpired = decoded.exp && decoded.exp > now;

      isAuthenticated = Boolean(notExpired);

      // Deny access only when the token explicitly identifies
      // a role that is not allowed in the admin panel.
      if (notExpired && decoded.role && decoded.role !== "admin" && decoded.role !== "superadmin") {
        isAccessDenied = true;
      }
    }
  } catch {
    isAuthenticated = false;
  }
  const [page, setPage] = useState("courses");
  const [mobileNav, setMobileNav] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isNotFound, setIsNotFound] = useState(false);
  const courseMatch = location.pathname.match(/^\/courses\/([^/]+)$/);

  useEffect(() => {
    const pathName = location.pathname.replace("/", "");
    if (pathName === "" || pathName === "dashboard") {
      setPage("dashboard");
      setIsNotFound(false);
    } else if (PAGE_COMPONENTS[pathName]) {
      setPage(pathName);
      setIsNotFound(false);
    } else if (/^\/courses\/[^/]+$/.test(location.pathname)) {
      setPage("courses");
      setIsNotFound(false);
    } else {
      setIsNotFound(true); // ✅ 404!
    }
  }, [location.pathname]);

  const title = useMemo(() => PAGE_TITLES[page] ?? PAGE_TITLES.dashboard, [page]);
  const CurrentPage = PAGE_COMPONENTS[page];
  const isLoginRoute = location.pathname === "/login";

  if (isLoginRoute) {
    return <LoginPage />;
  }
  if (isAccessDenied) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas-alt">
        <div className="text-center p-6">
          <h1 className="text-2xl font-bold text-main">Access Denied</h1>
          <p className="mt-2 text-secondary">
            You do not have permission to access the admin panel.
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    localStorage.removeItem("token");
    localStorage.removeItem("user");

    const returnTo =
      location.pathname !== "/login"
        ? `${location.pathname}${location.search}${location.hash}`
        : "/dashboard";

    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: returnTo,
          sessionExpired: sessionExpired || Boolean(token),
        }}
      />
    );
  }

  if (isNotFound) {
    return (
      <ToastProvider>
        <NotFoundPage />
        <Toast />
      </ToastProvider>
    );
  }

  return (
    <ToastProvider>
      <div className="min-h-screen bg-canvas-alt text-main">
        <AdminSidebar
          page={page}
          onPageChange={setPage}
          mobileOpen={mobileNav}
          onMobileClose={() => setMobileNav(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((prev) => !prev)}
        />

        <main
          className={`min-h-screen transition-all duration-300 ${sidebarCollapsed ? "lg:ml-24" : "lg:ml-80"}`}
        >
          <Header
            title={title}
            onMenuClick={() => setMobileNav(true)}
            onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
            sidebarCollapsed={sidebarCollapsed}
          />

          <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            {courseMatch ? (
              <CourseDetailsPage courseId={decodeURIComponent(courseMatch[1])} />
            ) : CurrentPage ? (
              <CurrentPage />
            ) : (
              <DashboardPage />
            )}
          </section>
        </main>
      </div>
      <Toast />
    </ToastProvider>
  );
}

export default function AdminApp() {
  return (
    <Suspense fallback={<p role="status">Loading page…</p>}>
      <App />
    </Suspense>
  );
}
