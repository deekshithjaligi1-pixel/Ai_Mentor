import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, BookOpen, ArrowRight, Trash2 } from "lucide-react";
import { apiFetch as fetch } from "../lib/api";
import API_BASE_URL from "../lib/api";
import toast from "react-hot-toast";
import LoadingSpinner from "../components/common/LoadingSpinner";

const SavedCourses = () => {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState(null);

  const loadSavedCourses = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/courses/wishlist`);

      if (!response.ok) {
        throw new Error("Could not load saved courses");
      }

      const data = await response.json();
      setCourses(Array.isArray(data.courses) ? data.courses : []);
    } catch (error) {
      console.error("Saved courses loading failed:", error);
      toast.error("Saved courses could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSavedCourses();
  }, []);

  const handleRemove = async (courseId) => {
    try {
      setRemovingId(courseId);

      const response = await fetch(`${API_BASE_URL}/api/courses/wishlist/${courseId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Could not remove course");
      }

      setCourses((previous) => previous.filter((course) => String(course.id) !== String(courseId)));

      toast.success("Course removed from saved courses");
    } catch (error) {
      console.error("Removing saved course failed:", error);
      toast.error("Could not remove course. Please try again.");
    } finally {
      setRemovingId(null);
    }
  };

  if (loading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="min-h-screen space-y-6 p-4 md:p-8">
      <div>
        <div className="mb-2 flex items-center gap-2 text-[#3867D6]">
          <Bookmark className="h-5 w-5" />
          <span className="text-sm font-bold">YOUR COLLECTION</span>
        </div>

        <h1 className="text-2xl font-extrabold text-main md:text-3xl">Saved Courses</h1>

        <p className="mt-2 text-sm text-muted">Your bookmarked courses are collected here.</p>
      </div>

      {courses.length === 0 ? (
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
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <article
              key={course.id}
              className="overflow-hidden rounded-2xl border border-border bg-card"
            >
              <div className="flex h-36 items-center justify-center bg-canvas-alt">
                {course.image ? (
                  <img
                    src={course.image}
                    alt={course.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <BookOpen className="h-12 w-12 text-muted" />
                )}
              </div>

              <div className="p-5">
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
                    disabled={removingId === course.id}
                    aria-label="Remove saved course"
                    className="rounded-xl border border-border p-2.5 text-muted hover:text-red-500 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

export default SavedCourses;
