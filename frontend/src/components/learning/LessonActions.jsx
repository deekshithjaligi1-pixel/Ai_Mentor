import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function LessonActions({
  index,
  total,
  onPrevious,
  onNext,
  navigating,
  showFlashcards,
  flashcardsDisabled,
  onFlashcards,
  isCompleted = false,
  isCompleting = false,
  completionError = "",
  onMarkComplete,
  nextLessonTitle = "",
  onBackToCourses,
}) {
  const { t } = useTranslation();
  const isLastLesson = total > 0 && index >= total - 1;

  return (
    <div className="space-y-3">
      <nav className="lw-lesson-actions" aria-label={t("learning.workspace.lesson_navigation")}>
        <button type="button" className="lw-button" disabled={index <= 0} onClick={onPrevious}>
          <ChevronLeft size={17} aria-hidden="true" />
          {t("learning.previous")}
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {isCompleted ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
              aria-live="polite"
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              Completed
            </span>
          ) : (
            onMarkComplete && (
              <button
                type="button"
                className="lw-button"
                disabled={isCompleting}
                onClick={onMarkComplete}
              >
                {isCompleting ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={16} aria-hidden="true" />
                )}
                {isCompleting ? "Saving..." : "Mark as complete"}
              </button>
            )
          )}

          {showFlashcards ? (
            <button
              type="button"
              className="lw-button lw-button--quiet lw-flashcards"
              disabled={flashcardsDisabled}
              onClick={onFlashcards}
            >
              <BookOpen size={17} aria-hidden="true" />
              {t("learning.workspace.flashcards")}
            </button>
          ) : (
            <span className="lw-lesson-position">
              {Math.max(0, index + 1)} / {total}
            </span>
          )}
        </div>

        {isLastLesson ? (
          <button
            type="button"
            className="lw-button lw-button--primary"
            disabled={navigating}
            onClick={onBackToCourses}
          >
            Back to courses
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="lw-button lw-button--primary"
            disabled={index >= total - 1 || navigating}
            onClick={onNext}
            title={nextLessonTitle ? `Next: ${nextLessonTitle}` : undefined}
          >
            {navigating ? t("learning.loading") : t("learning.next")}
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        )}
      </nav>

      {completionError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-600 dark:text-red-400"
        >
          <span>{completionError}</span>
          {onMarkComplete && (
            <button
              type="button"
              className="rounded-lg border border-red-400/50 px-3 py-1 text-xs font-semibold hover:bg-red-500/10"
              disabled={isCompleting}
              onClick={onMarkComplete}
            >
              Retry
            </button>
          )}
        </div>
      )}

      {isCompleted && !isLastLesson && nextLessonTitle && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-sm">
          <span className="text-emerald-700 dark:text-emerald-300">
            Lesson completed. Next up: <strong>{nextLessonTitle}</strong>
          </span>
          <button
            type="button"
            className="text-xs font-semibold text-emerald-700 underline hover:opacity-80 dark:text-emerald-300"
            onClick={onNext}
          >
            Continue to next lesson
          </button>
        </div>
      )}

      {isCompleted && isLastLesson && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-sm">
          <span className="text-emerald-700 dark:text-emerald-300">
            You&apos;ve reached the final lesson in this course.
          </span>
          {onBackToCourses && (
            <button
              type="button"
              className="text-xs font-semibold text-emerald-700 underline hover:opacity-80 dark:text-emerald-300"
              onClick={onBackToCourses}
            >
              Explore courses
            </button>
          )}
        </div>
      )}
    </div>
  );
}
