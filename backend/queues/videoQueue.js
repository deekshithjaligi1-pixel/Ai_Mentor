import buildLogger, { requestIds } from "../utils/logger.js";
import { Queue, Worker } from "bullmq";
import dotenv from "dotenv";
import AIVideo from "../models/AIVideo.js";
import { getAIServiceHeaders } from "../../shared/server/ai-client.mjs";

dotenv.config();
const log = buildLogger("VIDEO_QUEUE");

const AI_SERVICE_URL = process.env.AI_SERVICE_URL;
const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: Number(process.env.REDIS_PORT || 6379),
};

let videoQueue;
let videoWorker;

export const processVideoJob = async (job) => {
  await AIVideo.update({ status: "processing" }, { where: { id: job.data.aiVideoId } });

  const { courseTitle, lessonTitle, celebrity, userPreferences, aiVideoId, requestId } = job.data;

  const response = await fetch(`${AI_SERVICE_URL}/generate`, {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: {
      "Content-Type": "application/json",
      ...(await getAIServiceHeaders(undefined, requestId)),
    },
    body: JSON.stringify({
      course: courseTitle,
      topic: lessonTitle,
      celebrity,
      preferences: userPreferences || null,
      language: job.data.language,
      voice_id: job.data.voice_id,
      speech_rate: job.data.speech_rate,
      speech_pitch: job.data.speech_pitch,
    }),
  });

  if (!response.ok) {
    throw new Error(`AI service request failed (${response.status})`);
  }

  const data = await response.json();
  if (typeof data.jobId !== "string" || !data.jobId.trim()) throw new Error("Missing AI job ID");
  await AIVideo.update(
    {
      jobId: String(data.jobId),
      transcriptName: data.text_file || null,
    },
    { where: { id: aiVideoId } },
  );
  return data;
};

const ensureVideoWorker = () => {
  if (videoWorker) return videoWorker;

  videoWorker = new Worker("video", processVideoJob, { connection });
  videoWorker.on("completed", (job) => {
    log.info({ jobId: job.id }, "Video job completed");
  });
  videoWorker.on("failed", async (job, err) => {
    log.error({ jobId: job?.id, err }, "Video job failed");
    if (job?.data?.aiVideoId && job.attemptsMade >= (job.opts.attempts || 1)) {
      try {
        await AIVideo.update(
          { status: "failed", error: "Video generation failed" },
          { where: { id: job.data.aiVideoId } },
        );
      } catch (dbErr) {
        log.error({ jobId: job.id, err: dbErr }, "Failed to update video status");
      }
    }
  });
  return videoWorker;
};

let customVideoQueue;

export const setVideoQueue = (queue) => {
  customVideoQueue = queue;
};

export const getVideoQueue = () => {
  if (customVideoQueue) return customVideoQueue;

  videoQueue ??= new Queue("video", {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  });
  // A long-lived worker must not inherit the ID of the first request that starts it.
  requestIds.exit(ensureVideoWorker);
  return videoQueue;
};

export const closeVideoQueue = async () => {
  customVideoQueue = undefined;
  const resources = [videoWorker, videoQueue].filter(Boolean);
  videoWorker = undefined;
  videoQueue = undefined;
  await Promise.all(resources.map((resource) => resource.close()));
};
