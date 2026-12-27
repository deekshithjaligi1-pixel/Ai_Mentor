// backend/utils/accountDataExport.js
import crypto from "crypto";
import fs from "fs";
import path from "path";
import User, { SAFE_USER_EXPORT_FIELDS } from "../models/User.js";
import {
  Preference,
  CalendarTask,
  CourseFeedback,
  FlashcardDeck,
} from "../models/modelAssociations.js";
import Notification from "../models/Notification.js";
import CommunityPost from "../models/CommunityPost.js";
import Payment from "../models/Payment.js";
import { AppError, BadRequestError, ForbiddenError, NotFoundError } from "./error.js";

export const EXPORT_SCHEMA_VERSION = "1.0";
export const DEFAULT_EXPORT_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const DEFAULT_EXPORT_RETENTION_MS = 24 * 60 * 60 * 1000; // 24 hours for metadata cleanup
export const DEFAULT_EXPORT_DIR = path.resolve("exports");

export const EXPORT_JOB_STATUS = Object.freeze({
  PENDING: "pending",
  PROCESSING: "processing",
  READY: "ready",
  FAILED: "failed",
  EXPIRED: "expired",
});

/**
 * Normalized lowercase alphanumeric key names that must never be serialized
 * into a learner account data export.
 */
export const SENSITIVE_EXPORT_KEYS = new Set([
  "password",
  "passwordhash",
  "passwordchangedat",
  "resetpasswordtoken",
  "resetpasswordexpires",
  "googleid",
  "token",
  "accesstoken",
  "refreshtoken",
  "idtoken",
  "sessiontoken",
  "csrftoken",
  "secret",
  "apikey",
  "privatekey",
  "stripesessionid",
  "stripepaymentintentid",
  "razorpayorderid",
  "razorpaypaymentid",
  "idempotencykey",
  "cachedresponse",
  "paymentcredentials",
  "cardnumber",
  "cvv",
  "cvc",
  "authorization",
  "cookie",
  "cookies",
  "jwt",
  "bearer",
]);

const normalizeKey = (key) =>
  String(key)
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();

