import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { TrendingUp, BookOpen, ChevronRight } from "lucide-react";

const clampProgress = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(100, Math.max(0, Math.round(num)));
};
const PROGRESS_BAR_COLORS = [
  "bg-teal-500 dark:bg-teal-400",
  "bg-blue-500 dark:bg-blue-400",
  "bg-orange-500 dark:bg-orange-400",
  "bg-purple-500 dark:bg-purple-400",
  "bg-emerald-500 dark:bg-emerald-400",
];

export default function CourseProgressCard({ courses = [], maxItems = 4, className = "" }) {
  const { t } = useTranslation();

  const normalizedCourses = Array.isArray(courses) ? courses : [];

  const topCourses = [...normalizedCourses]
    .map((course) => ({
      ...course,
      normalizedProgress: clampProgress(course?.progress),
    }))
    .sort((a, b) => {
      if (b.normalizedProgress !== a.normalizedProgress) {
        return b.normalizedProgress - a.normalizedProgress;
      }
      return (Number(b.completedLessons) || 0) - (Number(a.completedLessons) || 0);
    })
    .slice(0, maxItems);

  return (
    <article
      className={`rounded-2xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-600 dark:bg-teal-950/40 dark:text-teal-400">
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
            {t("analytics.course_progress.title", { defaultValue: "Course Progress" })}
          </h2>
        </div>

        {normalizedCourses.length > maxItems && (
          <Link
            to="/courses"
            className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 shrink-0"
          >
            {t("analytics.achievements.view_all", { defaultValue: "View all" })}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {topCourses.length === 0 ? (
        /* Empty State */
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 mb-3">
            <BookOpen className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400 mb-4 max-w-xs">
            {t("analytics.course_progress.empty_state_message", {
              defaultValue: "Enrol in a course to see your progress",
            })}
          </p>
          <Link
            to="/courses"
            className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {t("analytics.browse_courses_btn", { defaultValue: "Browse Courses" })}
          </Link>
        </div>
      ) : (
        <ul className="space-y-4">
          {topCourses.map((course, index) => {
            const title = course.title || "Course";
            const progress = course.normalizedProgress;
            const totalLessons = Number(course.totalLessons) || 0;
            const completedLessons = Number(course.completedLessons) || 0;
            const barColorClass = PROGRESS_BAR_COLORS[index % PROGRESS_BAR_COLORS.length];
            return (
              <li key={course.id ?? title}>
                <Link
                  to={`/learning/${course.id}`}
                  className="group block rounded-lg p-1 -m-1 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {title}
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                      {progress}%
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={t("analytics.course_progress.progress_aria", {
                      title,
                      progress,
                      defaultValue: `${title} progress: ${progress}%`,
                    })}
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barColorClass}`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>

                  {totalLessons > 0 && (
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {t("analytics.course_progress.lessons_completed", {
                        completed: completedLessons,
                        total: totalLessons,
                        defaultValue: `${completedLessons} / ${totalLessons} lessons`,
                      })}
                    </div>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
