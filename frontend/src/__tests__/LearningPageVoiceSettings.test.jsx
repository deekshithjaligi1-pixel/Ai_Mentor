import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import Learning from "../pages/LearningPage";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({ id: "1" }),
  useLocation: () => ({ pathname: "/learning/1", search: "", state: null }),
}));

vi.mock("react-hot-toast", () => ({
  default: { error: vi.fn(), success: vi.fn() },
}));

let mockUser = { purchasedCourses: [] };
const mockUpdateUser = vi.fn((patch) => {
  mockUser = { ...mockUser, ...patch };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: mockUser, updateUser: mockUpdateUser }),
}));
vi.mock("../components/video/AITranscript", () => ({ default: () => null }));

vi.mock("../components/video/VideoPlayer", () => ({
  default: ({ videoRef, aiVideoUrl, generationError, onRetryGeneration }) => (
    <div>
      {generationError && (
        <div role="alert">
          {generationError.message}
          <button onClick={onRetryGeneration}>Retry generation</button>
        </div>
      )}
      <video ref={videoRef} />
      <span data-testid="ai-url">{aiVideoUrl || ""}</span>
    </div>
  ),
}));

const COURSE = {
  id: 1,
  modules: [
    {
      id: "m1",
      title: "Module 1",
      lessons: [{ id: "l1", title: "Lesson One" }],
    },
  ],
};

const VOICES = [
  {
    voice_id: "en-US-GuyNeural",
    name: "Guy",
    gender: "Male",
    language: "English",
    accent: "US",
    description: "Natural",
  },
  {
    voice_id: "es-ES-AlvaroNeural",
    name: "Alvaro",
    gender: "Male",
    language: "Spanish",
    accent: "Spain",
    description: "Clear",
  },
];

const ok = (body) => ({ ok: true, status: 200, json: async () => body });

let calls;
let generateHandler;

const fakeFetch = (url, init = {}) => {
  url = url.replace(/^https?:\/\/[^/]+/, "");
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ url, body });

  if (url === "/api/courses/1/learning") {
    return Promise.resolve(ok(structuredClone(COURSE)));
  }
  if (url === "/api/ai/voices") {
    return Promise.resolve(ok({ voices: VOICES }));
  }
  if (url === "/api/ai/generate-video") {
    return Promise.resolve(generateHandler(body));
  }
  if (url.startsWith("/api/ai/status/")) {
    const jobId = url.split("/").pop();
    return Promise.resolve(
      ok({ status: "ready", cloudinary_url: `https://cdn.test/${jobId}.mp4` }),
    );
  }
  return Promise.resolve(ok({}));
};