export const sanitizeExportValue = (value, seen = new WeakSet()) => {
  if (value === null || value === undefined) {
    return value;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (typeof value !== "object") {
    return value;
  }

  if (seen.has(value)) {
    return undefined;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    const sanitizedItems = [];
    for (const item of value) {
      const cleaned = sanitizeExportValue(item, seen);
      if (cleaned !== undefined) {
        sanitizedItems.push(cleaned);
      }
    }
    return sanitizedItems;
  }

  const plainObject =
    typeof value.toJSON === "function" ? value.toJSON() : Object.fromEntries(Object.entries(value));

  const result = {};
  for (const [key, entryValue] of Object.entries(plainObject)) {
    if (SENSITIVE_EXPORT_KEYS.has(normalizeKey(key))) {
      continue;
    }
    const cleaned = sanitizeExportValue(entryValue, seen);
    if (cleaned !== undefined) {
      result[key] = cleaned;
    }
  }
  return result;
};

const isOwnedByUser = (record, authenticatedUserId) => {
  if (!record || typeof record !== "object") return false;
  const ownerId = record.userId ?? record.user_id ?? record.id;
  if (ownerId === undefined || ownerId === null) return false;
  return String(ownerId) === String(authenticatedUserId);
};

const pickSafeUserProfile = (user) => {
  if (typeof user.toSafeExportData === "function") {
    return user.toSafeExportData();
  }
  const profile = {};
  for (const field of SAFE_USER_EXPORT_FIELDS) {
    if (user[field] !== undefined) {
      profile[field] = user[field];
    }
  }
  return profile;
};

/**
 * Serializes only documented, non-sensitive data owned by the authenticated learner.
 */
export const serializeUserAccountData = ({
  user,
  preferences = null,
  calendarTasks = [],
  notifications = [],
  communityPosts = [],
  courseFeedbacks = [],
  flashcardDecks = [],
  payments = [],
  exportedAt = new Date(),
}) => {
  if (!user || !user.id) {
    throw new NotFoundError("User not found");
  }

  const ownerId = String(user.id);
  const rawUser = pickSafeUserProfile(user);
  const { purchasedCourses, analytics, settings, ...profileFields } = rawUser;

  const ownedPreferences =
    preferences && isOwnedByUser(preferences, ownerId)
      ? {
          explanation_type: preferences.explanation_type ?? null,
          learning_style: preferences.learning_style ?? null,
          teaching_pace: preferences.teaching_pace ?? null,
          example_type: preferences.example_type ?? null,
          focus_area: preferences.focus_area ?? null,
          createdAt: preferences.createdAt ?? null,
          updatedAt: preferences.updatedAt ?? null,
        }
      : null;

  const ownedCalendarTasks = (Array.isArray(calendarTasks) ? calendarTasks : [])
    .filter((task) => isOwnedByUser(task, ownerId))
    .map((task) => ({
      id: task.id,
      date: task.date,
      text: task.text,
      status: task.status,
      createdAt: task.createdAt ?? null,
      updatedAt: task.updatedAt ?? null,
    }));

  const ownedNotifications = (Array.isArray(notifications) ? notifications : [])
    .filter((item) => isOwnedByUser(item, ownerId))
    .map((item) => ({
      id: item.id,
      title: item.title,
      message: item.message,
      type: item.type,
      unread: Boolean(item.unread),
      metadata: item.metadata ?? null,
      createdAt: item.createdAt ?? null,
    }));

  // Omit raw likes/dislikes/replies arrays to avoid leaking other users' IDs or content.
  const ownedCommunityPosts = (Array.isArray(communityPosts) ? communityPosts : [])
    .filter((post) => isOwnedByUser(post, ownerId))
    .map((post) => ({
      id: post.id,
      type: post.type,
      courseId: post.courseId ?? null,
      courseName: post.courseName ?? null,
      category: post.category ?? null,
      content: post.content,
      likesCount: Array.isArray(post.likes) ? post.likes.length : 0,
      dislikesCount: Array.isArray(post.dislikes) ? post.dislikes.length : 0,
      repliesCount: Array.isArray(post.replies) ? post.replies.length : 0,
      createdAt: post.createdAt ?? null,
      updatedAt: post.updatedAt ?? null,
    }));

  const ownedCourseFeedbacks = (Array.isArray(courseFeedbacks) ? courseFeedbacks : [])
    .filter((feedback) => isOwnedByUser(feedback, ownerId))
    .map((feedback) => ({
      id: feedback.id,
      courseId: feedback.courseId,
      rating: feedback.rating,
      review: feedback.review ?? "",
      createdAt: feedback.createdAt ?? null,
      updatedAt: feedback.updatedAt ?? null,
    }));

  const ownedFlashcardDecks = (Array.isArray(flashcardDecks) ? flashcardDecks : [])
    .filter((deck) => isOwnedByUser(deck, ownerId))
    .map((deck) => ({
      id: deck.id,
      courseId: deck.courseId,
      lessonId: deck.lessonId,
      cards: Array.isArray(deck.cards) ? deck.cards : [],
      createdAt: deck.createdAt ?? null,
      updatedAt: deck.updatedAt ?? null,
    }));

  // Export safe purchase summary only; exclude gateway session/payment IDs and cached responses.
  const ownedPayments = (Array.isArray(payments) ? payments : [])
    .filter((payment) => isOwnedByUser(payment, ownerId))
    .map((payment) => ({
      id: payment.id,
      courseId: payment.courseId,
      courseTitle: payment.courseTitle,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      gateway: payment.gateway,
      createdAt: payment.createdAt ?? null,
    }));

  const payload = {
    exportMetadata: {
      schemaVersion: EXPORT_SCHEMA_VERSION,
      exportedAt: exportedAt instanceof Date ? exportedAt.toISOString() : String(exportedAt),
      userId: ownerId,
      includedSections: [
        "profile",
        "settings",
        "analytics",
        "courses",
        "preferences",
        "calendarTasks",
        "notifications",
        "communityPosts",
        "courseFeedbacks",
        "flashcardDecks",
        "payments",
      ],
    },
    profile: profileFields,
    settings: settings ?? {},
    analytics: analytics ?? {},
    courses: Array.isArray(purchasedCourses) ? purchasedCourses : [],
    preferences: ownedPreferences,
    calendarTasks: ownedCalendarTasks,
    notifications: ownedNotifications,
    communityPosts: ownedCommunityPosts,
    courseFeedbacks: ownedCourseFeedbacks,
    flashcardDecks: ownedFlashcardDecks,
    payments: ownedPayments,
  };

  return sanitizeExportValue(payload);
};

const defaultDataLoaders = {
  findUser: (userId) => User.findByPk(userId),
  findPreferences: (userId) => Preference.findOne({ where: { user_id: userId } }),
  findCalendarTasks: (userId) => CalendarTask.findAll({ where: { userId } }),
  findNotifications: (userId) => Notification.findAll({ where: { userId } }),
  findCommunityPosts: (userId) => CommunityPost.findAll({ where: { userId } }),
  findCourseFeedbacks: (userId) => CourseFeedback.findAll({ where: { userId } }),
  findFlashcardDecks: (userId) => FlashcardDeck.findAll({ where: { userId } }),
  findPayments: (userId) => Payment.findAll({ where: { userId } }),
};

const getSigningSecret = () => {
  const secret = process.env.EXPORT_SIGNING_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError(
      "Account data export signing is temporarily unavailable",
      500,
      "INTERNAL_SERVER_ERROR",
      [],
      "EXPORT_SIGNING_SECRET and JWT_SECRET are missing",
    );
  }
  return secret;
};

