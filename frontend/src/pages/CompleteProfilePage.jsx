import { apiFetch as fetch } from "../lib/api";
import { Helmet } from "react-helmet-async";
import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthLayout from "../components/auth/AuthLayout";
import LoadingSpinner from "../components/common/LoadingSpinner";
import { Eye, EyeOff, Check, X, Camera, User as UserIcon } from "lucide-react";
import toast from "react-hot-toast";
import { getErrorMessage } from "../lib/errorHandling.js";
import Preferences from "../components/Preferences";

/* ─── Reusable form input (consistent with Login/Signup) ─── */
const FormInput = ({
  id,
  label,
  type,
  placeholder,
  value,
  onChange,
  autoComplete,
  error,
  required = true,
}) => (
  <div className="mb-3">
    <label
      htmlFor={id}
      className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5"
    >
      {label}
    </label>
    <input
      type={type}
      id={id}
      autoComplete={autoComplete}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? `${id}-error` : undefined}
      className="w-full px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#00BEA5] focus:border-transparent transition-all dark:bg-[#0f172a] dark:border-gray-700 dark:text-white dark:placeholder-gray-500"
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      required={required}
    />
    {error && (
      <p id={`${id}-error`} role="alert" className="text-[10px] text-red-500 -mt-2 mb-2">
        {error}
      </p>
    )}
  </div>
);

/* ─── Password validation UI helper (same as SignUpPage) ─── */
const ValidationItem = ({ label, met }) => (
  <div className={`flex items-center gap-1 ${met ? "text-green-500" : "text-gray-400"}`}>
    {met ? <Check size={10} /> : <X size={10} />}
    <span className="text-[10px]">{label}</span>
  </div>
);

const CompleteProfilePage = () => {
  const { user, updateUser } = useAuth();
  return (
    <>
      <Helmet>
        <title>Complete Your Profile | UptoSkills</title>
      </Helmet>
      <ProfileSteps key={user?.id ?? "new"} user={user} updateUser={updateUser} />
    </>
  );
};

