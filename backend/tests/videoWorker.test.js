import "../../shared/server/prime-test-token.mjs";
import test from "node:test";
import assert from "node:assert/strict";
process.env.NODE_ENV = "test";
process.env.AI_SERVICE_URL = "http://ai.invalid";
process.env.AI_SERVICE_KEY = "fixture-key";
const { processVideoJob } = await import("../queues/videoQueue.js");
const { videoKey, localVideoUrl } = await import("../routes/aiRoutes.js");
const { default: AIVideo } = await import("../models/AIVideo.js");
const data = {
  courseId: 1,
  lessonId: 2,
  celebrity: "Owl",
  aiVideoId: "database-id",
  courseTitle: "Math",
  lessonTitle: "Functions",
};
const voice = { voice_id: "voice", speech_rate: "+10%", speech_pitch: "-2Hz" };

test("video variants preserve the default cache and separate changed settings", () => {
  assert.equal(videoKey(data).voiceKey, "");
  assert.deepEqual(videoKey({ ...data, speech_rate: "+0%" }), videoKey(data));
  for (const [field, value] of Object.entries(voice))
    assert.notEqual(videoKey({ ...data, [field]: value }).voiceKey, "");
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
