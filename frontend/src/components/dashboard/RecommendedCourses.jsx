import React from "react";
import { ArrowRight, Signal, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";

const recommendedCourses = [
  {
    id: 1,
    title: "JavaScript",
    level: "Beginner",
    color: "bg-[#F7DF1E] text-black",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
        <path d="M3 3h18v18H3V3zm13.525 13.707c-.276-1.158-1.26-1.926-2.804-1.926-1.57 0-2.55.83-2.55 2.054 0 1.258.855 1.855 2.345 2.45l.526.215c.927.386 1.385.676 1.385 1.307 0 .647-.563 1.07-1.525 1.07-1.11 0-1.74-.542-2.126-1.27l-1.425.82c.535 1.06 1.665 1.874 3.595 1.874 1.98 0 3.313-1.015 3.313-2.567 0-1.456-.873-2.08-2.668-2.825l-.525-.216c-.826-.348-1.213-.596-1.213-1.127 0-.476.404-.844 1.11-.844.69 0 1.17.295 1.545.955l1.117-.97zm-6.42-1.825H8.31v5.36c0 1.132-.437 1.553-1.25 1.553-.758 0-1.19-.415-1.525-1.028l-1.41.855c.546 1.066 1.56 1.773 3.012 1.773 1.878 0 2.968-1.012 2.968-3.035v-5.478z" />
      </svg>
    ),
  },
  {
    id: 2,
    title: "Docker",
    level: "Intermediate",
    color: "bg-[#2496ED] text-white",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
        <path d="M13.983 11.078h2.119a.186.186 0 00.186-.185V9.006a.186.186 0 00-.186-.186h-2.119a.185.185 0 00-.185.185v1.888c0 .102.083.185.185.185m-2.954-5.43h2.118a.186.186 0 00.186-.186V3.574a.186.186 0 00-.186-.185h-2.118a.185.185 0 00-.185.185v1.888c0 .102.082.185.185.185m0 2.716h2.118a.187.187 0 00.186-.186V6.29a.186.186 0 00-.186-.185h-2.118a.185.185 0 00-.185.185v1.887c0 .102.082.185.185.186m-2.93 0h2.12a.186.186 0 00.184-.186V6.29a.185.185 0 00-.185-.185H8.1a.185.185 0 00-.185.185v1.887c0 .102.083.185.185.186m-2.964 0h2.119a.186.186 0 00.185-.186V6.29a.185.185 0 00-.185-.185H5.136a.186.186 0 00-.186.185v1.887c0 .102.084.185.186.186m5.893 2.715h2.118a.186.186 0 00.186-.185V9.006a.186.186 0 00-.186-.186h-2.118a.185.185 0 00-.185.185v1.888c0 .102.082.185.185.185m-2.93 0h2.12a.185.185 0 00.184-.185V9.006a.185.185 0 00-.184-.186h-2.12a.185.185 0 00-.184.185v1.888c0 .102.083.185.185.185m-2.964 0h2.119a.185.185 0 00.185-.185V9.006a.185.185 0 00-.184-.186h-2.12a.186.186 0 00-.186.186v1.887c0 .102.084.185.186.185m-2.92 0h2.12a.185.185 0 00.184-.185V9.006a.185.185 0 00-.184-.186h-2.12a.185.185 0 00-.184.185v1.888c0 .102.082.185.185.185M23.763 9.89c-.065-.051-.672-.51-1.954-.51-.338.001-.676.03-1.01.087-.248-1.7-1.653-2.53-1.716-2.566l-.344-.199-.226.327c-.284.438-.49.922-.612 1.43-.23.97-.09 1.882.403 2.661-.595.332-1.55.413-1.744.42H.751a.751.751 0 00-.75.748 11.376 11.376 0 00.692 4.062c.545 1.428 1.355 2.48 2.41 3.124 1.18.723 3.1 1.137 5.275 1.137.983.003 1.963-.086 2.93-.266a12.248 12.248 0 003.823-1.389c.98-.567 1.86-1.288 2.61-2.136 1.252-1.418 1.998-2.997 2.553-4.4h.221c1.372 0 2.215-.549 2.68-1.009.309-.293.55-.65.707-1.046l.098-.288Z" />
      </svg>
    ),
  },
  {
    id: 3,
    title: "Git & GitHub",
    level: "Beginner",
    color: "bg-slate-900 text-white",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
        />
      </svg>
    ),
  },
];

const RecommendedCourses = () => {
  const navigate = useNavigate();

  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Sparkles className="mt-1 h-4 w-4 shrink-0 text-amber-500" />
          <div>
            <h2 className="text-sm font-extrabold text-main">Recommended For You</h2>
            <p className="mt-1 text-xs text-muted">Based on your interests and learning history</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate("/courses")}
          className="flex shrink-0 items-center gap-1 text-xs font-semibold text-[#3867D6]"
        >
          View All
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {recommendedCourses.map((course) => (
          <div
            key={course.id}
            className="flex min-w-0 flex-[1_1_105px] items-center gap-2 rounded-xl border border-border bg-canvas-alt p-2"
          >
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${course.color}`}
            >
              {course.icon}
            </div>

            <div className="min-w-0 flex-1">
              <h3 className="truncate text-xs font-bold text-main">{course.title}</h3>
              <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
                <Signal className="h-3 w-3 shrink-0" />
                <span className="truncate">{course.level}</span>
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

export default RecommendedCourses;
