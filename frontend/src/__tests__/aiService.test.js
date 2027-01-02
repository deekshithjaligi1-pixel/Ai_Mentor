import { describe, it, expect, vi, afterEach } from "vitest";
import { getAIVideo, getAIVoices } from "../service/aiService";
import { isAbortError } from "../service/aiGeneration";

const json = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getAIVideo", () => {
  it("passes the abort signal through to fetch", async () => {
    const fetchMock = vi.fn(async () => json({ jobId: "j" }));
    vi.stubGlobal("fetch", fetchMock);
    const { signal } = new AbortController();

    await expect(getAIVideo({ lessonId: 1 }, { signal })).resolves.toEqual({ jobId: "j" });

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
  });

  it("keeps working without options", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ jobId: "j" })),
    );
    await expect(getAIVideo({})).resolves.toEqual({ jobId: "j" });
  });

  it("rethrows aborts instead of masking them as invalid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new DOMException("aborted", "AbortError");
        },
      })),
    );
    await expect(getAIVideo({})).rejects.toSatisfy(isAbortError);
  });

  it("still reports invalid JSON and server errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError("bad");
        },
      })),
    );
    await expect(getAIVideo({})).rejects.toThrow("Server returned empty or invalid JSON");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ message: "nope" }, false)),
    );
    await expect(getAIVideo({})).rejects.toThrow("temporarily unavailable");
  });
});

describe("generation submission reliability", () => {
  it("aborts an in-flight submission when its parent is cancelled", async () => {
    let child;
    vi.stubGlobal(
      "fetch",
      vi.fn((url, init) => {
        child = init.signal;
        return new Promise(() => {});
      }),
    );
    const parent = new AbortController();
    const promise = getAIVideo({}, { signal: parent.signal });
    parent.abort();
    await expect(promise).rejects.toSatisfy(isAbortError);
    expect(child.aborted).toBe(true);
  });
  it("times out a stuck submission once, without automatically posting again", async () => {
    const fetchMock = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getAIVideo({}, { timeoutMs: 10 })).rejects.toMatchObject({
      type: "request_timeout",
      details: { submissionUncertain: true },
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("times out a stuck submission response body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) })),
    );
    await expect(getAIVideo({}, { timeoutMs: 10 })).rejects.toMatchObject({
      type: "request_timeout",
    });
  });
  it("preserves expired authentication as a non-retryable error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 401 })),
    );
    await expect(getAIVideo({})).rejects.toMatchObject({
      type: "authentication",
      retryable: false,
    });
  });
  it("rejects cached responses with no playable URL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ cached: true, videoUrl: "" })),
    );
    await expect(getAIVideo({})).rejects.toMatchObject({ type: "invalid_response" });
  });
});

describe("getAIVoices", () => {
  it("fetches voices from /api/ai/voices with optional filters", async () => {
    const voices = [{ voice_id: "es-ES-AlvaroNeural", name: "Alvaro", language: "Spanish" }];
    const fetchMock = vi.fn(async () => json({ voices }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getAIVoices({ language: "Spanish" })).resolves.toEqual(voices);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/ai/voices?language=Spanish");
  });

  it("throws when the voices endpoint fails or returns invalid data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "fail" }, false)),
    );
    await expect(getAIVoices()).rejects.toThrow("Failed to fetch voices (500)");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ unexpected: true })),
    );
    await expect(getAIVoices()).rejects.toThrow("Invalid voice catalogue response");
  });
});
