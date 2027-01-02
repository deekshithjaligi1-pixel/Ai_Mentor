import { apiFetch as fetch } from "../lib/api";
import { useState, useRef, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Helmet } from "react-helmet-async";

import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getAIVideo, getAIVoices } from "../service/aiService";
import {
  AIGenerationError,
  classifyGenerationError,
  fetchTranscript,
  isAbortError,
  pollAIVideoStatus,
} from "../service/aiGeneration";
import VideoPlayer from "../components/video/VideoPlayer";
import AITranscript from "../components/video/AITranscript";
import LearningToolbar from "../components/learning/LearningToolbar";
import VoiceoverDialog from "../components/learning/VoiceoverDialog";
import LessonActions from "../components/learning/LessonActions";
import "../components/learning/learning-workspace.css";
import { buildCuesFromText, hasTranscriptText } from "../service/transcript";
import FlashcardStudy from "../components/learning/FlashcardStudy";
import { LearningWorkspaceSkeleton } from "../components/common/CourseContentSkeletons";
import CompletedCourseFeedback from "../components/common/CompletedCourseFeedback";
import { isEligibleForCompletedFeedback } from "../lib/courseFeedback";
import toast from "react-hot-toast";

import { ChevronRight, Home } from "lucide-react";

const TRANSCRIPT_PANEL_ID = "lesson-transcript-panel";

const DEFAULT_VOICE_SETTINGS = {
  language: "English",
  voice_id: "",
  speech_rate: "+0%",
  speech_pitch: "+0Hz",
};

const normalizeVoiceSettings = (settings) => ({
  language: settings?.language?.trim() || "English",
  voice_id: settings?.voice_id?.trim() || "",
  speech_rate: settings?.speech_rate?.trim() || "+0%",
  speech_pitch: settings?.speech_pitch?.trim() || "+0Hz",
});

const voiceSettingsEqual = (a, b) => {
  const na = normalizeVoiceSettings(a);
  const nb = normalizeVoiceSettings(b);
  return (
    na.language === nb.language &&
    na.voice_id === nb.voice_id &&
    na.speech_rate === nb.speech_rate &&
    na.speech_pitch === nb.speech_pitch
  );
};

export function QuizResultsView({ result, courseId, navigate, onRetry, retryLoading }) {
  const [filter, setFilter] = useState("all");
  const questions = Array.isArray(result?.questions) ? result.questions : [];

  const filteredQuestions = questions.filter((question) => {
    const correct = question.isCorrect ?? question.is_correct;
    if (filter === "correct") return correct === true;
    if (filter === "incorrect") return correct === false;
    return true;
  });

  const correctCount = result?.correctCount ?? result?.correct_count;
  const incorrectCount = result?.incorrectCount ?? result?.incorrect_count;

  return (
    <main className="min-h-screen p-4 sm:p-8">
      <section className="mx-auto max-w-4xl space-y-6">
        <h1 className="text-2xl font-bold" id="quiz-results-title">
          Quiz Results
        </h1>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {result?.score !== undefined && (
            <p className="rounded-lg border p-4">Score: {result.score}%</p>
          )}
          {correctCount !== undefined && (
            <p className="rounded-lg border p-4">Correct: {correctCount}</p>
          )}
          {incorrectCount !== undefined && (
            <p className="rounded-lg border p-4">Incorrect: {incorrectCount}</p>
          )}
        </div>

        {result?.completed !== undefined && (
          <p role="status">Status: {result.completed ? "Completed" : "Incomplete"}</p>
        )}

        <h2 className="text-xl font-semibold">Answer Review</h2>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter questions">
          {["all", "correct", "incorrect"].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className="rounded-lg border px-4 py-2"
            >
              {value === "all" ? "All" : value === "correct" ? "Correct" : "Incorrect"}
            </button>
          ))}
        </div>

        {filteredQuestions.length === 0 ? (
          <p>No questions available for this filter.</p>
        ) : (
          filteredQuestions.map((question, index) => (
            <article key={question.id ?? index} className="min-w-0 space-y-3 rounded-lg border p-4">
              <h3 className="break-words font-semibold">
                {question.question || `Question ${index + 1}`}
              </h3>
              <p className="break-words">
                Your answer:{" "}
                {question.userAnswer ??
                  question.user_answer ??
                  question.selectedAnswer ??
                  "Not available"}
              </p>
              <p className="break-words">
                Correct answer:{" "}
                {question.correctAnswer ??
                  question.correct_answer ??
                  (Array.isArray(question.options) && Number.isInteger(question.correct_index)
                    ? question.options[question.correct_index]
                    : "Not available")}
              </p>
              {question.explanation && (
                <p className="break-words">Explanation: {question.explanation}</p>
              )}
            </article>
          ))
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!onRetry || retryLoading}
            onClick={onRetry}
            className="rounded-lg border px-4 py-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {retryLoading ? "Generating Quiz..." : "Retry Quiz"}
          </button>
          <button
            type="button"
            onClick={() => navigate(`/course-preview/${courseId}`, { replace: true })}
            className="rounded-lg border px-4 py-2"
          >
            Return to Course
          </button>
        </div>
      </section>
    </main>
  );
}

