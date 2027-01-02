import { useEffect, useState } from "react";
import { callApi } from "../../utils/api";
import { Trophy, Users, ArrowUpRight, BookOpen } from "lucide-react";

// Different colors for course badges and progress bars
const COURSE_COLORS = [
  {
    badge: "bg-blue-500/15 text-blue-400",
    bar: "bg-blue-500",
  },
  {
    badge: "bg-teal-500/15 text-teal-400",
    bar: "bg-teal-500",
  },
  {
    badge: "bg-purple-500/15 text-purple-400",
    bar: "bg-purple-500",
  },
  {
    badge: "bg-orange-500/15 text-orange-400",
    bar: "bg-orange-500",
  },
  {
    badge: "bg-pink-500/15 text-pink-400",
    bar: "bg-pink-500",
  },
];

// Identify course technology
function getCourseBadge(course) {
  const text = `${course.title} ${course.category || ""}`.toLowerCase();

  if (text.includes("react")) return "React";
  if (text.includes("python")) return "Py";
  if (text.includes("node")) return "Node";
  if (text.includes("javascript")) return "JS";
  if (text.includes("java")) return "Java";
  if (text.includes("ai")) return "AI";

  return <BookOpen className="w-5 h-5" />;
}

function TopPerformingCourses() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const fetchTopCourses = async () => {
      try {
        setLoading(true);
        setError(false);

        // Fetch courses and first page of enrollments
        const [courseResponse, enrollmentResponse] = await Promise.all([
          callApi("/admin/courses"),
          callApi("/admin/enrollments?type=list&page=1&limit=50"),
        ]);

        if (!courseResponse.success || !enrollmentResponse.success) {
          throw new Error("Failed to fetch dashboard data");
        }

        const allEnrollments = [...(enrollmentResponse.data || [])];

        // Fetch remaining enrollment pages if available
        const totalPages = enrollmentResponse.totalPages || 0;

        if (totalPages > 1) {
          const remainingPages = await Promise.all(
            Array.from({ length: totalPages - 1 }, (_, index) =>
              callApi(`/admin/enrollments?type=list&page=${index + 2}&limit=50`),
            ),
          );

          remainingPages.forEach((response) => {
            if (response.success) {
              allEnrollments.push(...(response.data || []));
            }
          });
        }

        // Count enrollments for each course
        const enrollmentCounts = {};

        allEnrollments.forEach((enrollment) => {
          const title = enrollment.course?.trim().toLowerCase();

          if (title) {
            enrollmentCounts[title] = (enrollmentCounts[title] || 0) + 1;
          }
        });

        // Total enrollment count
        const totalEnrollments = allEnrollments.length;

        // Calculate course ranking and percentage share
        const rankedCourses = (courseResponse.data || [])
          .filter((course) => course.status !== "deleted")
          .map((course) => {
            const key = course.title?.trim().toLowerCase();

            const count = enrollmentCounts[key] || 0;

            const percentage = totalEnrollments > 0 ? (count / totalEnrollments) * 100 : 0;

            return {
              ...course,
              enrollmentCount: count,
              percentage,
            };
          })
          .sort((a, b) => b.enrollmentCount - a.enrollmentCount)
          .slice(0, 5);

        setCourses(rankedCourses);
      } catch (err) {
        console.error("Top Performing Courses:", err);
        setError(true);
      } finally {
        setLoading(false);
      }
    };

    fetchTopCourses();
  }, []);

  return (
    <section className="h-full rounded-2xl border border-[#26364f] bg-[#111c30] p-5 shadow-lg text-white">
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 mb-6">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-500/10">
            <Trophy className="w-6 h-6 text-yellow-400" />
          </div>

          <h3 className="text-sm font-semibold text-white whitespace-nowrap">
            Top Performing Courses
          </h3>
        </div>

        <a
          href="/courses"
          className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-blue-400 hover:text-blue-300"
        >
          View All
          <ArrowUpRight className="w-4 h-4" />
        </a>
      </div>

      {/* Loading State */}
      {loading && (
        <div className="py-10 text-center text-sm text-slate-400">Loading courses...</div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="py-10 text-center text-sm text-red-400">
          Unable to load course rankings.
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && courses.length === 0 && (
        <div className="py-10 text-center">
          <BookOpen className="mx-auto mb-3 h-10 w-10 text-slate-500" />

          <p className="text-sm font-semibold text-white">No courses available</p>

          <p className="mt-1 text-xs text-slate-400">Course rankings will appear here.</p>
        </div>
      )}

      {/* Course Ranking List */}
      {!loading && !error && courses.length > 0 && (
        <div className="space-y-6">
          {courses.map((course, index) => {
            const color = COURSE_COLORS[index % COURSE_COLORS.length];

            return (
              <div key={course.id}>
                <div className="flex items-center justify-between gap-3 mb-2">
                  {/* Course Badge and Details */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${color.badge}`}
                    >
                      {getCourseBadge(course)}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{course.title}</p>

                      <p className="flex items-center gap-1 text-xs text-slate-400">
                        {course.enrollmentCount.toLocaleString()} Enrollments
                      </p>
                    </div>
                  </div>

                  {/* Enrollment Percentage */}
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-white">{course.percentage.toFixed(1)}%</p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="ml-[52px] h-2 overflow-hidden rounded-full bg-slate-700">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ease-out ${color.bar}`}
                    style={{
                      width: `${Math.min(course.percentage, 100)}%`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default TopPerformingCourses;