const signDownloadPayload = (jobId, userId, expiresAtMs, nonce) => {
  const secret = getSigningSecret();
  return crypto
    .createHmac("sha256", secret)
    .update(`${jobId}:${userId}:${expiresAtMs}:${nonce}`)
    .digest("hex");
};

export const createDownloadToken = ({ jobId, userId, expiresAt, nonce }) => {
  const expiresAtMs = typeof expiresAt === "number" ? expiresAt : new Date(expiresAt).getTime();
  const signature = signDownloadPayload(jobId, userId, expiresAtMs, nonce);
  return `${expiresAtMs}.${nonce}.${signature}`;
};

export const verifyDownloadToken = (token, { jobId, userId, now = Date.now() }) => {
  if (!token || typeof token !== "string") {
    return { valid: false, reason: "missing" };
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return { valid: false, reason: "malformed" };
  }

  const [expiresAtStr, nonce, providedSignature] = parts;
  const expiresAtMs = Number(expiresAtStr);
  if (!Number.isFinite(expiresAtMs) || !nonce || !/^[a-f0-9]+$/i.test(providedSignature)) {
    return { valid: false, reason: "malformed" };
  }

  const expectedSignature = signDownloadPayload(jobId, userId, expiresAtMs, nonce);
  const providedBuf = Buffer.from(providedSignature, "hex");
  const expectedBuf = Buffer.from(expectedSignature, "hex");

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { valid: false, reason: "invalid" };
  }

  const currentMs = typeof now === "number" ? now : now.getTime();
  if (currentMs > expiresAtMs) {
    return { valid: false, reason: "expired", expiresAtMs, nonce };
  }

  return { valid: true, expiresAtMs, nonce };
};

const safeUnlink = async (filePath, exportDir) => {
  if (!filePath) return;
  const resolvedDir = path.resolve(exportDir);
  const resolvedFile = path.resolve(filePath);
  if (!resolvedFile.startsWith(`${resolvedDir}${path.sep}`)) {
    return;
  }
  try {
    await fs.promises.unlink(resolvedFile);
  } catch (err) {
    if (err?.code !== "ENOENT") {
      console.error("Failed to remove export file:", err?.message || err);
    }
  }
};