export default function Learning() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { id: courseId } = useParams();
  const { user, updateUser } = useAuth();
  const [learningData, setLearningData] = useState(null);
  const [isCelebrityModalOpen, setIsCelebrityModalOpen] = useState(false);
  const [quizAttempt, setQuizAttempt] = useState(null);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [isQuizLoading, setIsQuizLoading] = useState(false);
  const [isQuizSubmitting, setIsQuizSubmitting] = useState(false);
  const [quizError, setQuizError] = useState("");
  const [courseAnnouncements, setCourseAnnouncements] = useState([]);
  const [unreadAnnouncements, setUnreadAnnouncements] = useState(0);
  // Captions state
  const [captions, setCaptions] = useState([]);
  const [activeCaption, setActiveCaption] = useState("");
  const celebrities = ["Salman Khan", "Modi ji", "SRK"];

  const celebrityVideoMap = {
    "Salman Khan": { video: "/videos/salman.mp4", vtt: "/videos/salman.vtt" },
    "Modi ji": { video: "/videos/modi.mp4", vtt: "/videos/modi.vtt" },
    SRK: { video: "/videos/srk.mp4", vtt: "/videos/srk.vtt" },
  };

  const [selectedCelebrity, setSelectedCelebrity] = useState(null);
  const [voiceSettings, setVoiceSettings] = useState(DEFAULT_VOICE_SETTINGS);
  const [ttsVoices, setTtsVoices] = useState(null);
  const [ttsVoicesLoading, setTtsVoicesLoading] = useState(false);
  const [ttsVoicesError, setTtsVoicesError] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isNavigating, setIsNavigating] = useState(false);
  const [aiVideoUrl, setAiVideoUrl] = useState(null);
  const [isAIVideoLoading, setIsAIVideoLoading] = useState(false);
  const [generationStage, setGenerationStage] = useState(null);
  const [isTranscriptFetching, setIsTranscriptFetching] = useState(false);
  const [transcriptError, setTranscriptError] = useState(null);
  const [generatedTextContent, setGeneratedTextContent] = useState("");
  const [aiGenerationError, setAiGenerationError] = useState(null);
  const [generationAttempt, setGenerationAttempt] = useState(0);
  const [isFlashcardStudyOpen, setIsFlashcardStudyOpen] = useState(false);
  const [isTranscriptOpen, setIsTranscriptOpen] = useState(false);
  const [isTranscriptDrawer, setIsTranscriptDrawer] = useState(false);
  const [isCompletingLesson, setIsCompletingLesson] = useState(false);
  const [completionError, setCompletionError] = useState("");
  const completingLessonRef = useRef(false);

  const transcriptToggleRef = useRef(null);
  const videoRef = useRef(null);
  const playerContainerRef = useRef(null);
  const videoCardRef = useRef(null);
  const transcriptContainerRef = useRef(null);
  const activeCaptionRef = useRef(null);
  const workspaceRef = useRef(null);
  const lastDrawerModeRef = useRef(null);
  const lastLessonIdRef = useRef(null);
  const lastCelebrityRef = useRef(null);
  const lastVoiceSettingsRef = useRef(DEFAULT_VOICE_SETTINGS);
  const hasRestoredProgressRef = useRef(false);
  const jumpToTimeRef = useRef(null);
  const lastSavedTimeRef = useRef(0);
  const generationRequestIdRef = useRef(0);
  const generationResumeRef = useRef(null);
  const playRequestedRef = useRef(false);
  const userRef = useRef(user);

  userRef.current = user;

  // Auto-scroll transcript
  useEffect(() => {
    if (activeCaptionRef.current && transcriptContainerRef.current) {
      const container = transcriptContainerRef.current;
      const activeElement = activeCaptionRef.current;
      const containerRect = container.getBoundingClientRect();
      const elementRect = activeElement.getBoundingClientRect();
      const elementTopRelative = elementRect.top - containerRect.top + container.scrollTop;
      const targetScrollTop =
        elementTopRelative - container.clientHeight / 2 + activeElement.clientHeight / 2;
      const containerTop = container.scrollTop;
      const containerBottom = containerTop + container.clientHeight;
      const elementTop = elementRect.top - containerRect.top + container.scrollTop;
      const elementBottom = elementTop + activeElement.clientHeight;
      if (elementTop < containerTop || elementBottom > containerBottom) {
        container.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
        });
      }
    }
  }, [currentTime]);

  // Fetch learning data
  useEffect(() => {
    const fetchLearningData = async () => {
      try {
        const token = localStorage.getItem("token");
        const response = await fetch(`/api/courses/${courseId}/learning`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const courseData = await response.json();
          setLearningData(courseData);

          const findFullLesson = (id) =>
            courseData.modules.flatMap((m) => m.lessons).find((l) => l.id === id);

          const userProgress = user?.purchasedCourses?.find(
            (course) => course.courseId === parseInt(courseId),
          )?.progress;

          let initialLesson = null;

          if (location?.state?.lessonId) {
            initialLesson = findFullLesson(location.state.lessonId);
          }
          if (!initialLesson && userProgress?.currentLesson?.lessonId) {
            initialLesson = findFullLesson(userProgress.currentLesson.lessonId);
          }
          if (!initialLesson) {
            const defaultId =
              courseData.currentLesson?.id || courseData.modules?.[0]?.lessons?.[0]?.id;
            initialLesson = findFullLesson(defaultId);
          }

          if (initialLesson) courseData.currentLesson = initialLesson;
          setLearningData(courseData);

          if (userProgress && initialLesson) {
            if (!hasRestoredProgressRef.current) {
              hasRestoredProgressRef.current = true;
              const savedData = userProgress.lessonData?.[initialLesson.id];
              if (savedData?.generatedTextContent) {
                setGeneratedTextContent(savedData.generatedTextContent);
                if (savedData.aiVideoUrl) setAiVideoUrl(savedData.aiVideoUrl);
                if (savedData.celebrity) {
                  setSelectedCelebrity(savedData.celebrity);
                  lastCelebrityRef.current = savedData.celebrity;
                }
                if (savedData.voiceSettings) {
                  const restoredVoice = normalizeVoiceSettings(savedData.voiceSettings);
                  setVoiceSettings(restoredVoice);
                  lastVoiceSettingsRef.current = restoredVoice;
                }
              }
              if (savedData?.watchHistory?.currentTime) {
                jumpToTimeRef.current = savedData.watchHistory.currentTime;
              }
              setLearningData((prev) => ({ ...prev, currentLesson: initialLesson }));
            }
          }
        } else {
          setLearningData(null);
        }
      } catch (error) {
        console.error("Failed to fetch learning data:", error);
        setLearningData(null);
      }
    };
    fetchLearningData();
    // The initial restore intentionally runs only when the course changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  // Reset restore flag on course change
  const openedAIVoiceoverRef = useRef(false);
  useEffect(() => {
    hasRestoredProgressRef.current = false;
    openedAIVoiceoverRef.current = false;
  }, [courseId]);

  // Dashboard "Generate AI Lesson" banner: open the existing celebrity modal
  // once, after the learning data has loaded.
  useEffect(() => {
    if (!learningData || openedAIVoiceoverRef.current) return;
    if (!location.state?.openAIVoiceover) return;
    openedAIVoiceoverRef.current = true;
    setIsCelebrityModalOpen(true);
    // Drop the flag from history state while preserving all other router state and query params.
    const { openAIVoiceover: _discard, ...restState } = location.state || {};
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: Object.keys(restState).length > 0 ? restState : undefined,
    });
  }, [learningData, location, navigate]);

  // Captions useEffect
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const generateFromText = (d) => {
      const cues = buildCuesFromText(generatedTextContent, d);
      if (!cues.length) return false;
      setCaptions(cues);
      return true;
    };

    const loadVTT = async () => {
      const vttPath = selectedCelebrity ? celebrityVideoMap[selectedCelebrity]?.vtt : null;
      if (!vttPath) {
        setCaptions([]);
        return;
      }
      try {
        const res = await fetch(vttPath);
        if (!res.ok) {
          setCaptions([]);
          return;
        }
        const text = await res.text();
        const blocks = text.replace(/\r\n/g, "\n").split(/\n\n+/).slice(1);
        const toSeconds = (s) => {
          const parts = s.split(":");
          if (parts.length === 3) {
            const [hh, mm, rest] = parts;
            const [ss, ms] = rest.split(".");
            return (
              parseInt(hh) * 3600 +
              parseInt(mm) * 60 +
              parseInt(ss) +
              parseFloat("0." + (ms || "0"))
            );
          } else {
            const [mm, rest] = parts;
            const [ss, ms] = rest.split(".");
            return parseInt(mm) * 60 + parseInt(ss) + parseFloat("0." + (ms || "0"));
          }
        };
        const cues = blocks
          .map((block) => {
            const lines = block
              .split("\n")
              .map((l) => l.trim())
              .filter(Boolean);
            if (lines.length < 2) return null;
            const match = lines[0].match(
              /(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})/,
            );
            if (!match) return null;
            return {
              start: toSeconds(match[1]),
              end: toSeconds(match[2]),
              text: lines.slice(1).join(" "),
            };
          })
          .filter(Boolean);
        setCaptions(cues);
      } catch {
        setCaptions([]);
      }
    };

    const tryGenerate = () => {
      const d = video.duration;
      if (!isFinite(d) || d <= 0) return false;
      return generateFromText(d);
    };

    if (generatedTextContent) {
      if (tryGenerate()) return;
      const handler = () => {
        generateFromText(video.duration);
      };
      video.addEventListener("loadedmetadata", handler, { once: true });
      return () => video.removeEventListener("loadedmetadata", handler);
    }

    setCaptions([]);
    setActiveCaption("");
    if (video.duration && isFinite(video.duration) && video.duration > 0) {
      loadVTT();
    } else {
      const handler = () => {
        loadVTT();
      };
      video.addEventListener("loadedmetadata", handler, { once: true });
      return () => video.removeEventListener("loadedmetadata", handler);
    }
    // celebrityVideoMap is a static lookup recreated during render; selected values drive this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCelebrity, generatedTextContent, learningData?.currentLesson?.id]);

  const loadTtsVoices = useCallback(async ({ signal } = {}) => {
    setTtsVoicesLoading(true);
    setTtsVoicesError(null);
    try {
      const voices = await getAIVoices({ signal });
      if (!signal?.aborted) setTtsVoices(voices);
    } catch (error) {
      if (!isAbortError(error) && !signal?.aborted) {
        setTtsVoicesError(error?.message || "Failed to load voices");
      }
    } finally {
      if (!signal?.aborted) setTtsVoicesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isCelebrityModalOpen || ttsVoices !== null || ttsVoicesError) return;
    const controller = new AbortController();
    void loadTtsVoices({ signal: controller.signal });
    return () => controller.abort();
  }, [isCelebrityModalOpen, ttsVoices, ttsVoicesError, loadTtsVoices]);

  const handleRetryGeneration = () => {
    generationResumeRef.current = aiGenerationError?.details?.jobId
      ? {
          jobId: aiGenerationError.details.jobId,
          lessonId: learningData?.currentLesson?.id,
          voice: selectedCelebrity,
          voiceSettings: normalizeVoiceSettings(voiceSettings),
        }
      : null;
    lastLessonIdRef.current = null;
    lastCelebrityRef.current = null;
    lastVoiceSettingsRef.current = null;
    setAiGenerationError(null);
    setGenerationAttempt((attempt) => attempt + 1);
  };

  // Load video on lesson/celebrity change
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !learningData?.currentLesson) return;

    if (!selectedCelebrity) {
      // No generation flow for this selection. A cancelled flow no longer clears
      // the loading flag itself, and forgetting the celebrity lets re-selecting
      // the same one start a fresh generation.
      lastCelebrityRef.current = null;
      setIsAIVideoLoading(false);
      setIsTranscriptFetching(false);
      setTranscriptError(null);
      setAiGenerationError(null);
      setGenerationStage(null);
      return;
    }

    const lessonChanged = lastLessonIdRef.current !== learningData.currentLesson.id;
    const celebrityChanged = lastCelebrityRef.current !== selectedCelebrity;
    const voiceChanged = !voiceSettingsEqual(lastVoiceSettingsRef.current, voiceSettings);
    if (!lessonChanged && !celebrityChanged && !voiceChanged && v.src) return;

    const requestId = ++generationRequestIdRef.current;
    lastLessonIdRef.current = learningData.currentLesson.id;
    lastCelebrityRef.current = selectedCelebrity;
    lastVoiceSettingsRef.current = normalizeVoiceSettings(voiceSettings);

    // One controller per generation flow. The cleanup below aborts it when the
    // lesson/celebrity changes or the page unmounts, which cancels the pending
    // poll delay and any in-flight generate/status/transcript request.
    const controller = new AbortController();
    const { signal } = controller;
    const isStale = () => signal.aborted || requestId !== generationRequestIdRef.current;
    let finished = false;

    const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

    // Loads the transcript; resolves to false when this flow went stale.
    const loadTranscript = async (transcriptName) => {
      if (isStale()) return null;
      setIsTranscriptFetching(true);
      try {
        const transcript = await fetchTranscript(
          transcriptName,
          (name, { signal: requestSignal }) =>
            fetch(`/api/ai/transcript/${name}`, { headers: authHeaders(), signal: requestSignal }),
          { signal },
        );
        if (isStale()) return false;
        setGeneratedTextContent(transcript);
        return transcript;
      } catch (error) {
        if (isStale() || isAbortError(error)) return false;
        setTranscriptError(t("learning.no_transcript"));
        console.error("Transcript loading failed:", error);
      } finally {
        if (!isStale()) setIsTranscriptFetching(false);
      }
      return null;
    };

    const publishVideo = (result) => {
      if (isStale()) return;
      finished = true;
      setAiVideoUrl(result.videoUrl);
      setIsAIVideoLoading(false);
      setIsPlaying(true);
      playRequestedRef.current = false;
      const persist = async () => {
        const transcript = result.transcriptName
          ? await loadTranscript(result.transcriptName)
          : null;
        if (isStale()) return;
        await saveLessonData(learningData.currentLesson.id, {
          generatedTextContent: typeof transcript === "string" ? transcript : "",
          aiVideoUrl: result.videoUrl,
          celebrity: selectedCelebrity,
          voiceSettings: normalizeVoiceSettings(voiceSettings),
        });
      };
      void persist();
    };
    const loadVideo = async () => {
      setCaptions([]);
      setActiveCaption("");
      setAiGenerationError(null);
      setGenerationStage(null);
      setGeneratedTextContent("");
      setAiVideoUrl(null);
      setIsPlaying(false);
      setIsAIVideoLoading(true);
      setIsTranscriptFetching(false);
      setTranscriptError(null);

      const savedData = userRef.current?.purchasedCourses?.find(
        (c) => c.courseId === parseInt(courseId),
      )?.progress?.lessonData?.[learningData.currentLesson.id];
      const hasSavedMatchingContent =
        savedData?.celebrity === selectedCelebrity &&
        voiceSettingsEqual(savedData?.voiceSettings, voiceSettings) &&
        savedData?.aiVideoUrl;

      if (hasSavedMatchingContent) {
        finished = true;
        setGeneratedTextContent(savedData.generatedTextContent);
        setAiVideoUrl(savedData.aiVideoUrl);
        setIsAIVideoLoading(false);
        if (playRequestedRef.current) setIsPlaying(true);
        playRequestedRef.current = false;
        return;
      }

      try {
        const normalizedVoice = normalizeVoiceSettings(voiceSettings);
        const payload = {
          courseId: parseInt(courseId),
          lessonId: learningData.currentLesson.id,
          celebrity: selectedCelebrity.split(" ")[0].toLowerCase(),
          ...(normalizedVoice.language !== "English" || normalizedVoice.voice_id
            ? { language: normalizedVoice.language }
            : {}),
          ...(normalizedVoice.voice_id ? { voice_id: normalizedVoice.voice_id } : {}),
          ...(normalizedVoice.speech_rate !== "+0%"
            ? { speech_rate: normalizedVoice.speech_rate }
            : {}),
          ...(normalizedVoice.speech_pitch !== "+0Hz"
            ? { speech_pitch: normalizedVoice.speech_pitch }
            : {}),
        };
        const resume = generationResumeRef.current;
        generationResumeRef.current = null;
        const data =
          resume &&
          resume.lessonId === learningData.currentLesson.id &&
          resume.voice === selectedCelebrity &&
          voiceSettingsEqual(resume.voiceSettings, voiceSettings)
            ? { jobId: resume.jobId }
            : await getAIVideo(payload, { signal });
        if (isStale()) return;

        if (data?.cached && data?.videoUrl) {
          publishVideo(data);
          return;
        }

        if (!data?.jobId) {
          throw new AIGenerationError("invalid_response", "The AI service returned no job ID.", {
            retryable: true,
          });
        }

        const result = await pollAIVideoStatus({
          jobId: data.jobId,
          signal,
          onProgress: ({ stage }) => {
            if (!isStale()) setGenerationStage(stage);
          },
          fetchStatus: (jobId, { signal: requestSignal }) =>
            fetch(`/api/ai/status/${jobId}`, { headers: authHeaders(), signal: requestSignal }),
        });

        if (isStale()) return;
        publishVideo(result);
      } catch (error) {
        // Cancelled flows (navigation, lesson/celebrity switch) are expected: stay silent.
        if (isStale() || isAbortError(error)) return;
        const generationError = classifyGenerationError(error);
        setAiGenerationError({
          type: generationError.type,
          message: generationError.message,
          retryable: generationError.retryable,
          details: generationError.details,
        });
        const fallbackMessage = "Couldn't generate the AI lesson. Please try again.";
        toast.error(
          error instanceof TypeError ? fallbackMessage : generationError.message || fallbackMessage,
          {
            id: "ai-video-error",
          },
        );
        console.error("AI video generation failed:", {
          type: generationError.type,
          message: generationError.message,
          details: generationError.details,
        });
      } finally {
        finished = true;
        // Only the latest flow may touch the loading flag.
        if (!isStale()) setIsAIVideoLoading(false);
      }
    };

    loadVideo();
    return () => {
      generationRequestIdRef.current += 1;
      // A flow cut short never produced a result, so let the next run start fresh.
      if (!finished) {
        lastLessonIdRef.current = null;
        lastCelebrityRef.current = null;
        lastVoiceSettingsRef.current = null;
      }
      controller.abort();
    };
    // This generation transaction is keyed by primitive identifiers; adding helper identities would restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    courseId,
    generationAttempt,
    learningData?.currentLesson?.id,
    selectedCelebrity,
    voiceSettings.language,
    voiceSettings.voice_id,
    voiceSettings.speech_rate,
    voiceSettings.speech_pitch,
  ]);

  // Fullscreen change handler
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFull = !!(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      );
      setIsFullscreen(isFull);
    };

    const events = [
      "fullscreenchange",
      "webkitfullscreenchange",
      "mozfullscreenchange",
      "MSFullscreenChange",
    ];
    events.forEach((event) => document.addEventListener(event, handleFullscreenChange));

    const video = videoRef.current;
    if (video) {
      video.addEventListener("webkitbeginfullscreen", () => setIsFullscreen(true));
      video.addEventListener("webkitendfullscreen", () => setIsFullscreen(false));
      const handleLoadedMetadata = () => {
        if (jumpToTimeRef.current !== null && jumpToTimeRef.current > 0) {
          const isAlmostFinished = jumpToTimeRef.current >= video.duration - 5;
          if (!isAlmostFinished) {
            video.currentTime = jumpToTimeRef.current;
            setCurrentTime(jumpToTimeRef.current);
          }
          jumpToTimeRef.current = null;
        }
      };
      video.addEventListener("loadedmetadata", handleLoadedMetadata);
      return () => video.removeEventListener("loadedmetadata", handleLoadedMetadata);
    }

    return () => {
      events.forEach((event) => document.removeEventListener(event, handleFullscreenChange));
    };
  }, [videoRef]);

  // ─── Derived values (needed before functions) ───
  const { modules, currentLesson } = learningData || {};
  const allLessons = (modules || []).flatMap((module) => module.lessons || []);
  const currentLessonIndex = allLessons.findIndex((lesson) => lesson.id === currentLesson?.id);
  const currentCourseProgress = user?.purchasedCourses?.find(
    (course) => Number(course.courseId) === Number(courseId),
  )?.progress;
  const isCurrentLessonCompleted = currentCourseProgress?.completedLessons?.some(
    (completedLesson) => String(completedLesson.lessonId) === String(currentLesson?.id),
  );
  const isStaffUser = ["admin", "superadmin"].includes(user?.role);
  const isEnrolledLearner = Boolean(
    user?.purchasedCourses?.some((course) => Number(course.courseId) === Number(courseId)),
  );

  useEffect(() => {
    if (!courseId || (!isEnrolledLearner && !isStaffUser)) return;
    let cancelled = false;

    const loadCourseAnnouncements = async () => {
      try {
        const res = await fetch(`/api/notifications/courses/${courseId}/announcements`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setCourseAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
          setUnreadAnnouncements(Number(data.unreadCount || 0));
        }
      } catch {
        // Non-blocking: learning player should continue working normally
      }
    };

    loadCourseAnnouncements();
    return () => {
      cancelled = true;
    };
  }, [courseId, isEnrolledLearner, isStaffUser]);

  // Helper functions
  const handleMarkAnnouncementRead = async (announcementId) => {
    try {
      const res = await fetch(
        `/api/notifications/courses/${courseId}/announcements/${announcementId}/read`,
        { method: "PATCH" },
      );
      if (!res.ok) return;
      const data = await res.json();
      setCourseAnnouncements((prev) =>
        prev.map((item) =>
          item.id === announcementId ? { ...item, isRead: true, readAt: data.readAt } : item,
        ),
      );
      setUnreadAnnouncements((prev) => Math.max(0, prev - 1));
    } catch {
      toast.error("Could not mark announcement as read.");
    }
  };

  const startQuiz = async (lessonId = currentLesson?.id) => {
    if (!lessonId) {
      setQuizError("No lesson is selected.");
      return;
    }

    setIsQuizLoading(true);
    setQuizError("");

    try {
      const response = await fetch("/api/quiz/generate", {
        method: "POST",
        body: JSON.stringify({
          courseId: Number(courseId),
          lessonId: Number(lessonId),
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error?.message || "Unable to generate quiz.");
      }

      if (!data?.attemptId || !Array.isArray(data.questions) || !data.questions.length) {
        throw new Error("The quiz service returned an invalid response.");
      }

      setQuizAttempt(data);
      setQuizAnswers({});
      return true;
    } catch (error) {
      setQuizError(error.message || "Unable to generate quiz.");
      return false;
    } finally {
      setIsQuizLoading(false);
    }
  };

  const submitQuiz = async () => {
    if (!quizAttempt?.attemptId || !Array.isArray(quizAttempt.questions)) {
      return;
    }

    setIsQuizSubmitting(true);
    setQuizError("");

    try {
      const answers = quizAttempt.questions.map((_, index) =>
        Number.isInteger(quizAnswers[index]) ? quizAnswers[index] : null,
      );

      const response = await fetch(`/api/quiz/${quizAttempt.attemptId}/submit`, {
        method: "POST",
        body: JSON.stringify({ answers }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error?.message || "Unable to submit quiz.");
      }

      navigate(`/learning/${courseId}`, {
        replace: true,
        state: { quizResult: data },
      });
    } catch (error) {
      setQuizError(error.message || "Unable to submit quiz.");
    } finally {
      setIsQuizSubmitting(false);
    }
  };

  const retryQuiz = async () => {
    const previousResult = location.state?.quizResult;
    if (!previousResult?.lessonId) return;

    const lessonId = previousResult.lessonId;

    const targetLesson = (learningData?.modules || [])
      .flatMap((module) => module.lessons || [])
      .find((lesson) => Number(lesson.id) === Number(lessonId));

    if (targetLesson) {
      setLearningData((previous) => ({
        ...previous,
        currentLesson: targetLesson,
      }));
    }

    const started = await startQuiz(lessonId);

    if (started) {
      navigate(`/learning/${courseId}`, {
        replace: true,
        state: { lessonId },
      });
    }
  };

  const saveLessonData = async (lessonId, data) => {
    try {
      const token = localStorage.getItem("token");
      const mod = modules.find((m) => m.lessons?.some((l) => l.id === currentLesson.id));
      const res = await fetch("/api/users/course-progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          courseId: parseInt(courseId),
          lessonData: { lessonId, data },
          currentLesson: {
            lessonId,
            moduleTitle: mod.title || "",
          },
          completedLesson: { lessonId },
        }),
      });
      if (res.ok) {
        const result = await res.json();
        if (updateUser && result.purchasedCourses)
          updateUser({ purchasedCourses: result.purchasedCourses });
      }
    } catch (error) {
      console.error("Error saving lesson data:", error);
    }
  };
  const handleMarkComplete = async () => {
    const lessonId = currentLesson?.id;
    if (!lessonId || isCurrentLessonCompleted || completingLessonRef.current) return;

    completingLessonRef.current = true;
    setIsCompletingLesson(true);
    setCompletionError("");

    try {
      const token = localStorage.getItem("token");
      const mod = (modules || []).find((m) => m.lessons?.some((l) => l.id === lessonId));
      const res = await fetch("/api/users/course-progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          courseId: parseInt(courseId),
          currentLesson: {
            lessonId,
            moduleTitle: mod?.title || "",
          },
          completedLesson: { lessonId },
        }),
      });

      if (!res || !res.ok) {
        throw new Error("Could not mark this lesson as complete. Please try again.");
      }

      const result = await res.json();
      if (updateUser && result?.purchasedCourses) {
        updateUser({ purchasedCourses: result.purchasedCourses });
      }
      toast.success("Lesson marked as complete!");
    } catch (error) {
      const message = error?.message || "Could not mark this lesson as complete. Please try again.";
      setCompletionError(message);
      toast.error(message);
    } finally {
      completingLessonRef.current = false;
      setIsCompletingLesson(false);
    }
  };

  const completeLesson = async (lessonId) => {
    const courseProgress = user?.purchasedCourses?.find(
      (course) => course.courseId === parseInt(courseId),
    )?.progress;
    const isAlreadyCompleted = courseProgress?.completedLessons?.some(
      (cl) => cl.lessonId === lessonId,
    );

    if (isAlreadyCompleted) {
      return;
    } else {
      toast.error("Please watch the video before continuing.");
    }
  };

  const handleLessonClick = (lesson) => {
    if (currentLesson?.id === lesson.id) return;
    setIsFlashcardStudyOpen(false);
    setCompletionError("");
    setGeneratedTextContent(null);
    setAiVideoUrl(null);
    setLearningData((prev) => ({ ...prev, currentLesson: lesson }));
    const savedData = user?.purchasedCourses?.find((c) => c.courseId === parseInt(courseId))
      ?.progress?.lessonData?.[lesson.id];
    jumpToTimeRef.current = savedData?.watchHistory?.currentTime || 0;
  };

  const handlePrevious = useCallback(() => {
    if (currentLessonIndex > 0) {
      handleLessonClick(allLessons[currentLessonIndex - 1]);
    }
    // Navigation callbacks intentionally follow the derived lesson index/list for this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLessonIndex, allLessons]);

  const handleNext = useCallback(async () => {
    if (currentLessonIndex >= allLessons.length - 1) return;
    setIsNavigating(true);
    if (currentLesson?.id) await completeLesson(currentLesson.id);
    handleLessonClick(allLessons[currentLessonIndex + 1]);
    setIsNavigating(false);
    // Navigation callbacks intentionally follow derived lesson data; helper identities are render-local.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLessonIndex, allLessons, currentLesson]);

  const togglePlay = useCallback(() => {
    if (!selectedCelebrity) {
      setIsCelebrityModalOpen(true);
      return;
    }
    if (isAIVideoLoading) return;
    if (!aiVideoUrl) {
      playRequestedRef.current = true;
      lastLessonIdRef.current = null;
      lastCelebrityRef.current = null;
      setGenerationAttempt((attempt) => attempt + 1);
      return;
    }
    setIsPlaying((playing) => !playing);
  }, [selectedCelebrity, isAIVideoLoading, aiVideoUrl]);

  const cancelGeneration = () => {
    playRequestedRef.current = false;
    setSelectedCelebrity(null);
    setIsPlaying(false);
    setAiVideoUrl(null);
    setGeneratedTextContent("");
    setCaptions([]);
    setActiveCaption("");
    setCurrentTime(0);
    setDuration(0);
    setProgress(0);
  };

  const toggleMute = useCallback(() => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
      if (!isMuted && volume === 0) {
        setVolume(0.5);
        videoRef.current.volume = 0.5;
      }
    }
  }, [isMuted, volume]);

  const toggleFullscreen = useCallback(() => {
    const container = playerContainerRef.current;
    if (!container) return;
    const isFull = !!(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
    );
    if (!isFull) {
      const req =
        container.requestFullscreen ||
        container.webkitRequestFullscreen ||
        container.mozRequestFullScreen ||
        container.msRequestFullscreen;
      if (req) req.call(container).catch(console.error);
    } else {
      const exit =
        document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.mozCancelFullScreen ||
        document.msExitFullscreen;
      if (exit) exit.call(document);
    }
  }, []);

  const handleVolumeChange = (e) => {
    const newVolume = parseFloat(e.target.value);
    setVolume(newVolume);
    if (videoRef.current) {
      videoRef.current.volume = newVolume;
      videoRef.current.muted = newVolume === 0;
      setIsMuted(newVolume === 0);
    }
  };

  const handleProgress = () => {
    if (videoRef.current) {
      const vidDuration = videoRef.current.duration;
      const vidCurrentTime = videoRef.current.currentTime;
      if (isFinite(vidDuration) && vidDuration > 0) setDuration(vidDuration);
      setCurrentTime(vidCurrentTime);
      const currentProgressPercent = vidDuration > 0 ? (vidCurrentTime / vidDuration) * 100 : 0;
      setProgress(currentProgressPercent);

      if (Math.abs(vidCurrentTime - lastSavedTimeRef.current) >= 5) {
        lastSavedTimeRef.current = vidCurrentTime;
        if (
          learningData?.currentLesson &&
          isFinite(vidDuration) &&
          vidDuration > 0 &&
          !isNaN(currentProgressPercent)
        ) {
          const formatDurationString = (secs) => {
            const m = Math.floor(secs / 60);
            const s = Math.floor(secs % 60);
            return `${m}:${s < 10 ? "0" : ""}${s}`;
          };
          const safeProgress = Math.max(0, Math.min(100, currentProgressPercent));
          saveLessonData(learningData.currentLesson.id, {
            watchHistory: {
              currentTime: vidCurrentTime,
              duration: vidDuration,
              progressPercent: safeProgress,
              lastWatched: new Date().toISOString(),
              title: learningData.currentLesson.title || "Lesson Video",
              thumbnail:
                "https://images.unsplash.com/photo-1611162617474-5b21e879e113?q=80&w=1000&auto=format&fit=crop",
              formattedDuration: formatDurationString(vidDuration),
              status: safeProgress >= 95 ? "completed" : "in-progress",
            },
          });
        }
      }

      if (captions.length > 0) {
        const cue = captions.find(
          (c, index) =>
            vidCurrentTime >= c.start &&
            (vidCurrentTime < c.end || (index === captions.length - 1 && vidCurrentTime === c.end)),
        );
        const targetText = cue ? cue.text : "";
        if (activeCaption !== targetText) setActiveCaption(targetText);
      }
    }
  };

  const handleTranscriptClick = (startTime) => {
    const v = videoRef.current;
    if (!v) return;
    const vidDuration = v.duration;
    v.currentTime = startTime;
    setCurrentTime(startTime);
    if (isFinite(vidDuration) && vidDuration > 0) setProgress((startTime / vidDuration) * 100);
    if (!isPlaying) {
      const p = v.play();
      if (p && typeof p.then === "function") {
        p.then(() => setIsPlaying(true)).catch(console.warn);
      } else {
        setIsPlaying(true);
      }
    }
  };

  const formatTime = (time) => {
    if (time === undefined || time === null || Object.is(time, NaN) || !isFinite(time))
      return "0:00";
    const minutes = Math.floor(Math.abs(time) / 60);
    const seconds = Math.floor(Math.abs(time) % 60);
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  // // Keyboard shortcuts - AFTER all functions are defined
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (
        event.target.isContentEditable ||
        event.target.closest?.("button, a, summary, input, textarea, select")
      )
        return;
      // The transcript has its own keyboard handling; don't also trigger player shortcuts there.
      if (event.target.closest?.("[data-shortcuts-ignore]")) return;
      if (isCelebrityModalOpen || isFlashcardStudyOpen) return;

      switch (event.key.toLowerCase()) {
        case " ":
        case "k":
          event.preventDefault();
          togglePlay();
          break;
        case "n":
          event.preventDefault();
          if (currentLessonIndex < allLessons.length - 1) handleNext();
          break;
        case "p":
          event.preventDefault();
          if (currentLessonIndex > 0) handlePrevious();
          break;
        case "m":
          event.preventDefault();
          toggleMute();
          break;
        case "f":
          event.preventDefault();
          toggleFullscreen();
          break;
        case "arrowright":
          event.preventDefault();
          if (videoRef.current) {
            videoRef.current.currentTime = Math.min(
              videoRef.current.currentTime + 10,
              videoRef.current.duration || 0,
            );
          }
          break;
        case "arrowleft":
          event.preventDefault();
          if (videoRef.current) {
            videoRef.current.currentTime = Math.max(videoRef.current.currentTime - 10, 0);
          }
          break;
        case "arrowup":
          event.preventDefault();
          if (videoRef.current) {
            const newVol = Math.min(volume + 0.1, 1);
            setVolume(newVol);
            videoRef.current.volume = newVol;
          }
          break;
        case "arrowdown":
          event.preventDefault();
          if (videoRef.current) {
            const newVol = Math.max(volume - 0.1, 0);
            setVolume(newVol);
            videoRef.current.volume = newVol;
          }
          break;
        default:
          break;
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    isCelebrityModalOpen,
    isFlashcardStudyOpen,
    togglePlay,
    handleNext,
    handlePrevious,
    toggleMute,
    toggleFullscreen,
    currentLessonIndex,
    allLessons,
    volume,
  ]);

  const progressHandler = useRef(handleProgress);
  useEffect(() => {
    progressHandler.current = handleProgress;
  });

  // Preserve playback position and state across tab visibility changes
  useEffect(() => {
    const lessonId = learningData?.currentLesson?.id;
    if (!lessonId) return undefined;
    const storageKey = `ai_mentor_playback_${courseId}_${lessonId}`;

    const handleVisibilityChange = () => {
      const video = videoRef.current;
      if (!video) return;
      if (document.hidden) {
        try {
          sessionStorage.setItem(
            storageKey,
            JSON.stringify({
              currentTime: video.currentTime || 0,
              wasPlaying: !video.paused && !video.ended,
            }),
          );
        } catch {
          // Ignore storage quota or private browsing errors
        }
      } else {
        try {
          const raw = sessionStorage.getItem(storageKey);
          if (!raw) return;
          const saved = JSON.parse(raw);
          if (
            typeof saved.currentTime === "number" &&
            saved.currentTime > 0 &&
            Math.abs(video.currentTime - saved.currentTime) > 0.5 &&
            isFinite(video.duration) &&
            saved.currentTime < video.duration
          ) {
            video.currentTime = saved.currentTime;
            progressHandler.current();
          }
          if (saved.wasPlaying && video.paused && !isCelebrityModalOpen && !isFlashcardStudyOpen) {
            setIsPlaying(true);
          }
        } catch {
          // Ignore malformed session data
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [courseId, learningData?.currentLesson?.id, isCelebrityModalOpen, isFlashcardStudyOpen]);

  // One measured workspace width controls both layout and Transcript mode.
  useEffect(() => {
    if (!learningData || !workspaceRef.current) return undefined;
    const update = (width) => {
      const narrow = width < 1080;
      setIsTranscriptDrawer(narrow);
      if (narrow && lastDrawerModeRef.current !== true) setIsTranscriptOpen(false);
      lastDrawerModeRef.current = narrow;
    };
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(([entry]) => update(entry.contentRect.width));
      observer.observe(workspaceRef.current);
      return () => observer.disconnect();
    }
    const media = window.matchMedia?.("(max-width: 1279px)");
    if (!media) return undefined;
    const sync = () => update(media.matches ? 800 : 1200);
    sync();
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
    // Observe when the loading screen is replaced by the workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!learningData]);

  // Match the desktop transcript height to the video card only.
  useEffect(() => {
    const card = videoCardRef.current;
    const workspace = workspaceRef.current;
    if (!card || !workspace || typeof ResizeObserver === "undefined") return undefined;
    const syncHeight = () => {
      const height = card.getBoundingClientRect().height;
      workspace.style.setProperty("--lw-video-card-height", `${Math.round(height)}px`);
    };
    const observer = new ResizeObserver(syncHeight);
    syncHeight();
    observer.observe(card);
    return () => {
      observer.disconnect();
      workspace.style.removeProperty("--lw-video-card-height");
    };
  }, [isTranscriptDrawer, currentLesson?.id, aiVideoUrl]);

  // Display submitted quiz results before the normal learning loading state.
  if (location.state?.quizResult) {
    return (
      <>
        <Helmet>
          <title>Quiz Results | UptoSkills</title>
        </Helmet>
        <QuizResultsView
          result={location.state.quizResult}
          courseId={courseId}
          navigate={navigate}
          onRetry={retryQuiz}
          retryLoading={isQuizLoading}
        />
      </>
    );
  }

  // Loading state
  if (!learningData) {
    return (
      <>
        <Helmet>
          <title>Learning | UptoSkills</title>
        </Helmet>
        <LearningWorkspaceSkeleton label={t("learning.loading")} />
      </>
    );
  }

  // The transcript is still loading while the video is generating, or while the saved script is
  // waiting for the video's duration to place its sentences.
  const isTranscriptLoading =
    isAIVideoLoading ||
    isTranscriptFetching ||
    (hasTranscriptText(generatedTextContent) && captions.length === 0);

  const closeTranscript = () => {
    setIsTranscriptOpen(false);
    transcriptToggleRef.current?.focus();
  };

  const currentModule = modules?.find((module) =>
    module.lessons?.some((lesson) => lesson.id === currentLesson?.id),
  );
  const completedCount = Math.min(
    currentCourseProgress?.completedLessons?.length || 0,
    allLessons.length,
  );
  const coursePercent = allLessons.length ? (completedCount / allLessons.length) * 100 : 0;
  const isCourseCompleted = isEligibleForCompletedFeedback({
    user,
    courseId,
    totalLessons: allLessons.length,
  });
  return (
    <>
      <Helmet>
        <title>
          {currentLesson?.title ? `${currentLesson.title} | UptoSkills` : "Learning | UptoSkills"}
        </title>
      </Helmet>
      <div className="lw-page">
        <div className="lw-inner" ref={workspaceRef}>
          <nav className="lw-breadcrumb" aria-label={t("learning.workspace.breadcrumb")}>
            <button type="button" aria-label={t("nav.dashboard")} onClick={() => navigate("/")}>
              <Home aria-hidden="true" />
            </button>
            <ChevronRight aria-hidden="true" />
            <button type="button" onClick={() => navigate("/courses")}>
              {t("learning.my_course")}
            </button>
            <ChevronRight aria-hidden="true" />
            <span>{currentModule?.title}</span>
          </nav>
          <header className="lw-heading">
            <span className="lw-eyebrow">
              {t("learning.workspace.lesson")} {Math.max(0, currentLessonIndex + 1)} /{" "}
              {allLessons.length}
            </span>
            <h1>{currentLesson?.title}</h1>
          </header>
          <LearningToolbar
            modules={modules}
            currentLesson={currentLesson}
            title={currentLesson?.title}
            moduleTitle={currentModule?.title}
            onLessonSelect={handleLessonClick}
            progress={coursePercent}
            completed={completedCount}
            total={allLessons.length}
            selectedVoice={selectedCelebrity}
            onVoiceOpen={() => setIsCelebrityModalOpen(true)}
            transcriptOpen={isTranscriptOpen}
            onTranscriptToggle={() => setIsTranscriptOpen((open) => !open)}
            transcriptRef={transcriptToggleRef}
            transcriptId={TRANSCRIPT_PANEL_ID}
          />
          <div className="lw-workspace" data-inspector={isTranscriptOpen && !isTranscriptDrawer}>
            <div className="lw-media-column">
              <div className="lw-video-card" ref={videoCardRef}>
                <VideoPlayer
                  title={currentLesson?.title}
                  moduleTitle={currentModule?.title}
                  aiVideoUrl={aiVideoUrl}
                  selectedCelebrity={selectedCelebrity}
                  activeCaption={activeCaption}
                  playerContainerRef={playerContainerRef}
                  videoRef={videoRef}
                  handleProgress={handleProgress}
                  isAIVideoLoading={isAIVideoLoading}
                  generationStage={generationStage}
                  isPlaying={isPlaying}
                  volume={volume}
                  isMuted={isMuted}
                  progress={progress}
                  isFullscreen={isFullscreen}
                  duration={duration}
                  currentTime={currentTime}
                  togglePlay={togglePlay}
                  handleVolumeChange={handleVolumeChange}
                  toggleMute={toggleMute}
                  toggleFullscreen={toggleFullscreen}
                  formatTime={formatTime}
                  onCancelGeneration={cancelGeneration}
                  onPlaybackChange={setIsPlaying}
                  generationError={aiGenerationError}
                  onRetryGeneration={handleRetryGeneration}
                  playbackBlocked={isCelebrityModalOpen || isFlashcardStudyOpen}
                />
              </div>

              <LessonActions
                index={currentLessonIndex}
                total={allLessons.length}
                onPrevious={handlePrevious}
                onNext={handleNext}
                navigating={isNavigating}
                showFlashcards={isCurrentLessonCompleted}
                flashcardsDisabled={!generatedTextContent?.trim() || isAIVideoLoading}
                onFlashcards={() => setIsFlashcardStudyOpen(true)}
                isCompleted={Boolean(isCurrentLessonCompleted)}
                isCompleting={isCompletingLesson}
                completionError={completionError}
                onMarkComplete={handleMarkComplete}
                nextLessonTitle={
                  currentLessonIndex >= 0 && currentLessonIndex < allLessons.length - 1
                    ? allLessons[currentLessonIndex + 1]?.title || ""
                    : ""
                }
                onBackToCourses={() => navigate("/courses")}
              />
              {isCourseCompleted && (
                <CompletedCourseFeedback
                  courseId={courseId}
                  courseTitle={learningData?.course?.title}
                  eligible={isCourseCompleted}
                />
              )}
              <section
                className="mt-6 space-y-4 rounded-xl border p-4 sm:p-6"
                aria-labelledby="lesson-quiz-heading"
              >
                <h2 id="lesson-quiz-heading" className="text-lg font-semibold">
                  Lesson Quiz
                </h2>

                {!quizAttempt && (
                  <button
                    type="button"
                    onClick={() => startQuiz()}
                    disabled={isQuizLoading || !currentLesson?.id}
                    className="rounded-lg border px-4 py-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isQuizLoading ? "Generating Quiz..." : "Take Quiz"}
                  </button>
                )}

                {quizError && (
                  <p role="alert" className="text-sm text-red-600">
                    {quizError}
                  </p>
                )}

                {quizAttempt && (
                  <div className="space-y-5">
                    {quizAttempt.questions.map((question, questionIndex) => (
                      <fieldset
                        key={`${quizAttempt.attemptId}-${questionIndex}`}
                        className="min-w-0 space-y-3 rounded-lg border p-4"
                      >
                        <legend className="max-w-full break-words px-2 font-medium">
                          {questionIndex + 1}. {question.question}
                        </legend>

                        {question.options.map((option, optionIndex) => (
                          <label
                            key={optionIndex}
                            className="flex min-w-0 cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-gray-50"
                          >
                            <input
                              type="radio"
                              name={`quiz-${quizAttempt.attemptId}-${questionIndex}`}
                              value={optionIndex}
                              checked={quizAnswers[questionIndex] === optionIndex}
                              onChange={() =>
                                setQuizAnswers((previous) => ({
                                  ...previous,
                                  [questionIndex]: optionIndex,
                                }))
                              }
                              disabled={isQuizSubmitting}
                              className="mt-1"
                            />
                            <span className="break-words">{option}</span>
                          </label>
                        ))}
                      </fieldset>
                    ))}

                    <button
                      type="button"
                      onClick={submitQuiz}
                      disabled={isQuizSubmitting}
                      className="rounded-lg border px-4 py-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isQuizSubmitting ? "Submitting..." : "Submit Quiz"}
                    </button>
                  </div>
                )}
              </section>
              {courseAnnouncements.length > 0 && (
                <section
                  className="mt-4 space-y-3 rounded-xl border p-4 sm:p-5"
                  aria-labelledby="learning-announcements-heading"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 id="learning-announcements-heading" className="text-base font-semibold">
                      Course Announcements
                    </h2>
                    {unreadAnnouncements > 0 && (
                      <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-xs font-semibold text-teal-500">
                        {unreadAnnouncements} unread
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {courseAnnouncements.map((item) => (
                      <div
                        key={item.id}
                        className={`flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 ${
                          !item.isRead ? "border-teal-500/50 bg-teal-500/5" : "border-border"
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium">{item.title}</span>
                            {!item.isRead && (
                              <span className="rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-semibold text-teal-500">
                                Unread
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs opacity-80">{item.message}</p>
                        </div>
                        {!item.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkAnnouncementRead(item.id)}
                            className="rounded-md border border-teal-500/40 px-2.5 py-1 text-xs font-medium text-teal-500 hover:bg-teal-500/10"
                          >
                            Mark as read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <details className="lw-shortcuts">
                <summary>{t("learning.workspace.shortcuts")}</summary>
                <div>
                  {[
                    ["Space / K", t("learning.workspace.play_pause")],
                    ["N", t("learning.next")],
                    ["P", t("learning.previous")],
                    ["M", t("learning.workspace.mute")],
                    ["F", t("learning.workspace.fullscreen")],
                  ].map(([key, label]) => (
                    <span key={key}>
                      <kbd>{key}</kbd>
                      {label}
                    </span>
                  ))}
                </div>
              </details>
            </div>
            <AITranscript
              id={TRANSCRIPT_PANEL_ID}
              isDrawer={isTranscriptDrawer}
              isOpen={isTranscriptOpen}
              isLoading={isTranscriptLoading}
              error={transcriptError}
              onClose={closeTranscript}
              captions={captions}
              currentTime={currentTime}
              activeCaptionRef={activeCaptionRef}
              containerRef={transcriptContainerRef}
              onTranscriptClick={handleTranscriptClick}
              formatTime={formatTime}
            />
          </div>
        </div>
        {isCelebrityModalOpen && (
          <VoiceoverDialog
            voices={celebrities}
            selected={selectedCelebrity}
            ttsVoices={ttsVoices || []}
            ttsVoicesLoading={ttsVoicesLoading}
            ttsVoicesError={ttsVoicesError}
            onRetryTtsVoices={() => void loadTtsVoices()}
            voiceSettings={voiceSettings}
            onApply={(voice, nextSettings) => {
              if (!celebrities.includes(voice)) return;
              const normalizedNext = normalizeVoiceSettings(nextSettings);
              const settingsChanged = !voiceSettingsEqual(voiceSettings, normalizedNext);
              playRequestedRef.current = true;
              if (voice === selectedCelebrity && !settingsChanged) {
                if (aiVideoUrl && !isAIVideoLoading) setIsPlaying(true);
                else if (!isAIVideoLoading) handleRetryGeneration();
              } else {
                if (settingsChanged) setVoiceSettings(normalizedNext);
                if (voice !== selectedCelebrity) setSelectedCelebrity(voice);
              }
            }}
            onClose={() => setIsCelebrityModalOpen(false)}
          />
        )}
        <FlashcardStudy
          open={isFlashcardStudyOpen}
          onClose={() => setIsFlashcardStudyOpen(false)}
          courseId={courseId}
          lessonId={currentLesson?.id}
          lessonTitle={currentLesson?.title}
          transcript={generatedTextContent}
        />
      </div>
    </>
  );
}
