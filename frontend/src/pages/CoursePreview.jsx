import API_BASE_URL, {
  apiFetch as fetch,
  addCourseToWishlist,
  fetchAllSavedCourseIds,
  removeCourseFromWishlist,
} from "../lib/api";
import React, { useEffect, useRef, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import Header from "../components/Header";
import { useAuth } from "../context/AuthContext";
import { AlertTriangle, Play, ChevronDown, ChevronUp, X, Bookmark } from "lucide-react";
import toast from "react-hot-toast";
import { getErrorMessage } from "../lib/errorHandling.js";
import { loadRazorpayScript } from "../lib/loadRazorPay";
import CourseFeedback from "../components/common/CourseFeedback";
import { getCourseFeedback } from "../lib/courseFeedback";
import LoadingSpinner from "../components/common/LoadingSpinner";
import CourseLearningOutcomes from "../components/CourseLearningOutcomes";
import Modal from "../components/common/Modal";

/* safe getter */
function safeGet(obj, path, fallback = undefined) {
  if (!obj || !path) return fallback;
  return (
    path.split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), obj) ?? fallback
  );
}

/* build candidate URLs for an image path */
function buildImageCandidates(imagePath) {
  const placeholder = "/AI_Tutor_New_UI/Course_Preview/thumbnail_img.png";
  if (!imagePath) return [placeholder];
  const p = String(imagePath).trim();
  if (!p) return [placeholder];
  const candidates = [];
  if (p.startsWith("http://") || p.startsWith("https://") || p.startsWith("//")) {
    candidates.push(p);
  } else {
    candidates.push(p);
    candidates.push("/" + p);
    candidates.push(`${API_BASE_URL}/${p}`);
    candidates.push(`${API_BASE_URL}/uploads/${p}`);
  }
  candidates.push(placeholder);
  return candidates;
}