export const createExportManager = ({
  exportDir = DEFAULT_EXPORT_DIR,
  ttlMs = DEFAULT_EXPORT_TTL_MS,
  retentionMs = DEFAULT_EXPORT_RETENTION_MS,
  loaders = {},
  nowFn = () => Date.now(),
} = {}) => {
  const jobs = new Map();
  const resolvedExportDir = path.resolve(exportDir);
  const activeLoaders = { ...defaultDataLoaders, ...loaders };

  const currentNowMs = () => {
    const val = nowFn();
    return val instanceof Date ? val.getTime() : Number(val);
  };

  const expireJobIfNeeded = async (job, nowMs = currentNowMs()) => {
    if (job.status === EXPORT_JOB_STATUS.READY && job.expiresAt && nowMs > job.expiresAt) {
      job.status = EXPORT_JOB_STATUS.EXPIRED;
      job.step = "Export link expired";
      job.updatedAt = nowMs;
      const fileToRemove = job.filePath;
      job.filePath = null;
      await safeUnlink(fileToRemove, resolvedExportDir);
    }
  };

  const cleanupExpiredExports = async (nowMs = currentNowMs()) => {
    for (const [jobId, job] of jobs.entries()) {
      await expireJobIfNeeded(job, nowMs);
      if (
        (job.status === EXPORT_JOB_STATUS.EXPIRED || job.status === EXPORT_JOB_STATUS.FAILED) &&
        nowMs - job.updatedAt > retentionMs
      ) {
        await safeUnlink(job.filePath, resolvedExportDir);
        jobs.delete(jobId);
      }
    }
  };

  const toPublicJob = (job) => {
    let downloadUrl = null;
    if (job.status === EXPORT_JOB_STATUS.READY && job.expiresAt) {
      const token = createDownloadToken({
        jobId: job.id,
        userId: job.userId,
        expiresAt: job.expiresAt,
        nonce: job.nonce,
      });
      downloadUrl = `/api/users/data-export/${job.id}/download?token=${encodeURIComponent(token)}`;
    }

    return {
      id: job.id,
      status: job.status,
      progress: job.progress,
      step: job.step,
      createdAt: new Date(job.createdAt).toISOString(),
      updatedAt: new Date(job.updatedAt).toISOString(),
      completedAt: job.completedAt ? new Date(job.completedAt).toISOString() : null,
      expiresAt: job.expiresAt ? new Date(job.expiresAt).toISOString() : null,
      fileName: job.fileName,
      sizeBytes: job.sizeBytes,
      error: job.error,
      downloadUrl,
    };
  };

  const processJob = async (jobId) => {
    const job = jobs.get(jobId);
    if (!job) return;

    try {
      job.status = EXPORT_JOB_STATUS.PROCESSING;
      job.progress = 15;
      job.step = "Collecting your account and learning records";
      job.updatedAt = currentNowMs();

      const user = await activeLoaders.findUser(job.userId);
      if (!user) {
        throw new NotFoundError("User not found");
      }

      const [
        preferences,
        calendarTasks,
        notifications,
        communityPosts,
        courseFeedbacks,
        flashcardDecks,
        payments,
      ] = await Promise.all([
        activeLoaders.findPreferences(job.userId),
        activeLoaders.findCalendarTasks(job.userId),
        activeLoaders.findNotifications(job.userId),
        activeLoaders.findCommunityPosts(job.userId),
        activeLoaders.findCourseFeedbacks(job.userId),
        activeLoaders.findFlashcardDecks(job.userId),
        activeLoaders.findPayments(job.userId),
      ]);

      job.progress = 55;
      job.step = "Filtering sensitive fields and serializing data";
      job.updatedAt = currentNowMs();

      const exportedAt = new Date(currentNowMs());
      const exportPayload = serializeUserAccountData({
        user,
        preferences,
        calendarTasks,
        notifications,
        communityPosts,
        courseFeedbacks,
        flashcardDecks,
        payments,
        exportedAt,
      });

      job.progress = 85;
      job.step = "Preparing secure temporary export file";
      job.updatedAt = currentNowMs();

      await fs.promises.mkdir(resolvedExportDir, { recursive: true, mode: 0o700 });
      const filePath = path.join(resolvedExportDir, `${job.id}.json`);
      const serialized = JSON.stringify(exportPayload, null, 2);
      await fs.promises.writeFile(filePath, serialized, { encoding: "utf8", mode: 0o600 });

      const completedAt = currentNowMs();
      job.filePath = filePath;
      job.fileName = `ai-mentor-account-export-${exportedAt.toISOString().slice(0, 10)}.json`;
      job.sizeBytes = Buffer.byteLength(serialized, "utf8");
      job.completedAt = completedAt;
      job.expiresAt = completedAt + job.ttlMs;
      job.status = EXPORT_JOB_STATUS.READY;
      job.progress = 100;
      job.step = "Export ready for download";
      job.updatedAt = completedAt;
    } catch (error) {
      job.status = EXPORT_JOB_STATUS.FAILED;
      job.progress = 0;
      job.step = "Export failed";
      job.error =
        error instanceof NotFoundError
          ? "Account record could not be found for export."
          : "Unable to compile your account data right now. Please try again.";
      job.updatedAt = currentNowMs();
      await safeUnlink(job.filePath, resolvedExportDir);
      job.filePath = null;
    }
  };

  const requestExport = async (userId, { customTtlMs, sync = false } = {}) => {
    if (!userId) {
      throw new BadRequestError("User ID is required");
    }

    const nowMs = currentNowMs();
    await cleanupExpiredExports(nowMs);

    const effectiveTtlMs = typeof customTtlMs === "number" && customTtlMs > 0 ? customTtlMs : ttlMs;
    const jobId = crypto.randomUUID();
    const job = {
      id: jobId,
      userId: String(userId),
      status: EXPORT_JOB_STATUS.PENDING,
      progress: 0,
      step: "Queued account data export",
      createdAt: nowMs,
      updatedAt: nowMs,
      completedAt: null,
      expiresAt: null,
      ttlMs: effectiveTtlMs,
      filePath: null,
      fileName: null,
      sizeBytes: null,
      error: null,
      nonce: crypto.randomBytes(16).toString("hex"),
      _promise: null,
    };

    jobs.set(jobId, job);

    if (sync) {
      job._promise = processJob(jobId);
      await job._promise;
    } else {
      job._promise = new Promise((resolve) => {
        setImmediate(() => {
          processJob(jobId).finally(resolve);
        });
      });
    }

    return toPublicJob(job);
  };

  const getJobStatus = async (jobId, userId) => {
    if (!jobId || typeof jobId !== "string") {
      throw new BadRequestError("Export job ID is required");
    }

    const job = jobs.get(jobId);
    if (!job) {
      throw new NotFoundError("Export job not found");
    }

    if (job.userId !== String(userId)) {
      throw new ForbiddenError("You do not have permission to access this export");
    }

    await expireJobIfNeeded(job);
    return toPublicJob(job);
  };

  const getLatestUserJob = async (userId) => {
    if (!userId) {
      throw new BadRequestError("User ID is required");
    }

    const normalizedUserId = String(userId);
    let latestJob = null;
    for (const job of jobs.values()) {
      if (job.userId === normalizedUserId) {
        if (!latestJob || job.createdAt > latestJob.createdAt) {
          latestJob = job;
        }
      }
    }

    if (!latestJob) {
      return null;
    }

    await expireJobIfNeeded(latestJob);
    return toPublicJob(latestJob);
  };

  const getDownloadFile = async (jobId, userId, token) => {
    if (!jobId || typeof jobId !== "string") {
      throw new BadRequestError("Export job ID is required");
    }

    const job = jobs.get(jobId);
    if (!job) {
      throw new NotFoundError("Export job not found");
    }

    if (job.userId !== String(userId)) {
      throw new ForbiddenError("You do not have permission to download this export");
    }

    const nowMs = currentNowMs();
    await expireJobIfNeeded(job, nowMs);

    if (job.status === EXPORT_JOB_STATUS.EXPIRED) {
      throw new AppError(
        "Export download link has expired. Please request a new export.",
        410,
        "EXPORT_EXPIRED",
      );
    }

    const verification = verifyDownloadToken(token, {
      jobId: job.id,
      userId: job.userId,
      now: nowMs,
    });

    if (!verification.valid) {
      if (verification.reason === "expired") {
        job.status = EXPORT_JOB_STATUS.EXPIRED;
        job.step = "Export link expired";
        job.updatedAt = nowMs;
        const fileToRemove = job.filePath;
        job.filePath = null;
        await safeUnlink(fileToRemove, resolvedExportDir);
        throw new AppError(
          "Export download link has expired. Please request a new export.",
          410,
          "EXPORT_EXPIRED",
        );
      }
      throw new ForbiddenError("Invalid or missing export download token");
    }

    if (verification.nonce !== job.nonce) {
      throw new ForbiddenError("Invalid export download token");
    }

    if (job.status !== EXPORT_JOB_STATUS.READY || !job.filePath) {
      throw new BadRequestError("Export file is not ready for download");
    }

    const resolvedFile = path.resolve(job.filePath);
    if (!resolvedFile.startsWith(`${resolvedExportDir}${path.sep}`)) {
      throw new ForbiddenError("Invalid export file location");
    }

    try {
      await fs.promises.access(resolvedFile, fs.constants.R_OK);
    } catch {
      job.status = EXPORT_JOB_STATUS.EXPIRED;
      job.filePath = null;
      throw new AppError(
        "Export file is no longer available. Please request a new export.",
        410,
        "EXPORT_EXPIRED",
      );
    }

    return {
      filePath: resolvedFile,
      fileName: job.fileName || "account-data-export.json",
      sizeBytes: job.sizeBytes,
      expiresAt: new Date(job.expiresAt).toISOString(),
    };
  };

  const resetForTests = async () => {
    for (const job of jobs.values()) {
      await safeUnlink(job.filePath, resolvedExportDir);
    }
    jobs.clear();
  };

  const waitForJob = async (jobId) => {
    const job = jobs.get(jobId);
    if (job?._promise) {
      await job._promise;
    }
  };

  return {
    requestExport,
    getJobStatus,
    getLatestUserJob,
    getDownloadFile,
    cleanupExpiredExports,
    resetForTests,
    waitForJob,
  };
};

export const accountExportManager = createExportManager();
