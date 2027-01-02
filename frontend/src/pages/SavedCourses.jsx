import React, { useCallback, useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { fetchWishlist, removeCourseFromWishlist } from "../lib/api";
import toast from "react-hot-toast";
import LoadingSpinner from "../components/common/LoadingSpinner";

const SAVED_COURSES_PAGE_SIZE = 9;

const EMPTY_PAGINATION = {
  page: 1,
  limit: SAVED_COURSES_PAGE_SIZE,
  total: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};

const SavedCourses = () => {
  const [courses, setCourses] = useState([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState("");
  const [removingIds, setRemovingIds] = useState([]);
  const [failedImages, setFailedImages] = useState({});

  const loadSavedCourses = useCallback(async (targetPage = 1) => {
    try {
      setFetching(true);
      setError("");
      const data = await fetchWishlist({ page: targetPage, limit: SAVED_COURSES_PAGE_SIZE });
      const nextCourses = Array.isArray(data?.courses) ? data.courses : [];
      const nextPagination = data?.pagination || {
        ...EMPTY_PAGINATION,
        page: targetPage,
        total: nextCourses.length,
        totalPages: nextCourses.length > 0 ? 1 : 0,
      };

      if (nextPagination.totalPages > 0 && targetPage > nextPagination.totalPages) {
        setPage(nextPagination.totalPages);
        return;
      }

      setCourses(nextCourses);
      setPagination(nextPagination);
    } catch (err) {
      console.error("Saved courses loading failed:", err);
      setError(err?.message || "Saved courses could not be loaded.");
      toast.error("Saved courses could not be loaded.");
    } finally {
      setLoading(false);
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    loadSavedCourses(page);
  }, [page, loadSavedCourses]);

  const handleRemove = async (courseId) => {
    const normalizedId = String(courseId);
    if (removingIds.includes(normalizedId)) return;

    try {
      setRemovingIds((previous) => [...previous, normalizedId]);
      await removeCourseFromWishlist(courseId);

      toast.success("Course removed from saved courses");

      if (courses.length === 1 && page > 1) {
        setPage((previous) => Math.max(1, previous - 1));
      } else {
        await loadSavedCourses(page);
      }
    } catch (err) {
      console.error("Removing saved course failed:", err);
      toast.error(err?.message || "Could not remove course. Please try again.");
    } finally {
      setRemovingIds((previous) => previous.filter((id) => id !== normalizedId));
    }
  };

  if (loading) {
    return <LoadingSpinner label="Loading saved courses..." />;
  }

  const pageNumbers = Array.from({ length: pagination.totalPages }, (_, index) => index + 1);

  return (
    <>
      <Helmet>
        <title>Saved Courses | UptoSkills</title>
        <meta
          name="description"
          content="Manage your bookmarked and saved courses on UptoSkills."
        />
      </Helmet>

      <div className="min-h-screen space-y-6 p-4 md:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[#3867D6]">
              <Bookmark className="h-5 w-5" />
              <span className="text-sm font-bold">YOUR COLLECTION</span>
            </div>

            <h1 className="text-2xl font-extrabold text-main md:text-3xl">Saved Courses</h1>

            <p className="mt-2 text-sm text-muted">Your bookmarked courses are collected here.</p>
          </div>

          {!error && pagination.total > 0 && (
            <span className="text-sm font-semibold text-muted tabular-nums">
              {pagination.total} saved course{pagination.total === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-2xl border border-red-500/30 bg-red-500/5 p-8 text-center"
          >
            <AlertTriangle className="mx-auto mb-3 h-9 w-9 text-red-500" aria-hidden="true" />
            <h2 className="text-lg font-bold text-main">Could not load saved courses</h2>
            <p className="mt-1 text-sm text-muted">{error}</p>
            <button
              type="button"
              onClick={() => loadSavedCourses(page)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#3867D6] px-5 py-2.5 text-sm font-bold text-white"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          </div>
        ) : courses.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center">
            <Bookmark className="mx-auto mb-4 h-10 w-10 text-muted" />
            <h2 className="text-lg font-bold text-main">No saved courses yet</h2>
            <p className="mt-2 text-sm text-muted">
              Save courses you are interested in and find them here.
            </p>
            <Link
              to="/courses"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#3867D6] px-5 py-3 text-sm font-bold text-white"
            >
              Explore Courses <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {courses.map((course) => {
                const isUnavailable = course.isAvailable === false || course.unavailable;
                const isRemoving = removingIds.includes(String(course.id));
                const showImage =
                  !isUnavailable && course.image && !failedImages[String(course.id)];

                return (
                  <article
                    key={course.wishlistId || course.id}
                    className={`overflow-hidden rounded-2xl border bg-card ${
                      isUnavailable ? "border-amber-500/40" : "border-border"
                    }`}
                  >
                    <div className="relative flex h-36 items-center justify-center bg-canvas-alt">
                      {isUnavailable ? (
                        <div className="flex flex-col items-center gap-2 text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="h-9 w-9" aria-hidden="true" />
                          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold">
                            Unavailable
                          </span>
                        </div>
                      ) : showImage ? (
                        <img
                          src={course.image}
                          alt={course.title}
                          className="h-full w-full object-cover"
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [String(course.id)]: true,
                            }))
                          }
                        />
                      ) : (
                        <BookOpen className="h-12 w-12 text-muted" />
                      )}
                    </div>

                    <div className="p-5">
                      {isUnavailable ? (
                        <>
                          <p className="mb-2 text-xs font-bold uppercase text-amber-600 dark:text-amber-400">
                            Course Unavailable
                          </p>
                          <h2 className="font-bold text-main">No longer accessible</h2>
                          <p className="mt-2 text-sm text-muted">
                            This course was unpublished, deleted, or is temporarily unavailable.
                          </p>
                          <div className="mt-5 flex items-center gap-3">
                            <span className="flex flex-1 items-center justify-center rounded-xl border border-border bg-canvas-alt px-3 py-2.5 text-sm font-semibold text-muted">
                              Unavailable
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemove(course.id)}
                              disabled={isRemoving}
                              aria-label="Remove unavailable saved course"
                              className="rounded-xl border border-border p-2.5 text-muted hover:text-red-500 disabled:opacity-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="mb-2 text-xs font-bold uppercase text-[#3867D6]">
                            {course.category || "Course"}
                          </p>

                          <h2 className="font-bold text-main">{course.title}</h2>

                          <p className="mt-2 text-sm text-muted">{course.level || "All levels"}</p>

                          <div className="mt-5 flex items-center gap-3">
                            <Link
                              to={`/course-preview/${course.id}`}
                              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#3867D6] px-3 py-2.5 text-sm font-bold text-white"
                            >
                              View Course <ArrowRight className="h-4 w-4" />
                            </Link>

                            <button
                              type="button"
                              onClick={() => handleRemove(course.id)}
                              disabled={isRemoving}
                              aria-label="Remove saved course"
                              className="rounded-xl border border-border p-2.5 text-muted hover:text-red-500 disabled:opacity-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {pagination.totalPages > 1 && (
              <nav
                aria-label="Saved courses pagination"
                className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6"
              >
                <p className="text-xs font-semibold text-muted tabular-nums">
                  Page {pagination.page} of {pagination.totalPages} · {pagination.total} saved
                  course{pagination.total === 1 ? "" : "s"}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={!pagination.hasPrevPage || fetching}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold text-main transition hover:border-[#3867D6]/50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Previous
                  </button>
                  {pageNumbers.map((pageNum) => {
                    const isCurrent = pageNum === pagination.page;
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setPage(pageNum)}
                        disabled={fetching}
                        aria-current={isCurrent ? "page" : undefined}
                        aria-label={`Page ${pageNum}`}
                        className={`h-8 min-w-8 rounded-lg border px-2.5 text-xs font-bold tabular-nums transition ${
                          isCurrent
                            ? "border-[#3867D6] bg-[#3867D6] text-white"
                            : "border-border bg-card text-main hover:border-[#3867D6]/50"
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={!pagination.hasNextPage || fetching}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold text-main transition hover:border-[#3867D6]/50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </nav>
            )}
          </>
        )}
      </div>
    </>
  );
};

export default SavedCourses;
