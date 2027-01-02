import "../../shared/server/prime-test-token.mjs";
import test from "node:test";
import assert from "node:assert/strict";
process.env.NODE_ENV = "test";
process.env.AI_SERVICE_URL = "http://ai.invalid";
process.env.AI_SERVICE_KEY = "fixture-key";
const { processVideoJob } = await import("../queues/videoQueue.js");
const { videoKey, localVideoUrl } = await import("../routes/aiRoutes.js");
const { generateVideoSchema } = await import("../schemas/aiSchema.js");
const { default: AIVideo } = await import("../models/AIVideo.js");
const data = {
  courseId: 1,
  lessonId: 2,
  celebrity: "Owl",
  aiVideoId: "database-id",
  courseTitle: "Math",
  lessonTitle: "Functions",
  requestId: "video-request-123",
};
const voice = { voice_id: "voice", speech_rate: "+10%", speech_pitch: "-2Hz" };

test("video variants preserve the default cache and separate changed settings", () => {
  assert.equal(videoKey(data).voiceKey, "");
  assert.deepEqual(videoKey({ ...data, speech_rate: "+0%" }), videoKey(data));
  assert.deepEqual(videoKey({ ...data, language: "English" }), videoKey(data));
  assert.deepEqual(videoKey({ ...data, language: "  english " }), videoKey(data));
  for (const [field, value] of Object.entries({ ...voice, language: "Spanish" }))
    assert.notEqual(videoKey({ ...data, [field]: value }).voiceKey, "");
  assert.notEqual(
    videoKey({ ...data, language: "Spanish" }).voiceKey,
    videoKey({ ...data, language: "French" }).voiceKey,
  );
  assert.notEqual(
    videoKey({ ...data, voice_id: "es-ES-AlvaroNeural", language: "Spanish" }).voiceKey,
    videoKey({ ...data, voice_id: "es-ES-AlvaroNeural", language: "English" }).voiceKey,
  );
  assert.equal(
    localVideoUrl({ id: "database-id", jobId: "python-id", courseId: 1 }),
    "/api/ai/video/1/database-id.mp4",
  );
});
test("worker forwards voice and internal authentication and persists provider ID", async (t) => {
  const update = t.mock.method(AIVideo, "update", async () => [1]);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "http://ai.invalid/generate");
    assert.equal(options.headers.Authorization, "Bearer fixture-token");
    assert.equal(options.headers["x-service-key"], "fixture-key");
    assert.equal(options.headers["X-Request-Id"], "video-request-123");
    assert.deepEqual(JSON.parse(options.body), {
      course: "Math",
      topic: "Functions",
      celebrity: "Owl",
      preferences: null,
      ...voice,
    });
    return Response.json({ jobId: "python-id", text_file: "lesson.txt" });
  });
  await processVideoJob({ data: { ...data, ...voice } });
  assert.deepEqual(update.mock.calls[1].arguments, [
    { jobId: "python-id", transcriptName: "lesson.txt" },
    { where: { id: "database-id" } },
  ]);
});
test("worker forwards language when provided and omits optional voice fields when absent", async (t) => {
  t.mock.method(AIVideo, "update", async () => [1]);
  const bodies = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    bodies.push(JSON.parse(options.body));
    return Response.json({ jobId: "python-id", text_file: "lesson.txt" });
  });

  await processVideoJob({
    data: { ...data, language: "Spanish", ...voice },
  });
  await processVideoJob({ data });

  assert.deepEqual(bodies[0], {
    course: "Math",
    topic: "Functions",
    celebrity: "Owl",
    preferences: null,
    language: "Spanish",
    ...voice,
  });
  assert.deepEqual(bodies[1], {
    course: "Math",
    topic: "Functions",
    celebrity: "Owl",
    preferences: null,
  });
});
test("generateVideoSchema validates language and voice settings while keeping them optional", () => {
  const minimal = generateVideoSchema.safeParse({
    courseId: 1,
    lessonId: 2,
    celebrity: "srk",
  });
  assert.equal(minimal.success, true);

  const full = generateVideoSchema.safeParse({
    courseId: 1,
    lessonId: 2,
    celebrity: "srk",
    language: "Spanish",
    voice_id: "es-ES-AlvaroNeural",
    speech_rate: "+10%",
    speech_pitch: "-5Hz",
  });
  assert.equal(full.success, true);
  assert.equal(full.data.language, "Spanish");

  const blankLang = generateVideoSchema.safeParse({
    courseId: 1,
    lessonId: 2,
    celebrity: "srk",
    language: "   ",
  });
  assert.equal(blankLang.success, false);

  const blankVoice = generateVideoSchema.safeParse({
    courseId: 1,
    lessonId: 2,
    celebrity: "srk",
    voice_id: "  ",
  });
  assert.equal(blankVoice.success, false);
});