function loadProgress(key) {
  if (!key) return {};
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

const ProfileSteps = ({ user, updateUser }) => {
  const navigate = useNavigate();
  const key = user?.id == null ? null : `student-onboarding:${user.id}`;
  const [saved] = useState(() => loadProgress(key));
  const [onboardingStep, setOnboardingStep] = useState(() => {
    if (!user?.isProfileComplete) return 0;
    return [1, 2, 3, 4].includes(saved.step) ? saved.step : 1;
  });
  const [learningInterests, setLearningInterests] = useState(() =>
    Array.isArray(saved.interests)
      ? saved.interests.filter((item) => typeof item === "string")
      : [],
  );
  const [studyGoal, setStudyGoal] = useState(() =>
    typeof saved.goal === "string" ? saved.goal : "",
  );

  const persist = useCallback(
    (complete) => {
      if (!key) return;
      try {
        localStorage.setItem(
          key,
          JSON.stringify({
            step: onboardingStep,
            interests: learningInterests,
            goal: studyGoal,
            complete,
          }),
        );
      } catch {
        // Continue in memory when browser storage is unavailable.
      }
    },
    [key, onboardingStep, learningInterests, studyGoal],
  );

  useEffect(() => {
    if (user?.isProfileComplete && saved.complete === true) {
      navigate("/dashboard", { replace: true });
      return;
    }
    if (onboardingStep > 0) persist(false);
  }, [persist, onboardingStep, saved.complete, user?.isProfileComplete, navigate]);

  const isGoogleUser = user?.isGoogleUser || !!user?.googleId;

  // Dynamic visibility logic:
  // 1. New Google Users: Show all fields (Names, Password, Bio, Avatar) for verification
  // 2. New Email Users: Only show missing setup (Avatar, Bio) as they already set names/password
  // 3. Existing Users: Only show whatever is missing in the database
  const showNameFields =
    (isGoogleUser && user?.isNewUser) || !user?.firstName?.trim() || !user?.lastName?.trim();
  const showPasswordField = isGoogleUser && (user?.isNewUser || !user?.hasPassword);
  const showBioField = user?.isNewUser || !user?.bio?.trim();
  const showAvatarField = user?.isNewUser || !user?.avatar_url?.trim();

  /* ─── Form state ─── */
  //Lazy initialize form fields with existing user data (if any) to allow editing before submission
  const [firstName, setFirstName] = useState(() => user?.firstName || "");
  const [lastName, setLastName] = useState(() => user?.lastName || "");
  const [bio, setBio] = useState(() => user?.bio || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [avatar, setAvatar] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  // Pre-fill avatar preview with existing URL, or a DiceBear fallback for Google users without a photo
  const getInitialAvatar = () => {
    if (user?.avatar_url) return user.avatar_url;
    // Only use DiceBear initials for Google users
    if (isGoogleUser || user?.googleId || user?.isGoogleUser) {
      const seed = encodeURIComponent(
        `${firstName || user?.firstName || ""} ${lastName || user?.lastName || ""}`.trim() ||
          user?.name ||
          "User",
      );
      return `https://api.dicebear.com/8.x/initials/svg?seed=${seed}`;
    }
    return null;
  };

  const [avatarPreview, setAvatarPreview] = useState(() => getInitialAvatar());

  useEffect(() => {
    if (!avatar) return;

    const objectUrl = URL.createObjectURL(avatar);
    setAvatarPreview(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [avatar]);

  /* ─── Password requirements (Google users only) ─── */
  const passwordRequirements = {
    length: password.length >= 8,
    capital: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    symbol: /[!@#$%^&*(),.?":{}|<>]/.test(password),
  };
  const isPasswordValid = Object.values(passwordRequirements).every(Boolean);

  /* ─── Avatar selection handler ─── */
  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
      setErrors((prev) => ({
        ...prev,
        avatar: "Only JPEG, PNG, WebP, and GIF images are allowed",
      }));
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setErrors((prev) => ({ ...prev, avatar: "Image must be under 5MB" }));
      return;
    }

    setAvatar(file);
    setErrors((prev) => ({ ...prev, avatar: null }));
  };

  /* ─── Form validation ─── */
  const validate = () => {
    const newErrors = {};

    if (showNameFields) {
      if (!firstName.trim()) newErrors.firstName = "First name is required";
      if (!lastName.trim()) newErrors.lastName = "Last name is required";
    }

    if (showPasswordField) {
      if (!password) {
        newErrors.password = "Password is required";
      } else if (!isPasswordValid) {
        newErrors.password = "Please meet all password requirements";
      }
    }

    if (showBioField && !bio.trim()) {
      newErrors.bio = "Bio is required";
    }

    if (showAvatarField && !avatar && !avatarPreview) {
      newErrors.avatar = "Profile photo is required";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  /* ─── Form submission ─── */
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const token = localStorage.getItem("token");
      const formData = new FormData();

      // Dynamically include names + password if they were shown
      if (showNameFields) {
        formData.append("firstName", firstName.trim());
        formData.append("lastName", lastName.trim());
      }
      if (showPasswordField) {
        formData.append("password", password);
      }

      if (showBioField) {
        formData.append("bio", bio.trim());
      }

      if (showAvatarField && avatar) {
        formData.append("avatar", avatar);
      }

      const response = await fetch(
        `${import.meta.env.VITE_API_BASE_URL}/api/users/complete-profile`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw {
          response: { status: response.status, data },
          message: getErrorMessage(
            { response: { status: response.status, data } },
            "Failed to complete profile",
          ),
        };
      }

      // Update auth context with the new user data (preserves token)
      updateUser({
        ...data,
        isProfileComplete: true,
        token: token,
      });

      toast.success("Profile completed successfully! 🎉");
      setOnboardingStep(1);
    } catch (error) {
      toast.error(getErrorMessage(error, "Something went wrong"));
    } finally {
      setLoading(false);
    }
  };

  if (onboardingStep === 1) {
    return (
      <AuthLayout title="Learning Preferences" subtitle="Tell us how you prefer to learn.">
        <Preferences mode="embedded" onSuccess={() => setOnboardingStep(2)} />
      </AuthLayout>
    );
  }

  if (onboardingStep === 2) {
    const interests = [
      "Java",
      "Python",
      "AI/ML",
      "Web Development",
      "Data Structures & Algorithms",
    ];
    return (
      <AuthLayout title="Choose Your Interests" subtitle="Select the topics you want to learn.">
        <div className="space-y-4">
          {interests.map((interest) => (
            <label
              key={interest}
              className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={learningInterests.includes(interest)}
                onChange={(e) => {
                  setLearningInterests((previous) =>
                    e.target.checked
                      ? [...previous, interest]
                      : previous.filter((item) => item !== interest),
                  );
                }}
              />
              <span>{interest}</span>
            </label>
          ))}

          <button
            type="button"
            disabled={learningInterests.length === 0}
            onClick={() => setOnboardingStep(3)}
            className="w-full rounded-lg bg-blue-600 p-3 text-white disabled:opacity-50"
          >
            Continue
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (onboardingStep === 3) {
    const goals = [
      "Learn programming from basics",
      "Prepare for coding interviews",
      "Build real-world projects",
      "Improve DSA skills",
      "Prepare for placements",
    ];

    return (
      <AuthLayout title="Set Your Study Goal" subtitle="What do you want to achieve?">
        <div className="space-y-3">
          {goals.map((goal) => (
            <label
              key={goal}
              className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer"
            >
              <input
                type="radio"
                name="studyGoal"
                value={goal}
                checked={studyGoal === goal}
                onChange={(e) => setStudyGoal(e.target.value)}
              />
              <span>{goal}</span>
            </label>
          ))}

          <button
            type="button"
            onClick={() => setOnboardingStep(2)}
            className="w-full rounded-lg border p-3"
          >
            Back
          </button>

          <button
            type="button"
            onClick={() => setOnboardingStep(4)}
            disabled={!studyGoal}
            className="w-full rounded-lg bg-blue-600 p-3 text-white disabled:opacity-50"
          >
            Continue
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (onboardingStep === 4) {
    const finishOnboarding = () => {
      persist(true);
      toast.success("Onboarding completed successfully!");
      navigate("/dashboard", { replace: true });
    };

    return (
      <AuthLayout title="Welcome to AI Mentor!" subtitle="Here is a quick guide to get started.">
        <div className="space-y-4">
          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">1. Explore Dashboard</h3>
            <p className="text-sm text-gray-500">
              View your learning progress and important updates.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">2. Start Learning</h3>
            <p className="text-sm text-gray-500">
              Explore courses and learn topics based on your interests.
            </p>
          </div>

          <div className="rounded-lg border p-4">
            <h3 className="font-semibold">3. Track Your Progress</h3>
            <p className="text-sm text-gray-500">Monitor your learning activity and study goals.</p>
          </div>

          <button
            type="button"
            onClick={() => setOnboardingStep(3)}
            className="w-full rounded-lg border p-3"
          >
            Back
          </button>

          <button
            type="button"
            onClick={finishOnboarding}
            className="w-full rounded-lg bg-blue-600 p-3 text-white"
          >
            Go to Dashboard
          </button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Complete Your Profile"
      subtitle={
        isGoogleUser
          ? "Set up your account details to get started."
          : "Add a few more details to personalize your experience."
      }
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-3">
        {/* ─── Dynamic Field: Profile Picture ─── */}
        {showAvatarField && (
          <div className="flex flex-col items-center mb-2">
            <label
              htmlFor="avatar-upload"
              className="relative cursor-pointer group focus-within:ring-2"
            >
              <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center bg-gray-100 dark:bg-slate-800 transition-all group-hover:border-[#00BEA5] group-hover:shadow-lg group-hover:shadow-teal-500/20">
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt="Avatar preview"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      if (isGoogleUser || user?.googleId || user?.isGoogleUser) {
                        const seed = encodeURIComponent(
                          `${firstName || user?.firstName || ""} ${lastName || user?.lastName || ""}`.trim() ||
                            user?.name ||
                            "User",
                        );
                        e.target.src = `https://api.dicebear.com/8.x/initials/svg?seed=${seed}`;
                      } else {
                        setAvatarPreview(null);
                      }
                    }}
                  />
                ) : (
                  <UserIcon className="w-8 h-8 text-gray-400 dark:text-gray-500" />
                )}
              </div>

              {/* Camera overlay */}
              <div className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-gradient-to-r from-[#2186df] to-[#02ffbb] flex items-center justify-center shadow-md border-2 border-white dark:border-[#0f172a] group-hover:scale-110 transition-transform">
                <Camera className="w-3.5 h-3.5 text-white" />
              </div>
              <input
                id="avatar-upload"
                aria-label="Upload profile photo"
                aria-invalid={Boolean(errors.avatar)}
                aria-describedby={errors.avatar ? "avatar-error" : undefined}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarChange}
                className="sr-only"
              />
            </label>

            <input
              id="avatar-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleAvatarChange}
              className="hidden"
            />

            <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
              Click to upload photo
            </p>
            {errors.avatar && (
              <p role="alert" id="avatar-error" className="text-[10px] text-red-500 mt-0.5">
                {errors.avatar}
              </p>
            )}
          </div>
        )}

        {/* ─── Dynamic Field: First & Last Name ─── */}
        {showNameFields && (
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <FormInput
                label="First Name"
                id="complete-first-name"
                type="text"
                placeholder="John"
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                  setErrors((prev) => ({ ...prev, firstName: null }));
                }}
                autoComplete="given-name"
                error={errors.firstName}
              />
            </div>
            <div>
              <FormInput
                label="Last Name"
                id="complete-last-name"
                type="text"
                placeholder="Doe"
                value={lastName}
                onChange={(e) => {
                  setLastName(e.target.value);
                  setErrors((prev) => ({ ...prev, lastName: null }));
                }}
                autoComplete="family-name"
                error={errors.lastName}
              />
            </div>
          </div>
        )}

        {/* ─── Dynamic Field: Password ─── */}
        {showPasswordField && (
          <div className="mb-3 relative">
            <label
              htmlFor="complete-password"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              Create a Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                id="complete-password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.password) || (password.length > 0 && !isPasswordValid)}
                aria-describedby={
                  errors.password ? "complete-password-error" : "complete-password-hint"
                }
                className="w-full px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#00BEA5] focus:border-transparent transition-all dark:bg-[#0f172a] dark:border-gray-700 dark:text-white dark:placeholder-gray-500"
                placeholder="••••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrors((prev) => ({ ...prev, password: null }));
                }}
                minLength={8}
                required
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {/* Password checklist */}
            <div id="complete-password-hint" className="mt-2 grid grid-cols-2 gap-1">
              <ValidationItem label="8+ Characters" met={passwordRequirements.length} />
              <ValidationItem label="Uppercase" met={passwordRequirements.capital} />
              <ValidationItem label="Lowercase" met={passwordRequirements.lower} />
              <ValidationItem label="Number" met={passwordRequirements.number} />
              <ValidationItem label="Symbol" met={passwordRequirements.symbol} />
            </div>
            {errors.password && (
              <p
                id="complete-password-error"
                role="alert"
                className="text-[10px] text-red-500 mt-1"
              >
                {errors.password}
              </p>
            )}
          </div>
        )}

        {/* ─── Dynamic Field: Bio ─── */}
        {showBioField && (
          <div className="mb-3">
            <label
              htmlFor="complete-bio"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              Tell us about yourself
            </label>
            <textarea
              aria-invalid={Boolean(errors.bio)}
              aria-describedby={errors.bio ? "complete-bio-error" : undefined}
              id="complete-bio"
              className="w-full px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#00BEA5] focus:border-transparent transition-all resize-none dark:bg-[#0f172a] dark:border-gray-700 dark:text-white dark:placeholder-gray-500"
              placeholder="I'm a student passionate about AI and machine learning..."
              rows={3}
              maxLength={500}
              value={bio}
              onChange={(e) => {
                setBio(e.target.value);
                setErrors((prev) => ({ ...prev, bio: null }));
              }}
              required
            />
            <div className="flex justify-between mt-0.5">
              {errors.bio ? (
                <p id="complete-bio-error" role="alert" className="text-[10px] text-red-500">
                  {errors.bio}
                </p>
              ) : (
                <span />
              )}
              <span className="text-[10px] text-gray-400">{bio.length}/500</span>
            </div>
          </div>
        )}

        {/* ─── Submit button ─── */}
        <button
          type="submit"
          className="w-full py-2.5 rounded-lg bg-gradient-to-r from-[#2186df] to-[#02ffbb] text-white font-bold text-base shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 hover:-translate-y-0.5 transition-all duration-300 disabled:opacity-70 disabled:cursor-not-allowed"
          disabled={loading || (showPasswordField && !isPasswordValid)}
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <LoadingSpinner variant="compact" light label="Completing profile" />
              Saving...
            </span>
          ) : (
            "Complete Profile"
          )}
        </button>
      </form>
    </AuthLayout>
  );
};

export default CompleteProfilePage;