const flush = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe("LearningPage voice settings integration", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    calls = [];
    mockUser = { purchasedCourses: [] };
    generateHandler = (body) =>
      ok({
        cached: true,
        videoUrl: `https://cdn.test/${body.celebrity}-${body.voice_id || "default"}.mp4`,
      });
    vi.stubGlobal("fetch", vi.fn(fakeFetch));
    vi.stubGlobal("localStorage", { getItem: () => "token-1", setItem: vi.fn() });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("loads voices from /api/ai/voices and sends selected voice settings in generate-video payload", async () => {
    render(<Learning />);
    await flush();

    fireEvent.click(screen.getByRole("button", { name: /learning\.select_ai_voiceover/ }));
    await flush();

    expect(calls.some((c) => c.url === "/api/ai/voices")).toBe(true);

    fireEvent.click(screen.getByRole("radio", { name: "SRK" }));
    fireEvent.change(screen.getByLabelText("learning.voice_settings.language"), {
      target: { value: "Spanish" },
    });
    fireEvent.change(screen.getByLabelText("learning.voice_settings.tts_voice"), {
      target: { value: "es-ES-AlvaroNeural" },
    });
    fireEvent.change(screen.getByLabelText("learning.voice_settings.speech_rate"), {
      target: { value: "+10%" },
    });
    fireEvent.change(screen.getByLabelText("learning.voice_settings.speech_pitch"), {
      target: { value: "-5Hz" },
    });
    fireEvent.click(screen.getByRole("button", { name: "learning.workspace.apply_voice" }));
    await flush();

    const genCall = calls.find((c) => c.url === "/api/ai/generate-video");
    expect(genCall.body).toEqual({
      courseId: 1,
      lessonId: "l1",
      celebrity: "srk",
      language: "Spanish",
      voice_id: "es-ES-AlvaroNeural",
      speech_rate: "+10%",
      speech_pitch: "-5Hz",
    });
  });

  it("omits optional voice settings when defaults are kept", async () => {
    render(<Learning />);
    await flush();

    fireEvent.click(screen.getByRole("button", { name: /learning\.select_ai_voiceover/ }));
    await flush();
    fireEvent.click(screen.getByRole("radio", { name: "SRK" }));
    fireEvent.click(screen.getByRole("button", { name: "learning.workspace.apply_voice" }));
    await flush();

    const genCall = calls.find((c) => c.url === "/api/ai/generate-video");
    expect(genCall.body).toEqual({
      courseId: 1,
      lessonId: "l1",
      celebrity: "srk",
    });
  });

  it("does not reuse saved video when voice settings differ", async () => {
    mockUser = {
      purchasedCourses: [
        {
          courseId: 1,
          progress: {
            lessonData: {
              l1: {
                celebrity: "SRK",
                aiVideoUrl: "https://cdn.test/saved-default.mp4",
                generatedTextContent: "saved transcript",
                voiceSettings: {
                  language: "English",
                  voice_id: "",
                  speech_rate: "+0%",
                  speech_pitch: "+0Hz",
                },
              },
            },
          },
        },
      ],
    };

    render(<Learning />);
    await flush();

    expect(screen.getByTestId("ai-url").textContent).toBe("https://cdn.test/saved-default.mp4");

    fireEvent.click(screen.getByRole("button", { name: /learning\.select_ai_voiceover/ }));
    await flush();
    fireEvent.change(screen.getByLabelText("learning.voice_settings.language"), {
      target: { value: "Spanish" },
    });
    fireEvent.change(screen.getByLabelText("learning.voice_settings.tts_voice"), {
      target: { value: "es-ES-AlvaroNeural" },
    });
    fireEvent.click(screen.getByRole("button", { name: "learning.workspace.apply_voice" }));
    await flush();

    const genCalls = calls.filter((c) => c.url === "/api/ai/generate-video");
    expect(genCalls).toHaveLength(1);
    expect(screen.getByTestId("ai-url").textContent).toBe(
      "https://cdn.test/srk-es-ES-AlvaroNeural.mp4",
    );
  });

  it("does not resume a failed job from a different voice configuration", async () => {
    let attempt = 0;
    generateHandler = (body) => {
      attempt += 1;
      return ok({ jobId: `job-${attempt}-${body.voice_id || "default"}` });
    };

    const statusFetch = vi.fn((url, init = {}) => {
      const cleanUrl = url.replace(/^https?:\/\/[^/]+/, "");
      if (cleanUrl === "/api/ai/status/job-1-default") {
        calls.push({ url: cleanUrl, body: null });
        return Promise.resolve(ok({ status: "failed", error: "transient" }));
      }
      return fakeFetch(url, init);
    });
    vi.stubGlobal("fetch", statusFetch);

    render(<Learning />);
    await flush();

    fireEvent.click(screen.getByRole("button", { name: /learning\.select_ai_voiceover/ }));
    await flush();
    fireEvent.click(screen.getByRole("radio", { name: "SRK" }));
    fireEvent.click(screen.getByRole("button", { name: "learning.workspace.apply_voice" }));
    await flush();

    expect(screen.getByRole("alert")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /learning\.select_ai_voiceover/ }));
    await flush();
    fireEvent.change(screen.getByLabelText("learning.voice_settings.tts_voice"), {
      target: { value: "en-US-GuyNeural" },
    });
    fireEvent.click(screen.getByRole("button", { name: "learning.workspace.apply_voice" }));
    await flush();

    const genCalls = calls.filter((c) => c.url === "/api/ai/generate-video");
    expect(genCalls).toHaveLength(2);
    expect(genCalls[1].body.voice_id).toBe("en-US-GuyNeural");
  });
});