export default function CoursePreview() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const { user, fetchUserProfile } = useAuth();
  const [courseMeta, setCourseMeta] = useState(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedbackStats, setFeedbackStats] = useState(null);
  const [learningData, setLearningData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [isPurchasing, setIsPurchasing] = useState(false);
  // module collapse
  const [openModules, setOpenModules] = useState({});
  const [allExpanded, setAllExpanded] = useState(false);
  // modal for enrollment
  const [showEnrollPopup, setShowEnrollPopup] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState(null);
  // hero image src handling
  const [heroSrc, setHeroSrc] = useState("/ui/course-hero-placeholder.jpg");
  const heroCandidatesRef = useRef([]);
  const heroIndexRef = useRef(0);
  // instructor image candidates + state (brand-first)
  const [instructorSrc, setInstructorSrc] = useState("/AI_Tutor_New_UI/Course_Preview/Mascot.jpeg");
  const instructorCandidatesRef = useRef([]);
  const instructorIndexRef = useRef(0);
  // trust badge candidates + state (brand-first)
  const [trustSrc, setTrustSrc] = useState("/AI_Tutor_New_UI/Course_Preview/US.png");
  const trustCandidatesRef = useRef([]);
  const trustIndexRef = useRef(0);
  const [idempotencyKey, setIdempotencyKey] = useState(null);
  const razorpayModalOpen = useRef(false);

  // Course announcements state (#721)
  const [announcements, setAnnouncements] = useState([]);
  const [announcementUnreadCount, setAnnouncementUnreadCount] = useState(0);
  const [showArchivedAnnouncements, setShowArchivedAnnouncements] = useState(false);
  const [announcementForm, setAnnouncementForm] = useState({ title: "", message: "" });
  const [editingAnnouncementId, setEditingAnnouncementId] = useState(null);
  const [isSavingAnnouncement, setIsSavingAnnouncement] = useState(false);
  const [announcementError, setAnnouncementError] = useState("");

  const purchasedCourse = Array.isArray(user?.purchasedCourses)
    ? user.purchasedCourses.find((c) => Number(c.courseId) === Number(courseId))
    : null;
  const isPurchased = Boolean(purchasedCourse);
  const isStaff = ["admin", "superadmin"].includes(user?.role);
  const canViewAnnouncements = isPurchased || isStaff;

  const loadAnnouncements = async (includeArchived = showArchivedAnnouncements) => {
    if (!canViewAnnouncements || !courseId) return;
    try {
      setAnnouncementError("");
      const token = localStorage.getItem("token");
      const query = isStaff && includeArchived ? "?includeArchived=true" : "";
      const res = await fetch(
        `${API_BASE_URL}/api/notifications/courses/${courseId}/announcements${query}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) return;
      const data = await res.json();
      setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
      setAnnouncementUnreadCount(Number(data.unreadCount || 0));
    } catch (err) {
      console.error("Failed to load announcements:", err);
      setAnnouncementError("Could not load course announcements.");
    }
  };

  // fetch meta & learning (use API_BASE_URL)
  useEffect(() => {
    let cancelled = false;
    const fetchAll = async () => {
      setLoading(true);
      setError(null);
      setIsUnavailable(false);
      const token = localStorage.getItem("token");
      const savedIdsPromise = token
        ? fetchAllSavedCourseIds().catch(() => [])
        : Promise.resolve([]);

      try {
        const metaUrl = `${API_BASE_URL}/api/courses/${courseId}`;
        const learnUrl = `${API_BASE_URL}/api/courses/${courseId}/learning`;
        const [metaRes, learnRes, feedbackRes, savedIds] = await Promise.all([
          fetch(metaUrl),
          fetch(learnUrl, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }),
          getCourseFeedback(courseId).catch(() => null),
          savedIdsPromise,
        ]);
        if (!metaRes.ok) {
          const unavailableError = new Error(
            metaRes.status === 403
              ? "This course is currently unavailable."
              : metaRes.status === 404
                ? "Course not found or no longer available."
                : "Failed to fetch course meta",
          );
          unavailableError.isUnavailable = metaRes.status === 403 || metaRes.status === 404;
          throw unavailableError;
        }
        if (learnRes.status === 401) {
          throw new Error("Please login to access course content");
        }
        if (!learnRes.ok) {
          throw new Error("Failed to fetch course learning");
        }
        const meta = await metaRes.json();
        const learning = await learnRes.json();
        if (!cancelled) {
          setCourseMeta(meta || {});
          setLearningData(learning || {});
          setFeedbackStats(feedbackRes);
          setIsSaved(Array.isArray(savedIds) && savedIds.includes(String(courseId)));
          // init module open state
          const mods = Array.isArray(learning?.modules)
            ? learning.modules
            : Array.isArray(meta?.modules)
              ? meta.modules
              : [];
          const init = mods.reduce((acc, m, i) => {
            acc[m.id ?? `mod-${i}`] = i === 0;
            return acc;
          }, {});
          setOpenModules(init);
          const heroPath = safeGet(meta, "image", safeGet(learning, "course.logo", ""));
          const heroCandidates = buildImageCandidates(heroPath);
          heroCandidatesRef.current = heroCandidates;
          heroIndexRef.current = 0;
          setHeroSrc(heroCandidates[0] || "/AI_Tutor_New_UI/Course_Preview/thumbnail_img.png");
          const brandInstructorPaths = [
            "/AI_Tutor_New_UI/Course_Preview/Mascot.jpeg",
            "/brankkit/mascot.png",
            "/assets/mascot.png",
          ];
          const backendInstructorCandidates = buildImageCandidates(
            safeGet(meta, "instructorPhoto", ""),
          );
          instructorCandidatesRef.current = [
            ...brandInstructorPaths,
            ...backendInstructorCandidates,
            "/AI_Tutor_New_UI/Course_Preview/Mascot.jpeg",
          ];
          instructorIndexRef.current = 0;
          setInstructorSrc(
            instructorCandidatesRef.current[0] || "/AI_Tutor_New_UI/Course_Preview/Mascot.jpeg",
          );
          const brandTrustPaths = [
            "/AI_Tutor_New_UI/Course_Preview/US.png",
            "/brankkit/US.png",
            "/assets/US.png",
          ];
          trustCandidatesRef.current = [
            ...brandTrustPaths,
            "/AI_Tutor_New_UI/Course_Preview/US.png",
          ];
          trustIndexRef.current = 0;
          setTrustSrc(trustCandidatesRef.current[0] || "/AI_Tutor_New_UI/Course_Preview/US.png");
        }
      } catch (err) {
        const savedIds = await savedIdsPromise;
        if (!cancelled) {
          console.error(err);
          setIsSaved(Array.isArray(savedIds) && savedIds.includes(String(courseId)));
          setIsUnavailable(Boolean(err?.isUnavailable));
          setError(
            err?.isUnavailable ? err.message : "Failed to load course details. Try reloading.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchAll();
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  useEffect(() => {
    loadAnnouncements(showArchivedAnnouncements);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, canViewAnnouncements, showArchivedAnnouncements]);

  const handleSaveAnnouncement = async (e) => {
    e.preventDefault();
    const titleText = announcementForm.title.trim();
    const messageText = announcementForm.message.trim();
    if (!titleText || !messageText) {
      setAnnouncementError("Title and message are required.");
      return;
    }

    try {
      setIsSavingAnnouncement(true);
      setAnnouncementError("");
      const token = localStorage.getItem("token");
      const isEditing = Boolean(editingAnnouncementId);
      const url = isEditing
        ? `${API_BASE_URL}/api/notifications/courses/${courseId}/announcements/${editingAnnouncementId}`
        : `${API_BASE_URL}/api/notifications/courses/${courseId}/announcements`;

      const res = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: titleText, message: messageText }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Failed to save announcement");

      setAnnouncementForm({ title: "", message: "" });
      setEditingAnnouncementId(null);
      toast.success(isEditing ? "Announcement updated" : "Announcement published");
      await loadAnnouncements(showArchivedAnnouncements);
    } catch (err) {
      setAnnouncementError(err.message || "Failed to save announcement.");
    } finally {
      setIsSavingAnnouncement(false);
    }
  };

  const handleArchiveAnnouncement = async (announcementId) => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(
        `${API_BASE_URL}/api/notifications/courses/${courseId}/announcements/${announcementId}/archive`,
        { method: "PATCH", headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) throw new Error("Failed to archive announcement");
      toast.success("Announcement archived");
      await loadAnnouncements(showArchivedAnnouncements);
    } catch (err) {
      toast.error(err.message || "Could not archive announcement");
    }
  };

  const handleMarkAnnouncementRead = async (announcementId) => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(
        `${API_BASE_URL}/api/notifications/courses/${courseId}/announcements/${announcementId}/read`,
        { method: "PATCH", headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) throw new Error("Failed to mark announcement as read");
      const data = await res.json();
      setAnnouncements((prev) =>
        prev.map((a) =>
          a.id === announcementId ? { ...a, isRead: true, readAt: data.readAt } : a,
        ),
      );
      setAnnouncementUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      toast.error(err.message || "Could not mark as read");
    }
  };

  const handleToggleSave = async () => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (isSaving) return;

    try {
      setIsSaving(true);
      const result = isSaved
        ? await removeCourseFromWishlist(courseId)
        : await addCourseToWishlist(courseId);

      const nextSaved = result?.isSaved !== undefined ? Boolean(result.isSaved) : !isSaved;
      setIsSaved(nextSaved);
      toast.success(nextSaved ? "Course saved successfully" : "Course removed from saved courses");
    } catch (err) {
      console.error("Wishlist update failed:", err);
      toast.error(err?.message || "Could not update saved course. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };
  // image error handlers: cycle through candidates
  const handleHeroError = () => {
    const candidates = heroCandidatesRef.current || [];
    const nextIndex = heroIndexRef.current + 1;
    if (nextIndex < candidates.length) {
      heroIndexRef.current = nextIndex;
      setHeroSrc(candidates[nextIndex]);
    }
  };

  const handleInstructorError = (ev) => {
    const candidates = instructorCandidatesRef.current || [];
    const nextIndex = instructorIndexRef.current + 1;
    if (nextIndex < candidates.length) {
      instructorIndexRef.current = nextIndex;
      ev.currentTarget.src = candidates[nextIndex];
      setInstructorSrc(candidates[nextIndex]);
    }
  };

  const handleTrustError = (ev) => {
    const candidates = trustCandidatesRef.current || [];
    const nextIndex = trustIndexRef.current + 1;
    if (nextIndex < candidates.length) {
      trustIndexRef.current = nextIndex;
      ev.currentTarget.src = candidates[nextIndex];
      setTrustSrc(candidates[nextIndex]);
    }
  };

  const toggleModule = (id) => {
    setOpenModules((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      setAllExpanded(Object.keys(next).length > 0 && Object.keys(next).every((k) => next[k]));
      return next;
    });
  };

  const toggleAll = () => {
    setOpenModules((prev) => {
      const keys = Object.keys(prev);
      const next = keys.reduce((acc, k) => ((acc[k] = !allExpanded), acc), {});
      setAllExpanded(!allExpanded);
      return next;
    });
  };

  const openEnrollModal = () => {
    if (!user) {
      navigate("/login");
      return;
    }
    const title = safeGet(courseMeta, "title", safeGet(learningData, "course.title", "Course"));
    const img = heroSrc;
    const category = safeGet(courseMeta, "category", "");
    const level = safeGet(courseMeta, "level", "");
    const priceValue = safeGet(courseMeta, "priceValue", 0);
    setIdempotencyKey(crypto.randomUUID());
    setSelectedCourse({
      id: Number(courseId),
      title,
      image: img,
      category,
      level,
      priceValue,
    });
    setShowEnrollPopup(true);
  };

  const handlePayment = async () => {
    if (!selectedCourse || isPurchasing) return;
    const token = localStorage.getItem("token");
    const priceValue = Number(
      selectedCourse.priceValue ?? selectedCourse.price?.replace("₹", "") ?? 0,
    );
    if (priceValue === 0) {
      try {
        setIsPurchasing(true);
        const res = await fetch(`${API_BASE_URL}/api/users/purchase-course`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            courseId: selectedCourse.id,
            courseTitle: selectedCourse.title,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          if (data?.error?.code === "CONFLICT" || data?.message === "Already enrolled") {
            toast.success("Already enrolled!");
          } else {
            throw {
              response: { status: res.status, data },
              message: getErrorMessage(
                { response: { status: res.status, data } },
                "Enrollment failed",
              ),
            };
          }
        } else {
          toast.success("Course enrolled successfully!");
          window.dispatchEvent(new Event("refreshNotifications"));
        }

        await fetchUserProfile();
        navigate(`/learning/${selectedCourse.id}`);
      } catch (err) {
        console.error(err);
        toast.error(getErrorMessage(err, "Enrollment failed"));
      } finally {
        setIsPurchasing(false);
      }
      return;
    }

    try {
      setIsPurchasing(true);
      const res = await fetch(`${API_BASE_URL}/api/payment/create-checkout-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          course: {
            id: selectedCourse.id,
            title: selectedCourse.title,
            priceValue,
          },
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error("Payment failed");
      }
    } catch (err) {
      console.error(err);
      toast.error("Payment error");
      setIsPurchasing(false);
    }
  };

  const handleRazorpayPayment = async () => {
    if (!selectedCourse || isPurchasing || razorpayModalOpen.current) return;
    const token = localStorage.getItem("token");
    const priceValue = Number(selectedCourse.priceValue || 0);

    setIsPurchasing(true);

    const loaded = await loadRazorpayScript();
    if (!loaded || typeof window.Razorpay !== "function") {
      toast.error(
        "Razorpay is blocked (likely by an AdBlocker or Brave Shields). Please disable it to pay.",
      );
      setIsPurchasing(false);
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/payment/razorpay/create-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          course: {
            id: selectedCourse.id,
            title: selectedCourse.title,
            priceValue,
          },
          idempotencyKey,
        }),
      });
      const orderData = await res.json();

      if (!orderData.orderId) {
        throw new Error(orderData.error || "Failed to create order");
      }

      const courseSnapshot = {
        id: selectedCourse.id,
        title: selectedCourse.title,
      };

      const options = {
        key: import.meta.env.VITE_RAZORPAY_KEY_ID || "",
        amount: orderData.amount,
        currency: orderData.currency,
        name: "UpToSkills",
        description: courseSnapshot.title,
        order_id: orderData.orderId,
        handler: async function (response) {
          razorpayModalOpen.current = false;
          try {
            const verifyRes = await fetch(`${API_BASE_URL}/api/payment/razorpay/verify`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                courseId: courseSnapshot.id,
                courseTitle: courseSnapshot.title,
                userId: user?.id,
              }),
            });

            const verifyData = await verifyRes.json();
            if (verifyData.success) {
              toast.success("Payment successful!");
              window.dispatchEvent(new Event("refreshNotifications"));
              setShowEnrollPopup(false);
              setSelectedCourse(null);
              const rzpContainer = document.querySelector(".razorpay-container");
              if (rzpContainer) rzpContainer.remove();
              setTimeout(() => {
                navigate(`/learning/${courseSnapshot.id}`);
              }, 500);
            } else {
              throw new Error(verifyData.error || "Payment verification failed");
            }
          } catch (err) {
            console.error("Verification error:", err);
            toast.error(err.message || "Payment verification failed");
          } finally {
            setIsPurchasing(false);
          }
        },
        prefill: {
          name: user?.name || user?.firstName || "",
          email: user?.email || "",
          contact: user?.phone || "9999999999",
        },
        theme: { color: "#0f766e" },
        modal: {
          ondismiss: function () {
            razorpayModalOpen.current = false;
            setIsPurchasing(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", function (response) {
        razorpayModalOpen.current = false;
        console.error(
          `[Payment] FAILED | Code: ${response.error.code} | Reason: ${response.error.description} | OrderId: ${response.error.metadata?.order_id}`,
        );
        toast.error("Payment failed: " + response.error.description);
        setIsPurchasing(false);
      });

      razorpayModalOpen.current = true;
      rzp.open();
    } catch (err) {
      console.error(err);
      toast.error(err.message || "Payment error");
      setIsPurchasing(false);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Loading course..." />;
  }
  if (error || (!courseMeta && !learningData)) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
        <div
          role="alert"
          className="text-center p-8 max-w-md rounded-2xl border border-border bg-card shadow-sm"
        >
          <AlertTriangle className="h-10 w-10 text-amber-500 mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-2xl font-semibold text-main mb-2">
            {isUnavailable ? "Course Unavailable" : error || "Course not found"}
          </h2>
          <p className="text-sm text-muted">
            {isUnavailable
              ? error ||
                "This course may have been unpublished, deleted, or is no longer accessible."
              : "Please check the course ID or try again later."}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {isUnavailable && isSaved && (
              <button
                type="button"
                onClick={handleToggleSave}
                disabled={isSaving}
                className="rounded-xl border border-red-500/40 px-4 py-2 text-sm font-semibold text-red-500 hover:bg-red-500/10 disabled:opacity-50"
              >
                {isSaving ? "Removing..." : "Remove from Saved"}
              </button>
            )}
            <Link
              to="/saved-courses"
              className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-main hover:bg-canvas-alt"
            >
              Saved Courses
            </Link>
            <Link
              to="/courses"
              className="rounded-xl bg-[#3867D6] px-4 py-2 text-sm font-semibold text-white hover:bg-[#315BC0]"
            >
              Browse Courses
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // derive fields safely
  const title = safeGet(courseMeta, "title") || safeGet(learningData, "course.title") || "";
  if (!title) {
    console.error("❌ Course title missing!");
  }
  const subtitle = safeGet(learningData, "course.subtitle", safeGet(courseMeta, "subtitle", ""));
  const instructorName = safeGet(courseMeta, "instructor", "Instructor");
  const totalReviews = Number(
    feedbackStats?.totalReviews ?? safeGet(courseMeta, "totalReviews", 0),
  );
  const rawRating =
    totalReviews > 0 ? feedbackStats?.avgRating : safeGet(courseMeta, "rating", null);
  const hasRating = Number(rawRating) > 0;
  const rating = hasRating ? Number(rawRating).toFixed(1) : "No ratings";
  const reviewsLabel =
    totalReviews > 0
      ? `${totalReviews} ${totalReviews === 1 ? "review" : "reviews"}`
      : "No reviews yet";
  const students = safeGet(
    courseMeta,
    "students",
    `${safeGet(courseMeta, "studentsCount", 0)} students`,
  );
  const duration = safeGet(courseMeta, "duration", safeGet(courseMeta, "totalDuration", "15.5h"));
  const priceDisplay = safeGet(
    courseMeta,
    "price",
    safeGet(courseMeta, "priceValue", null) ? `₹${safeGet(courseMeta, "priceValue")}` : "₹0",
  );
  const priceOriginal = safeGet(courseMeta, "priceOriginal", safeGet(courseMeta, "price", "7000"));
  const courseGoals = safeGet(courseMeta, "whatYouWillLearn", []);
  const learningGoals = safeGet(learningData, "course.keyTakeaways", []);
  const whatYouWillLearn =
    Array.isArray(courseGoals) && courseGoals.length > 0
      ? courseGoals
      : Array.isArray(learningGoals)
        ? learningGoals
        : [];
  const modules = Array.isArray(safeGet(learningData, "modules", null))
    ? safeGet(learningData, "modules", [])
    : Array.isArray(safeGet(courseMeta, "modules", null))
      ? safeGet(courseMeta, "modules", [])
      : [];
  const features = Array.isArray(safeGet(courseMeta, "features", null))
    ? safeGet(courseMeta, "features", [])
    : [
        { text: "Lifetime access" },
        { text: "Access on mobile and desktop" },
        { text: "Certificate of completion" },
      ];
  const openLesson = (lessonId) => navigate(`/learning/${courseId}`, { state: { lessonId } });

  return (
    <div className="h-screen overflow-y-auto bg-canvas text-main">
      <Helmet>
        <title>{title ? `${title} | UptoSkills` : "Course | UptoSkills"}</title>
        <meta
          name="description"
          content={`Learn ${title} on UptoSkills. ${subtitle || "Enroll now and start learning today."}`}
        />
        <meta property="og:title" content={`${title} | UptoSkills`} />
        <meta property="og:description" content={`Learn ${title} on UptoSkills.`} />
        <meta property="og:image" content={heroSrc} />
        <meta property="og:type" content="website" />
      </Helmet>
      <Header />
      <main className="max-w-[1280px] mx-auto px-4 py-8 lg:py-16 mt-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* LEFT: details */}
          <div className="lg:col-span-8">
            <div className="bg-card rounded-xl p-6 lg:p-8 shadow-[0_10px_30px_rgba(15,23,42,0.03)]">
              <div className="flex flex-col gap-4">
                <div>
                  <div className="flex flex-wrap gap-2 mb-3">
                    <span className="text-sm font-medium text-[#FACC15]">Bestseller</span>
                    <span className="text-sm font-medium bg-[#22C55E] text-white px-3 py-1 rounded-full">
                      Beginner-Friendly
                    </span>
                    <span className="text-sm font-medium bg-[#3B82F6] text-white px-3 py-1 rounded-full">
                      AI-Generated Content
                    </span>
                  </div>
                  <h1 className="text-2xl lg:text-4xl font-bold text-main leading-tight">
                    {title}
                  </h1>
                  <p className="text-muted mt-2">{subtitle}</p>
                  <div className="flex items-center gap-3 mt-4">
                    <img
                      src={instructorSrc}
                      alt={instructorName}
                      className="w-12 h-12 rounded-full object-contain"
                      onError={handleInstructorError}
                    />
                    <div className="text-sm text-muted">
                      Created by <span className="text-primary font-medium">{instructorName}</span>
                      <div className="text-xs text-muted">
                        Last updated{" "}
                        {safeGet(courseMeta, "updatedAt", "—")
                          ? new Date(
                              safeGet(courseMeta, "updatedAt", Date.now()),
                            ).toLocaleDateString()
                          : "—"}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                  <div className="bg-card p-4 rounded-lg text-center shadow-sm">
                    <div className={hasRating ? "text-yellow-400" : "text-muted/40"}>
                      {hasRating ? "★★★★★" : "☆☆☆☆☆"}
                    </div>
                    <div
                      className={
                        hasRating ? "text-xl font-semibold" : "text-base font-semibold text-muted"
                      }
                    >
                      {rating}
                    </div>
                    <div className="text-xs text-muted">{reviewsLabel}</div>
                  </div>
                  <div className="bg-card p-4 rounded-lg text-center shadow-sm">
                    <div className="text-purple-400 font-semibold text-xl">{students}</div>
                    <div className="text-xs text-muted">Students enrolled</div>
                  </div>
                  <div className="bg-card p-4 rounded-lg text-center shadow-sm">
                    <div className="text-sky-400 font-semibold text-xl">{duration}</div>
                    <div className="text-xs text-muted">Total content</div>
                  </div>
                </div>
                <CourseLearningOutcomes
                  goals={whatYouWillLearn}
                  modules={modules}
                  completedLessons={purchasedCourse?.progress?.completedLessons}
                  onOpenLesson={isPurchased ? openLesson : undefined}
                />
                {/* Curriculum */}
                <div className="mt-6">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-lg font-semibold">Curriculum</h3>
                    <button
                      onClick={toggleAll}
                      className="text-sm text-muted bg-card border border-border px-3 py-1 rounded-lg hover:bg-canvas-alt"
                    >
                      {allExpanded ? "Collapse all" : "Expand all"}
                    </button>
                  </div>
                  <div className="space-y-3">
                    {modules.length === 0 ? (
                      <div className="text-sm text-muted">Curriculum details not available.</div>
                    ) : (
                      modules.map((mod, idx) => {
                        const id = safeGet(mod, "id", `mod-${idx}`);
                        const mt = safeGet(mod, "title", `Module ${idx + 1}`);
                        const lessons = Array.isArray(safeGet(mod, "lessons", []))
                          ? safeGet(mod, "lessons", [])
                          : [];
                        const isOpen = !!openModules[id];
                        return (
                          <div
                            key={id}
                            id={`course-module-${idx}`}
                            className="bg-card rounded-md border border-border p-4"
                          >
                            <button
                              onClick={() => toggleModule(id)}
                              className="w-full flex items-center justify-between text-left"
                              aria-expanded={isOpen}
                            >
                              <div>
                                <div className="text-sm font-medium text-main">{mt}</div>
                                <div className="text-xs text-muted">{lessons.length} lessons</div>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="text-xs text-muted">
                                  {lessons.reduce((acc, l) => {
                                    const m = (safeGet(l, "duration", "") || "").match(/\d+/);
                                    return acc + (m ? Number(m[0]) : 0);
                                  }, 0) > 0
                                    ? `${lessons.reduce((acc, l) => {
                                        const m = (safeGet(l, "duration", "") || "").match(/\d+/);
                                        return acc + (m ? Number(m[0]) : 0);
                                      }, 0)}m`
                                    : ""}
                                </div>
                                {isOpen ? (
                                  <ChevronUp className="w-5 h-5" />
                                ) : (
                                  <ChevronDown className="w-5 h-5" />
                                )}
                              </div>
                            </button>
                            {isOpen && (
                              <div className="mt-3 space-y-2">
                                {lessons.map((lesson) => {
                                  const lid = safeGet(
                                    lesson,
                                    "id",
                                    Math.random().toString(36).slice(2, 9),
                                  );
                                  const ltitle = safeGet(lesson, "title", "Lesson");
                                  const ltype = safeGet(lesson, "type", "");
                                  const lduration = safeGet(lesson, "duration", "");
                                  const ly = safeGet(lesson, "youtubeUrl", "");
                                  return (
                                    <div
                                      key={lid}
                                      className="flex items-center justify-between p-2 rounded-md hover:bg-canvas-alt"
                                    >
                                      <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-md bg-canvas-alt flex items-center justify-center">
                                          {ltype === "video" ? (
                                            <Play className="w-4 h-4" />
                                          ) : (
                                            <svg className="w-4 h-4" viewBox="0 0 24 24">
                                              <path
                                                d="M3 6h18v2H3zM3 11h18v2H3zM3 16h18v2H3z"
                                                fill="#6B7280"
                                              />
                                            </svg>
                                          )}
                                        </div>
                                        <div>
                                          <div className="text-sm font-medium text-main">
                                            {ltitle}
                                          </div>
                                          <div className="text-xs text-muted">
                                            {ltype}
                                            {ly ? " • video" : ""}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-3">
                                        <div className="text-xs text-muted">{lduration}</div>
                                        {ly && (
                                          <a
                                            href={ly}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-xs text-primary font-medium flex items-center gap-1"
                                          >
                                            <Play className="w-3 h-3" /> Play
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* long description */}
            <div className="mt-6 bg-card rounded-xl p-6 shadow-[0_8px_24px_rgba(15,23,42,0.03)]">
              <h3 className="text-lg font-semibold mb-3 text-main">Course description</h3>
              <div className="text-muted text-sm leading-relaxed">
                {safeGet(
                  learningData,
                  "course.subtitle",
                  safeGet(
                    courseMeta,
                    "longDescription",
                    safeGet(
                      courseMeta,
                      "description",
                      "Full course description pulled from backend.",
                    ),
                  ),
                )}
              </div>
            </div>

            {/* Course Announcements (#721) */}
            {canViewAnnouncements && (
              <section
                className="mt-6 bg-card rounded-xl p-6 shadow-[0_8px_24px_rgba(15,23,42,0.03)] border border-border"
                aria-labelledby="course-announcements-heading"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2">
                    <h3
                      id="course-announcements-heading"
                      className="text-lg font-semibold text-main"
                    >
                      Course Announcements
                    </h3>
                    {announcementUnreadCount > 0 && (
                      <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-xs font-semibold text-teal-500">
                        {announcementUnreadCount} unread
                      </span>
                    )}
                  </div>
                  {isStaff && (
                    <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showArchivedAnnouncements}
                        onChange={(e) => setShowArchivedAnnouncements(e.target.checked)}
                      />
                      Show archived
                    </label>
                  )}
                </div>

                {isStaff && (
                  <form
                    onSubmit={handleSaveAnnouncement}
                    className="mb-5 space-y-3 rounded-lg border border-border p-4"
                  >
                    <input
                      type="text"
                      placeholder="Announcement title"
                      value={announcementForm.title}
                      onChange={(e) =>
                        setAnnouncementForm((prev) => ({ ...prev, title: e.target.value }))
                      }
                      className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-main"
                    />
                    <textarea
                      rows={3}
                      placeholder="Share an update with enrolled learners..."
                      value={announcementForm.message}
                      onChange={(e) =>
                        setAnnouncementForm((prev) => ({ ...prev, message: e.target.value }))
                      }
                      className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-main"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isSavingAnnouncement}
                        className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        {isSavingAnnouncement
                          ? "Saving..."
                          : editingAnnouncementId
                            ? "Update announcement"
                            : "Publish announcement"}
                      </button>
                      {editingAnnouncementId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAnnouncementId(null);
                            setAnnouncementForm({ title: "", message: "" });
                          }}
                          className="rounded-lg border border-border px-3 py-2 text-sm text-muted"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>
                )}

                {announcementError && (
                  <p role="alert" className="mb-3 text-sm text-red-500">
                    {announcementError}
                  </p>
                )}

                {announcements.length === 0 ? (
                  <p className="text-sm text-muted">No announcements posted for this course yet.</p>
                ) : (
                  <div className="space-y-3">
                    {announcements.map((item) => (
                      <article
                        key={item.id}
                        className={`rounded-lg border p-4 ${
                          item.status === "archived"
                            ? "border-border/60 opacity-70"
                            : !item.isRead
                              ? "border-teal-500/50 bg-teal-500/5"
                              : "border-border"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-semibold text-main">{item.title}</h4>
                              {item.status === "archived" ? (
                                <span className="rounded-full bg-slate-500/20 px-2 py-0.5 text-[10px] font-medium text-muted">
                                  Archived
                                </span>
                              ) : !item.isRead ? (
                                <span className="rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-semibold text-teal-500">
                                  Unread
                                </span>
                              ) : (
                                <span className="text-[10px] text-muted">Read</span>
                              )}
                            </div>
                            <p className="mt-1 text-sm text-muted whitespace-pre-line">
                              {item.message}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {item.status === "active" && !item.isRead && (
                              <button
                                type="button"
                                onClick={() => handleMarkAnnouncementRead(item.id)}
                                className="rounded-md border border-teal-500/40 px-2.5 py-1 text-xs font-medium text-teal-500 hover:bg-teal-500/10"
                              >
                                Mark as read
                              </button>
                            )}
                            {isStaff && item.status === "active" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAnnouncementId(item.id);
                                    setAnnouncementForm({
                                      title: item.title,
                                      message: item.message,
                                    });
                                  }}
                                  className="rounded-md border border-border px-2.5 py-1 text-xs text-muted hover:text-main"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleArchiveAnnouncement(item.id)}
                                  className="rounded-md border border-red-500/30 px-2.5 py-1 text-xs text-red-400 hover:bg-red-500/10"
                                >
                                  Archive
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Course Feedback & Ratings */}
            <CourseFeedback courseId={courseId} />
          </div>

          {/* RIGHT: image (top) then Buy Now (below) */}
          <div className="lg:col-span-4 flex flex-col items-stretch">
            <div className="bg-card rounded-xl overflow-hidden shadow-md mb-6">
              <img
                src={heroSrc}
                alt={title}
                className="w-full h-56 object-cover"
                onError={handleHeroError}
              />
            </div>
            <div className="bg-card rounded-xl p-6 shadow-[0_10px_30px_rgba(15,23,42,0.06)] mb-6 border border-border">
              <div className="text-center mb-4">
                <div className="text-sm text-muted mb-1">Lifetime access</div>
                <div className="text-3xl font-extrabold text-main mb-2">{priceDisplay}</div>
                <div className="text-sm text-muted line-through">₹{priceOriginal}</div>
              </div>
              {safeGet(courseMeta, "countdown", null) ? (
                <div className="bg-[#FFF7ED] text-[#B45309] text-center p-3 rounded-md mb-4">
                  Sale ends in: {safeGet(courseMeta, "countdown.hours", 0)}h{" "}
                  {safeGet(courseMeta, "countdown.minutes", 0)}m{" "}
                  {safeGet(courseMeta, "countdown.seconds", 0)}s
                </div>
              ) : null}
              {isPurchased ? (
                <button
                  onClick={() => navigate(`/learning/${courseId}`)}
                  className="w-full bg-green-600 text-white font-semibold py-3 rounded-lg mb-3 hover:opacity-95"
                >
                  Go to Course
                </button>
              ) : (
                <button
                  onClick={openEnrollModal}
                  disabled={isPurchasing}
                  className="w-full bg-primary text-white font-semibold py-3 rounded-lg mb-3 hover:opacity-95 disabled:opacity-50"
                >
                  {isPurchasing ? "Processing..." : "Buy Now"}
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleSave}
                disabled={isSaving}
                aria-pressed={isSaved}
                className="w-full border border-border text-main font-semibold py-3 rounded-lg mb-3 hover:bg-canvas-alt disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Bookmark className={`w-5 h-5 ${isSaved ? "fill-current" : ""}`} />
                {isSaving ? "Updating..." : isSaved ? "Remove from Saved" : "Save Course"}
              </button>
              <div className="mt-4 space-y-3 text-sm text-muted">
                {features.map((f, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <svg className="w-4 h-4 mt-1" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M5 13l4 4L19 7"
                        stroke="#10B981"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div>{typeof f === "string" ? f : f.text || JSON.stringify(f)}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-card rounded-xl p-4 shadow-[0_8px_24px_rgba(15,23,42,0.03)] text-sm text-muted border border-border">
              <div className="flex items-center gap-3">
                <img
                  src={trustSrc}
                  alt="trust"
                  className="w-10 h-10 object-contain"
                  onError={handleTrustError}
                />
                <div>
                  <div className="font-medium text-main">30-day refund</div>
                  <div className="text-xs text-muted">No questions asked</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {showEnrollPopup && selectedCourse && (
        <Modal
          open
          onClose={() => setShowEnrollPopup(false)}
          labelledBy="course-preview-enrollment-title"
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 ui-overlay-motion"
        >
          <div className="bg-card w-full max-w-md rounded-2xl p-6 pt-10 relative border border-border">
            <button
              aria-label="Close enrollment"
              onClick={() => setShowEnrollPopup(false)}
              className="absolute top-3 right-4 z-20 text-black text-lg font-bold"
            >
              <X size={20} />
            </button>
            <img
              src={selectedCourse.image}
              alt={selectedCourse.title}
              className="w-full h-40 object-cover rounded-xl mb-4"
            />
            <h2 id="course-preview-enrollment-title" className="text-xl font-bold text-main">
              {selectedCourse.title}
            </h2>
            <p className="text-sm text-muted mt-1">
              {selectedCourse.category} • {selectedCourse.level}
            </p>
            <div className="flex justify-between items-center mt-4">
              <span className="line-through text-muted">{selectedCourse.price}</span>
              <span className="text-lg font-bold text-green-600">{selectedCourse.price}</span>
            </div>
            {Number(selectedCourse.priceValue) > 0 ||
            (selectedCourse.price &&
              selectedCourse.price !== "Free" &&
              selectedCourse.price !== "₹0") ? (
              <div className="flex gap-3 mt-6">
                <button
                  onClick={handlePayment}
                  disabled={isPurchasing}
                  className="w-1/2 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50 transition-colors"
                >
                  {isPurchasing ? "Processing..." : "Pay with Stripe"}
                </button>
                <button
                  onClick={handleRazorpayPayment}
                  disabled={isPurchasing}
                  className="w-1/2 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-50 transition-colors"
                >
                  {isPurchasing ? "Processing..." : "Pay with Razorpay"}
                </button>
              </div>
            ) : (
              <button
                onClick={handlePayment}
                disabled={isPurchasing}
                className="w-full mt-6 py-3 rounded-xl bg-primary text-white font-semibold disabled:opacity-50"
              >
                {isPurchasing ? "Processing..." : "Confirm Enrollment"}
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
