import { useEffect, useState, useCallback, useRef, useMemo } from "react";

import {
  Plus,
  X,
  ChevronDown,
  SlidersHorizontal,
  ArrowUpDown,
  Check,
  BookOpen,
} from "lucide-react";
import { callApi } from "../utils/api";
import CourseStatusDropdown from "../components/CourseStatusDropdown";
import ConfirmDeleteModal from "../components/ConfirmDeleteModal";
import CourseBuilderModal from "../components/CourseBuilderModal";
import { useToast } from "../context/ToastContext";
import DetailDrawer from "../components/DetailDrawer";
import { Link, useSearchParams } from "react-router-dom";

// ─── MultiSelect Dropdown ─────────────────────────────────────────────────────
function MultiSelectDropdown({ label, options, selected, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggle = (val) =>
    onChange(selected.includes(val) ? selected.filter((v) => v !== val) : [...selected, val]);

  const count = selected.length;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`h-9 pl-3.5 pr-2.5 rounded-control border text-xs font-semibold flex items-center gap-1.5 transition-all duration-200 whitespace-nowrap
          ${
            count > 0
              ? "border-teal-500 bg-teal-500/10 text-teal-600 dark:text-teal-400"
              : "border-border bg-canvas hover:bg-canvas-alt text-muted hover:text-main"
          }`}
      >
        <span>{label}</span>
        {count > 0 && (
          <span className="bg-teal-500 text-white text-[9px] font-black rounded-full w-4 h-4 flex items-center justify-center">
            {count}
          </span>
        )}
        <ChevronDown
          className={`w-3 h-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="absolute z-50 top-11 left-0 min-w-[160px] bg-card border border-border rounded-card shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="p-1.5 space-y-0.5">
            {options.length === 0 ? (
              <p className="px-3 py-2 text-xs text-muted italic">No options</p>
            ) : (
              options.map((opt) => {
                const active = selected.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggle(opt)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-control text-xs font-medium transition-all duration-150
                      ${active ? "bg-teal-500/10 text-teal-600 dark:text-teal-400" : "hover:bg-canvas-alt text-main"}`}
                  >
                    <span>{opt}</span>
                    {active && <Check className="w-3 h-3 text-teal-500" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sort Dropdown ────────────────────────────────────────────────────────────
const SORT_OPTIONS = [
  { label: "Newest First", value: "newest" },
  { label: "Oldest First", value: "oldest" },
  { label: "Price: Low → High", value: "price_asc" },
  { label: "Price: High → Low", value: "price_desc" },
];

function SortDropdown({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const current = SORT_OPTIONS.find((o) => o.value === value);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`h-9 pl-3.5 pr-2.5 rounded-control border text-xs font-semibold flex items-center gap-1.5 transition-all duration-200 whitespace-nowrap
          ${
            value !== "newest"
              ? "border-teal-500 bg-teal-500/10 text-teal-600 dark:text-teal-400"
              : "border-border bg-canvas hover:bg-canvas-alt text-muted hover:text-main"
          }`}
      >
        <ArrowUpDown className="w-3 h-3" />
        <span className="hidden sm:inline">{current?.label ?? "Sort"}</span>
        <span className="sm:hidden">Sort</span>
        <ChevronDown
          className={`w-3 h-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="absolute z-50 top-11 right-0 min-w-[180px] bg-card border border-border rounded-card shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="p-1.5 space-y-0.5">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-control text-xs font-medium transition-all duration-150
                  ${value === opt.value ? "bg-teal-500/10 text-teal-600 dark:text-teal-400" : "hover:bg-canvas-alt text-main"}`}
              >
                <span>{opt.label}</span>
                {value === opt.value && <Check className="w-3 h-3 text-teal-500" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Filter Chip ──────────────────────────────────────────────────────────────
function FilterChip({ label, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-full bg-teal-500/10 border border-teal-500/25 text-teal-600 dark:text-teal-400 text-[10px] font-bold uppercase tracking-tight animate-in fade-in zoom-in-95 duration-150">
      {label}
      <button
        type="button"
        onClick={onRemove}
        className="w-3.5 h-3.5 rounded-full hover:bg-teal-500/20 flex items-center justify-center transition-colors"
      >
        <X className="w-2.5 h-2.5" />
      </button>
    </span>
  );
}

// ─── Course Link ──────────────────────────────────────────────────────────────
function CourseLink({ course, className = "" }) {
  return (
    <Link
      to={`/courses/${course.id}`}
      className={`hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 rounded-control ${className}`}
    >
      {course.title}
    </Link>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
function CoursesPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedCourseForDetails, setSelectedCourseForDetails] = useState(null);

  const closeCourseDetails = useCallback(() => {
    setSelectedCourseForDetails(null);
  }, []);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCourse, setNewCourse] = useState({
    title: "",
    category: "",
    priceValue: "",
    currency: "INR",
  });
  const [submitting, setSubmitting] = useState(false);

  const [deleteModal, setDeleteModal] = useState({
    open: false,
    courseId: null,
    courseTitle: "",
    enrolledCount: 0,
    isDeleting: false,
  });
  const [builderCourse, setBuilderCourse] = useState(null);

  const [enrollmentModal, setEnrollmentModal] = useState({
    open: false,
    courseId: null,
    courseTitle: "",
    enrolledUsers: [],
    enrolledCount: 0,
    currentPage: 1,
    totalPages: 1,
    loading: false,
  });

  const [showFilters, setShowFilters] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get("search") || "");

  const [selectedCategories, setSelectedCategories] = useState(() => {
    const val = searchParams.get("categories");
    return val ? val.split(",") : [];
  });
  const [selectedPriceTypes, setSelectedPriceTypes] = useState(() => {
    const val = searchParams.get("priceTypes");
    return val ? val.split(",") : [];
  });
  const [selectedStatuses, setSelectedStatuses] = useState(() => {
    const val = searchParams.get("statuses");
    return val ? val.split(",") : [];
  });
  const [minPrice, setMinPrice] = useState(() => searchParams.get("minPrice") || "");
  const [maxPrice, setMaxPrice] = useState(() => searchParams.get("maxPrice") || "");
  const [sortBy, setSortBy] = useState(() => searchParams.get("sortBy") || "newest");

  useEffect(() => {
    const next = new URLSearchParams();
    if (search) next.set("search", search);
    if (selectedCategories.length) next.set("categories", selectedCategories.join(","));
    if (selectedPriceTypes.length) next.set("priceTypes", selectedPriceTypes.join(","));
    if (selectedStatuses.length) next.set("statuses", selectedStatuses.join(","));
    if (minPrice) next.set("minPrice", minPrice);
    if (maxPrice) next.set("maxPrice", maxPrice);
    if (sortBy && sortBy !== "newest") next.set("sortBy", sortBy);
    setSearchParams(next, { replace: true });
  }, [
    search,
    selectedCategories,
    selectedPriceTypes,
    selectedStatuses,
    minPrice,
    maxPrice,
    sortBy,
    setSearchParams,
  ]);

  const categories = useMemo(
    () => [...new Set(courses.map((c) => c.category).filter(Boolean))].sort(),
    [courses],
  );

  const fetchCourses = async (searchQuery = "") => {
    try {
      setLoading(true);
      const endpoint = searchQuery
        ? `/admin/courses?search=${encodeURIComponent(searchQuery)}`
        : "/admin/courses";
      const response = await callApi(endpoint);
      const coursesList = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response)
          ? response
          : [];
      setCourses(coursesList);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCourses("");
  }, []);

  useEffect(() => {
    if (search === "") {
      fetchCourses("");
      return;
    }

    setCourses([]);
    setLoading(true);

    const timer = setTimeout(() => {
      fetchCourses(search);
    }, 500);

    return () => clearTimeout(timer);
  }, [search]);

  const filteredCourses = useMemo(() => {
    let result = [...courses];

    if (selectedCategories.length > 0)
      result = result.filter((c) => selectedCategories.includes(c.category));

    if (selectedStatuses.length > 0) {
      result = result.filter((c) => selectedStatuses.includes(c.status || "Published"));
    }

    if (selectedPriceTypes.length > 0) {
      result = result.filter((c) => {
        const price = Number(c.priceValue) || 0;
        const isFree = price === 0;

        const matchesType =
          (selectedPriceTypes.includes("Free") && isFree) ||
          (selectedPriceTypes.includes("Paid") && !isFree);

        if (!matchesType) return false;
        if (isFree) return true;

        const meetsMin = minPrice === "" || price >= Number(minPrice);
        const meetsMax = maxPrice === "" || price <= Number(maxPrice);
        return meetsMin && meetsMax;
      });
    }

    result.sort((a, b) => {
      if (sortBy === "newest") return new Date(b.createdAt) - new Date(a.createdAt);
      if (sortBy === "oldest") return new Date(a.createdAt) - new Date(b.createdAt);
      if (sortBy === "price_asc") return (Number(a.priceValue) || 0) - (Number(b.priceValue) || 0);
      if (sortBy === "price_desc") return (Number(b.priceValue) || 0) - (Number(a.priceValue) || 0);
      return 0;
    });

    return result;
  }, [
    courses,
    selectedCategories,
    selectedPriceTypes,
    selectedStatuses,
    minPrice,
    maxPrice,
    sortBy,
  ]);

  const chips = [
    ...selectedCategories.map((v) => ({
      label: v,
      onRemove: () => setSelectedCategories((p) => p.filter((x) => x !== v)),
    })),
    ...selectedPriceTypes.map((v) => ({
      label: v,
      onRemove: () => setSelectedPriceTypes((p) => p.filter((x) => x !== v)),
    })),
    ...selectedStatuses.map((v) => ({
      label: v,
      onRemove: () => setSelectedStatuses((p) => p.filter((x) => x !== v)),
    })),
    ...(minPrice || maxPrice
      ? [
          {
            label: `₹${minPrice || 0} - ₹${maxPrice || "∞"}`,
            onRemove: () => {
              setMinPrice("");
              setMaxPrice("");
            },
          },
        ]
      : []),
    ...(sortBy !== "newest"
      ? [
          {
            label: SORT_OPTIONS.find((o) => o.value === sortBy)?.label,
            onRemove: () => setSortBy("newest"),
          },
        ]
      : []),
  ];

  const hasActiveFilters = chips.length > 0;
  const activeFilterCount =
    selectedCategories.length +
    selectedPriceTypes.length +
    selectedStatuses.length +
    (minPrice || maxPrice ? 1 : 0) +
    (sortBy !== "newest" ? 1 : 0);

  const clearAll = () => {
    setSelectedCategories([]);
    setSelectedPriceTypes([]);
    setSelectedStatuses([]);
    setMinPrice("");
    setMaxPrice("");
    setSortBy("newest");
    setSearch("");
  };

  const handleAddCourse = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await callApi("/admin/courses", {
        method: "POST",
        body: JSON.stringify(newCourse),
      });
      setShowAddModal(false);
      setNewCourse({
        title: "",
        category: "",
        priceValue: "",
        currency: "INR",
      });
      fetchCourses();
    } catch (err) {
      showToast("Failed to add course: " + err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const coursesRef = useRef(courses);

  useEffect(() => {
    coursesRef.current = courses;
  }, [courses]);

  const statusRequestsRef = useRef(new Set());

  const handleStatusChange = useCallback(
    async (courseId, newStatus) => {
      const requestKey = String(courseId);
      if (statusRequestsRef.current.has(requestKey)) return;

      const previousCourses = [...coursesRef.current];
      const previousCourse = previousCourses.find((course) => course.id === courseId);
      if (!previousCourse) return;

      const previousStatus = previousCourse.status;
      const canUndo =
        ["published", "disabled"].includes(previousStatus) &&
        ["published", "disabled"].includes(newStatus);

      statusRequestsRef.current.add(requestKey);

      setCourses((prev) =>
        prev.map((course) =>
          course.id === courseId ? { ...course, status: newStatus, deletedAt: null } : course,
        ),
      );

      try {
        await callApi(`/admin/courses/${courseId}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: newStatus }),
        });

        showToast(`Course status updated to ${newStatus}`, "success", {
          ...(canUndo && {
            action: {
              label: "Undo",
              onClick: async () => {
                if (statusRequestsRef.current.has(requestKey)) return;
                statusRequestsRef.current.add(requestKey);

                try {
                  await callApi(`/admin/courses/${courseId}/status`, {
                    method: "PATCH",
                    body: JSON.stringify({ status: previousStatus }),
                  });

                  setCourses((prev) =>
                    prev.map((course) =>
                      course.id === courseId
                        ? { ...course, status: previousStatus, deletedAt: null }
                        : course,
                    ),
                  );

                  showToast("Course status change undone", "success");
                } catch (err) {
                  showToast("Failed to undo status: " + err.message, "error");
                } finally {
                  statusRequestsRef.current.delete(requestKey);
                }
              },
            },
          }),
        });
      } catch (err) {
        setCourses(previousCourses);
        showToast("Failed to update status: " + err.message, "error");
      } finally {
        statusRequestsRef.current.delete(requestKey);
      }
    },
    [showToast],
  );

  const handleDeleteRequest = useCallback(async (courseId) => {
    const course = coursesRef.current.find((c) => c.id === courseId);
    if (!course) return;

    let enrolledCount = 0;
    try {
      const data = await callApi(`/admin/courses/${courseId}/enrollments`);
      enrolledCount = data.enrolledCount || 0;
    } catch {
      // Ignore fetch failure
    }

    setDeleteModal({
      open: true,
      courseId,
      courseTitle: course.title || "Untitled Course",
      enrolledCount,
      isDeleting: false,
    });
  }, []);

  const handleConfirmDelete = useCallback(async () => {
    const { courseId } = deleteModal;
    if (!courseId) return;

    setDeleteModal((prev) => ({ ...prev, isDeleting: true }));

    try {
      await callApi(`/admin/courses/${courseId}?force=true`, { method: "DELETE" });
      setCourses((prev) => prev.filter((c) => c.id !== courseId));
      setDeleteModal({
        open: false,
        courseId: null,
        courseTitle: "",
        enrolledCount: 0,
        isDeleting: false,
      });
    } catch (err) {
      showToast("Failed to delete course: " + err.message, "error");
      setDeleteModal((prev) => ({ ...prev, isDeleting: false }));
    }
  }, [deleteModal, showToast]);

  const closeDeleteModal = useCallback(() => {
    if (!deleteModal.isDeleting) {
      setDeleteModal({
        open: false,
        courseId: null,
        courseTitle: "",
        enrolledCount: 0,
        isDeleting: false,
      });
    }
  }, [deleteModal.isDeleting]);

  const loadEnrollmentPage = useCallback(
    async (courseId, page) => {
      setEnrollmentModal((prev) => ({ ...prev, loading: true }));
      try {
        const data = await callApi(`/admin/courses/${courseId}/enrollments?page=${page}&limit=10`);
        setEnrollmentModal((prev) => ({
          ...prev,
          enrolledUsers: data.enrolledUsers || [],
          enrolledCount: data.enrolledCount || 0,
          currentPage: data.currentPage || page,
          totalPages: data.totalPages || 1,
          loading: false,
        }));
      } catch (err) {
        showToast("Failed to load enrollments: " + err.message, "error");
        setEnrollmentModal((prev) => ({ ...prev, loading: false }));
      }
    },
    [showToast],
  );

  const handleViewEnrollments = useCallback(
    async (course) => {
      setEnrollmentModal({
        open: true,
        courseId: course.id,
        courseTitle: course.title,
        enrolledUsers: [],
        enrolledCount: 0,
        currentPage: 1,
        totalPages: 1,
        loading: true,
      });

      try {
        const data = await callApi(`/admin/courses/${course.id}/enrollments?page=1&limit=10`);
        setEnrollmentModal((prev) => ({
          ...prev,
          enrolledUsers: data.enrolledUsers || [],
          enrolledCount: data.enrolledCount || 0,
          currentPage: data.currentPage || 1,
          totalPages: data.totalPages || 1,
          loading: false,
        }));
      } catch (err) {
        showToast("Failed to load enrollments: " + err.message, "error");
        setEnrollmentModal((prev) => ({ ...prev, loading: false }));
      }
    },
    [showToast],
  );

  const getRowClass = (status) => {
    if (status === "deleted") return "opacity-50";
    if (status === "disabled") return "opacity-75";
    return "";
  };

  if (loading && courses.length === 0 && search === "")
    return <div className="p-10 text-center text-muted">Loading courses...</div>;

  if (error && courses.length === 0)
    return <div className="p-10 text-center text-red-500">Error: {error}</div>;

  return (
    <>
      <div className="border-b border-border px-4 py-4 sm:px-6 md:px-8 sm:py-6 flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-col gap-1 flex-1 min-w-[240px]">
          <h2 className="text-2xl sm:text-3xl font-semibold">Active Courses</h2>
        </div>

        <div className="flex flex-wrap gap-2 items-center w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial min-w-[200px]">
            <input
              type="text"
              placeholder="Search title or category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 sm:h-10 w-full sm:w-64 pl-4 pr-8 rounded-control border border-border bg-canvas text-xs font-medium text-main focus:border-teal-500 outline-none transition-all"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-red-500 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="h-9 sm:h-10 px-3 sm:px-4 rounded-control bg-teal-500 text-white hover:bg-teal-600 transition-colors flex items-center gap-2 font-semibold text-sm shadow-card"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Add Course</span>
            <span className="sm:hidden">Add</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFilters((s) => !s)}
            className={`h-9 sm:h-10 px-3 sm:px-4 rounded-control border font-semibold text-sm flex items-center gap-2 transition-all duration-200
              ${
                showFilters || activeFilterCount > 0
                  ? "border-teal-500 bg-teal-500/10 text-teal-600 dark:text-teal-400"
                  : "border-border hover:bg-canvas-alt text-muted hover:text-main"
              }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="bg-teal-500 text-white text-[9px] font-black rounded-full w-4 h-4 flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className="h-9 sm:h-10 px-3 sm:px-4 rounded-control border border-border hover:bg-canvas-alt transition-colors text-sm text-muted hover:text-main"
          >
            Export
          </button>
        </div>
      </div>

      <div
        className={`transition-all duration-300 ease-in-out border-b border-border
          ${showFilters ? "max-h-[400px] opacity-100" : "max-h-0 opacity-0 overflow-hidden border-b-0"}`}
      >
        <div className="px-4 sm:px-6 md:px-8 py-3 sm:py-4 bg-canvas-alt/40 space-y-3">
          <div className="flex flex-wrap lg:flex-nowrap gap-2 items-center">
            <MultiSelectDropdown
              label="Category"
              options={categories}
              selected={selectedCategories}
              onChange={setSelectedCategories}
            />

            <MultiSelectDropdown
              label="Price Type"
              options={["Free", "Paid"]}
              selected={selectedPriceTypes}
              onChange={setSelectedPriceTypes}
            />

            <MultiSelectDropdown
              label="Status"
              options={["Published", "Draft", "Archived"]}
              selected={selectedStatuses}
              onChange={setSelectedStatuses}
            />

            {selectedPriceTypes.includes("Paid") && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  placeholder="Min ₹"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  className="h-9 w-24 px-3 rounded-control border border-border bg-canvas text-xs font-medium outline-none focus:border-teal-500"
                />

                <input
                  type="number"
                  placeholder="Max ₹"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="h-9 w-24 px-3 rounded-control border border-border bg-canvas text-xs font-medium outline-none focus:border-teal-500"
                />
              </div>
            )}

            <SortDropdown value={sortBy} onChange={setSortBy} />
          </div>

          {(hasActiveFilters || search) && (
            <div className="flex flex-wrap gap-1.5 items-center">
              {search && <FilterChip label={`Search: ${search}`} onRemove={() => setSearch("")} />}
              {chips.map((chip, i) => (
                <FilterChip key={i} label={chip.label} onRemove={chip.onRemove} />
              ))}
              <button
                type="button"
                onClick={clearAll}
                className="ml-1 text-[10px] font-bold text-muted hover:text-red-500 transition-colors flex items-center gap-1"
              >
                <X className="w-2.5 h-2.5" />
                Clear all
              </button>
            </div>
          )}
        </div>
      </div>

      {(hasActiveFilters || search) && (
        <div className="px-4 sm:px-6 md:px-8 py-2 flex items-center gap-2 text-[10px] text-muted font-semibold uppercase tracking-wider border-b border-border bg-canvas-alt/20">
          <span className="text-teal-500 font-black">{filteredCourses.length}</span>
          <span>match results found</span>
        </div>
      )}

      <div className="hidden sm:block bg-card border border-border rounded-card shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="text-left text-xs uppercase tracking-wider text-muted">
              <tr className="border-b border-border">
                <th className="p-5">Course Title</th>
                <th className="pr-4">Category</th>
                <th className="pr-4">Price</th>
                <th className="pr-4">Currency</th>
                <th className="pr-4">Added On</th>
                <th className="pr-4">Status</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {filteredCourses.length > 0 ? (
                filteredCourses.map((course) => (
                  <tr
                    key={course.id}
                    className={`border-b border-border hover:bg-canvas-alt transition-colors group ${getRowClass(course.status)}`}
                  >
                    <td className="p-5">
                      <div
                        className={`font-semibold text-main group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors ${course.status === "deleted" ? "line-through opacity-70" : ""}`}
                      >
                        <CourseLink course={course} />
                      </div>
                      <div className="text-muted text-[10px] uppercase tracking-tighter mt-0.5 flex gap-2 items-center">
                        <span>ID: {course.id}</span>
                        <span>�</span>
                        <button
                          onClick={() => setBuilderCourse(course)}
                          className="text-purple-500 hover:text-purple-600 font-bold transition-colors"
                        >
                          Builder
                        </button>
                        <span>�</span>
                        <button
                          onClick={() => handleViewEnrollments(course)}
                          className="text-teal-500 hover:text-teal-600 font-bold transition-colors"
                        >
                          Students
                        </button>
                        <span>�</span>
                        <button
                          type="button"
                          onClick={() => setSelectedCourseForDetails(course)}
                          className="text-blue-500 hover:text-blue-600 font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                        >
                          Details
                        </button>
                      </div>
                    </td>
                    <td className="pr-4">
                      <span className="px-2.5 py-1 rounded-control bg-canvas-alt border border-border text-[11px] font-bold uppercase tracking-tight text-muted">
                        {course.category || "�"}
                      </span>
                    </td>
                    <td className="pr-4 font-black text-main tracking-tight">
                      {course.priceValue != null && course.priceValue !== "" ? (
                        Number(course.priceValue) === 0 ? (
                          <span className="text-teal-500 text-[11px] font-black uppercase tracking-widest">
                            Free
                          </span>
                        ) : (
                          course.priceValue
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="pr-4 text-muted font-bold text-[11px]">
                      {course.currency || "INR"}
                    </td>
                    <td className="pr-4 text-muted text-[11px] font-medium">
                      {new Date(course.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <CourseStatusDropdown
                        courseId={course.id}
                        currentStatus={course.status || "published"}
                        onStatusChange={handleStatusChange}
                        onDeleteRequest={handleDeleteRequest}
                      />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6">
                    <EmptyState onClear={clearAll} loading={loading} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sm:hidden bg-card border border-border rounded-card shadow-card overflow-hidden divide-y divide-border">
        {filteredCourses.length > 0 ? (
          filteredCourses.map((course) => (
            <div key={course.id} className="px-4 py-4 hover:bg-canvas-alt transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-main text-sm leading-tight truncate">
                    <CourseLink course={course} />
                  </p>
                  <p className="text-muted text-[10px] uppercase tracking-tighter mt-0.5">
                    ID: {course.id}
                  </p>
                </div>
                <span className="text-teal-500 font-black text-[9px] uppercase tracking-widest shrink-0 mt-0.5">
                  {course.status || "published"}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2.5 items-center">
                {course.category && (
                  <span className="px-2 py-0.5 rounded-control bg-canvas-alt border border-border text-[10px] font-bold uppercase tracking-tight text-muted">
                    {course.category}
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded-control text-[10px] font-black uppercase tracking-widest
                  ${
                    Number(course.priceValue) === 0
                      ? "bg-teal-500/10 text-teal-600 dark:text-teal-400"
                      : "bg-canvas-alt border border-border text-muted"
                  }`}
                >
                  {Number(course.priceValue) === 0
                    ? "Free"
                    : `${course.priceValue} ${course.currency || "INR"}`}
                </span>
                <span className="ml-auto text-[10px] text-muted font-medium">
                  {new Date(course.createdAt).toLocaleDateString()}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCourseForDetails(course)}
                aria-label={`View details for ${course.title}`}
                className="mt-3 w-full rounded-lg border border-blue-500/30 px-3 py-2 text-xs font-bold text-blue-500 hover:bg-blue-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                View course details
              </button>{" "}
            </div>
          ))
        ) : (
          <EmptyState onClear={clearAll} loading={loading} />
        )}
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-card border border-border w-full max-w-md rounded-t-card sm:rounded-card shadow-lg overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-300">
            <div className="p-5 sm:p-6 border-b border-border flex items-center justify-between bg-gradient-to-r from-teal-500/5 to-transparent">
              <h3 className="text-lg sm:text-xl font-bold text-main tracking-tight uppercase">
                Add New Course
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="w-9 h-9 rounded-control border border-border flex items-center justify-center hover:bg-red-500 hover:text-white transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddCourse} className="p-5 sm:p-8 space-y-5">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted ml-1">
                  Course Title
                </label>
                <input
                  type="text"
                  required
                  className="w-full h-12 px-5 rounded-control bg-canvas border border-border focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 outline-none transition-all font-medium text-main"
                  placeholder="e.g. Advanced React Architecture"
                  value={newCourse.title}
                  onChange={(e) => setNewCourse({ ...newCourse, title: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted ml-1">
                  Category
                </label>
                <input
                  type="text"
                  required
                  className="w-full h-12 px-5 rounded-control bg-canvas border border-border focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 outline-none transition-all font-medium text-main"
                  placeholder="e.g. Web Development"
                  value={newCourse.category}
                  onChange={(e) => setNewCourse({ ...newCourse, category: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted ml-1">
                    Price
                  </label>
                  <input
                    type="number"
                    required
                    className="w-full h-12 px-5 rounded-control bg-canvas border border-border focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 outline-none transition-all font-bold text-main"
                    placeholder="0"
                    value={newCourse.priceValue}
                    onChange={(e) => setNewCourse({ ...newCourse, priceValue: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-muted ml-1">
                    Currency
                  </label>
                  <select
                    className="w-full h-12 px-5 rounded-control bg-canvas border border-border focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 outline-none transition-all font-bold text-main appearance-none"
                    value={newCourse.currency}
                    onChange={(e) => setNewCourse({ ...newCourse, currency: e.target.value })}
                  >
                    <option value="INR">INR</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
              </div>
              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 h-12 rounded-control border border-border font-bold uppercase tracking-widest text-[11px] hover:bg-canvas-alt transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-[2] h-12 rounded-control bg-teal-500 text-white font-bold uppercase tracking-widest text-[11px] hover:bg-teal-600 shadow-card transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting ? "Adding…" : "Confirm & Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={deleteModal.open}
        onClose={closeDeleteModal}
        onConfirm={handleConfirmDelete}
        courseTitle={deleteModal.courseTitle}
        enrolledCount={deleteModal.enrolledCount}
        isDeleting={deleteModal.isDeleting}
      />

      {builderCourse && (
        <CourseBuilderModal course={builderCourse} onClose={() => setBuilderCourse(null)} />
      )}

      {enrollmentModal.open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-card border border-border w-full max-w-lg rounded-card shadow-lg overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="p-6 border-b border-border flex items-center justify-between bg-gradient-to-r from-teal-500/5 to-transparent">
              <div>
                <h3 className="text-lg font-bold text-main tracking-tight uppercase">
                  Enrolled Students
                </h3>
                <p className="text-xs text-muted mt-0.5 font-medium truncate max-w-[300px]">
                  {enrollmentModal.courseTitle}
                </p>
              </div>
              <button
                onClick={() => setEnrollmentModal((prev) => ({ ...prev, open: false }))}
                className="w-9 h-9 rounded-control border border-border flex items-center justify-center hover:bg-red-500 hover:text-white transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-border bg-canvas-alt/20 flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-muted">
                Total Enrolled:
              </span>
              <span className="bg-teal-500 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full">
                {enrollmentModal.enrolledCount} students
              </span>
            </div>

            <div className="max-h-[360px] overflow-y-auto">
              {enrollmentModal.loading ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3 opacity-50">
                  <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs font-black uppercase tracking-widest text-muted">
                    Loading students...
                  </p>
                </div>
              ) : enrollmentModal.enrolledUsers.length > 0 ? (
                <div className="divide-y divide-border">
                  {enrollmentModal.enrolledUsers.map((user, index) => {
                    const globalIndex = (enrollmentModal.currentPage - 1) * 10 + index + 1;
                    return (
                      <div
                        key={user.id}
                        className="px-6 py-4 flex items-center gap-3 hover:bg-canvas-alt transition-colors"
                      >
                        <div className="w-9 h-9 rounded-control bg-teal-500/10 text-teal-500 flex items-center justify-center font-black text-[11px] uppercase shrink-0">
                          {user.name?.charAt(0) || "?"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-main text-sm truncate">{user.name}</p>
                          <p className="text-muted text-[11px] truncate">{user.email}</p>
                        </div>
                        <span className="text-[10px] font-black text-muted uppercase tracking-widest shrink-0">
                          #{globalIndex}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-16 gap-3 opacity-40">
                  <div className="w-12 h-12 rounded-card bg-canvas-alt border border-border flex items-center justify-center">
                    <BookOpen className="w-5 h-5 text-muted" />
                  </div>
                  <p className="text-sm font-bold text-muted">No students enrolled yet</p>
                </div>
              )}
            </div>

            {enrollmentModal.totalPages > 1 && (
              <div className="px-6 py-3 border-t border-border flex items-center justify-between bg-canvas-alt/20">
                <button
                  type="button"
                  disabled={enrollmentModal.currentPage <= 1 || enrollmentModal.loading}
                  onClick={() =>
                    loadEnrollmentPage(enrollmentModal.courseId, enrollmentModal.currentPage - 1)
                  }
                  className="h-8 px-3 rounded-control border border-border text-[11px] font-bold uppercase tracking-widest text-muted hover:text-main hover:bg-canvas-alt transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  ← Prev
                </button>

                <span className="text-[11px] font-black text-muted uppercase tracking-widest">
                  Page <span className="text-teal-500">{enrollmentModal.currentPage}</span> of{" "}
                  <span className="text-main">{enrollmentModal.totalPages}</span>
                </span>

                <button
                  type="button"
                  disabled={
                    enrollmentModal.currentPage >= enrollmentModal.totalPages ||
                    enrollmentModal.loading
                  }
                  onClick={() =>
                    loadEnrollmentPage(enrollmentModal.courseId, enrollmentModal.currentPage + 1)
                  }
                  className="h-8 px-3 rounded-control border border-border text-[11px] font-bold uppercase tracking-widest text-muted hover:text-main hover:bg-canvas-alt transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  Next →
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {selectedCourseForDetails && (
        <DetailDrawer
          title={selectedCourseForDetails.title || "Course Details"}
          description="Course information"
          onClose={closeCourseDetails}
        >
          <div className="space-y-5">
            <div>
              <p className="text-sm text-muted">Course ID</p>
              <p className="font-semibold text-main">{selectedCourseForDetails.id}</p>
            </div>

            <div>
              <p className="text-sm text-muted">Course Title</p>
              <p className="font-semibold text-main">
                {selectedCourseForDetails.title || "Not available"}
              </p>
            </div>

            <div>
              <p className="text-sm text-muted">Category</p>
              <p className="font-semibold text-main">
                {selectedCourseForDetails.category || "Not available"}
              </p>
            </div>

            <div>
              <p className="text-sm text-muted">Price</p>
              <p className="font-semibold text-main">
                {selectedCourseForDetails.priceValue != null
                  ? Number(selectedCourseForDetails.priceValue) === 0
                    ? "Free"
                    : `${selectedCourseForDetails.priceValue} ${selectedCourseForDetails.currency || "INR"}`
                  : "Not available"}
              </p>
            </div>

            <div>
              <p className="text-sm text-muted">Status</p>
              <p className="font-semibold text-main">
                {selectedCourseForDetails.status || "Not available"}
              </p>
            </div>

            <div>
              <p className="text-sm text-muted">Created At</p>
              <p className="font-semibold text-main">
                {selectedCourseForDetails.createdAt
                  ? new Date(selectedCourseForDetails.createdAt).toLocaleString()
                  : "Not available"}
              </p>
            </div>

            <div>
              <p className="text-sm text-muted">Updated At</p>
              <p className="font-semibold text-main">
                {selectedCourseForDetails.updatedAt
                  ? new Date(selectedCourseForDetails.updatedAt).toLocaleString()
                  : "Not available"}
              </p>
            </div>
          </div>
        </DetailDrawer>
      )}
    </>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────
function EmptyState({ loading }) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 px-4 gap-4 text-center opacity-50 animate-in fade-in duration-200">
        <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-black uppercase tracking-widest text-muted italic">
          Searching...
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 gap-3 text-center animate-in fade-in duration-300">
      <div className="w-14 h-14 rounded-card bg-canvas-alt border border-border flex items-center justify-center">
        <BookOpen className="w-6 h-6 text-muted" />
      </div>
      <div>
        <p className="text-main font-bold">No courses match your filters</p>
        <p className="text-muted text-sm mt-1">
          Try adjusting or clearing the active filters or search phrases above.
        </p>
      </div>
    </div>
  );
}

export default CoursesPage;
