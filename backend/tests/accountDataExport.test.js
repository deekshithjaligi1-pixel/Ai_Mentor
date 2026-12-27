import { test, describe, before, after, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "account-export-test-secret";

const { default: app } = await import("../server.js");
const { default: User } = await import("../models/User.js");
const { Preference, CalendarTask, CourseFeedback, FlashcardDeck } =
  await import("../models/modelAssociations.js");
const { default: Notification } = await import("../models/Notification.js");
const { default: CommunityPost } = await import("../models/CommunityPost.js");
const { default: Payment } = await import("../models/Payment.js");
const { accountExportManager, createExportManager, serializeUserAccountData, verifyDownloadToken } =
  await import("../utils/accountDataExport.js");

const USER_A = {
  id: "11111111-1111-4111-8111-111111111111",
  firstName: "Alice",
  lastName: "Learner",
  name: "Alice Learner",
  email: "alice@example.com",
  role: "user",
  status: "active",
  bio: "Studying AI systems",
  avatar_url: "/uploads/alice.png",
  isProfileComplete: true,
  password: "$2b$10$supersecrethashedpassword",
  passwordChangedAt: new Date("2026-01-01T00:00:00.000Z"),
  googleId: "google-oauth-secret-id-alice",
  resetPasswordToken: "reset-secret-token-alice",
  resetPasswordExpires: new Date("2026-12-31T00:00:00.000Z"),
  purchasedCourses: [
    {
      courseId: 10,
      courseTitle: "Intro to AI",
      progress: { completedLessons: [{ lessonId: 1 }] },
    },
  ],
  analytics: { totalHours: 12, daysStudied: 4 },
  settings: {
    notifications: { emailNotifications: true },
    security: { twoFactorAuth: false, loginAlerts: true },
    appearance: { theme: "light", language: "en" },
  },
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-02-01T00:00:00.000Z"),
};

const USER_B = {
  id: "22222222-2222-4222-8222-222222222222",
  firstName: "Bob",
  lastName: "Other",
  name: "Bob Other",
  email: "bob@example.com",
  role: "user",
  status: "active",
  bio: "Other user private bio",
  avatar_url: null,
  isProfileComplete: true,
  password: "$2b$10$otheruserhash",
  googleId: "google-oauth-secret-id-bob",
  purchasedCourses: [{ courseId: 99, courseTitle: "Bob Private Course" }],
  analytics: { totalHours: 99 },
  settings: {},
};

const makeToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "1h" });

describe("Account data export serialization & isolation", () => {
  test("User.prototype.toSafeExportData includes safe fields and excludes credentials", () => {
    const userInstance = User.build(USER_A);
    const safeData = userInstance.toSafeExportData();

    assert.equal(safeData.id, USER_A.id);
    assert.equal(safeData.email, USER_A.email);
    assert.equal(safeData.bio, USER_A.bio);
    assert.equal("password" in safeData, false);
    assert.equal("passwordChangedAt" in safeData, false);
    assert.equal("googleId" in safeData, false);
    assert.equal("resetPasswordToken" in safeData, false);
    assert.equal("resetPasswordExpires" in safeData, false);
  });

  test("serializeUserAccountData excludes secrets, payment credentials, and other users' data", () => {
    const payload = serializeUserAccountData({
      user: USER_A,
      preferences: {
        user_id: USER_A.id,
        explanation_type: "visual",
        learning_style: "hands-on",
        teaching_pace: "moderate",
        example_type: "real-world",
        focus_area: "ai",
      },
      calendarTasks: [
        {
          id: "t1",
          userId: USER_A.id,
          date: "2026-03-01",
          text: "Review lesson",
          status: "Upcoming",
        },
        {
          id: "t2",
          userId: USER_B.id,
          date: "2026-03-01",
          text: "Bob secret task",
          status: "Upcoming",
        },
      ],
      notifications: [
        {
          id: "n1",
          userId: USER_A.id,
          title: "Enrolled",
          message: "Welcome",
          type: "course",
          unread: false,
          metadata: { courseId: 10, token: "leak-attempt", apiKey: "sk_secret" },
        },
        {
          id: "n2",
          userId: USER_B.id,
          title: "Bob alert",
          message: "Bob private notification",
          type: "security",
          unread: true,
        },
      ],
      communityPosts: [
        {
          id: "p1",
          userId: USER_A.id,
          type: "global",
          content: "My study note",
          likes: [USER_B.id],
          dislikes: [],
          replies: [{ userId: USER_B.id, text: "Bob reply" }],
        },
        {
          id: "p2",
          userId: USER_B.id,
          type: "global",
          content: "Bob private post",
          likes: [],
          dislikes: [],
          replies: [],
        },
      ],
      courseFeedbacks: [
        { id: 1, userId: USER_A.id, courseId: 10, rating: 5, review: "Great!" },
        { id: 2, userId: USER_B.id, courseId: 99, rating: 1, review: "Bob review" },
      ],
      flashcardDecks: [
        { id: "f1", userId: USER_A.id, courseId: 10, lessonId: 1, cards: [{ q: "Q", a: "A" }] },
        {
          id: "f2",
          userId: USER_B.id,
          courseId: 99,
          lessonId: 2,
          cards: [{ q: "Bob", a: "Secret" }],
        },
      ],
      payments: [
        {
          id: "pay-1",
          userId: USER_A.id,
          courseId: 10,
          courseTitle: "Intro to AI",
          amount: 49900,
          currency: "inr",
          status: "success",
          gateway: "stripe",
          stripeSessionId: "cs_test_secret_session",
          stripePaymentIntentId: "pi_secret_intent",
          razorpayOrderId: "order_secret",
          razorpayPaymentId: "pay_secret",
          idempotencyKey: "idem-secret-key",
          cachedResponse: { clientSecret: "pi_secret_client" },
        },
        {
          id: "pay-2",
          userId: USER_B.id,
          courseId: 99,
          courseTitle: "Bob Paid Course",
          amount: 99900,
          currency: "inr",
          status: "success",
          gateway: "razorpay",
        },
      ],
    });

    const serializedText = JSON.stringify(payload);

    // Included learner data
    assert.equal(payload.profile.id, USER_A.id);
    assert.equal(payload.profile.email, USER_A.email);
    assert.equal(payload.calendarTasks.length, 1);
    assert.equal(payload.calendarTasks[0].id, "t1");
    assert.equal(payload.notifications.length, 1);
    assert.equal(payload.communityPosts.length, 1);
    assert.equal(payload.communityPosts[0].likesCount, 1);
    assert.equal(payload.communityPosts[0].repliesCount, 1);
    assert.equal("likes" in payload.communityPosts[0], false);
    assert.equal("replies" in payload.communityPosts[0], false);
    assert.equal(payload.courseFeedbacks.length, 1);
    assert.equal(payload.flashcardDecks.length, 1);
    assert.equal(payload.payments.length, 1);
    assert.equal(payload.payments[0].courseTitle, "Intro to AI");

    // Excluded credentials, secrets, tokens, and other user's data
    for (const forbidden of [
      USER_A.password,
      USER_A.googleId,
      USER_A.resetPasswordToken,
      "cs_test_secret_session",
      "pi_secret_intent",
      "order_secret",
      "pay_secret",
      "idem-secret-key",
      "pi_secret_client",
      "leak-attempt",
      "sk_secret",
      USER_B.id,
      "Bob secret task",
      "Bob private notification",
      "Bob private post",
      "Bob review",
      "Bob Paid Course",
    ]) {
      assert.equal(serializedText.includes(forbidden), false, `Must not include "${forbidden}"`);
    }
  });
});

describe("Account export manager lifecycle, expiry & failure handling", () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "ai-mentor-export-test-"));
  });

  afterEach(async () => {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  test("expires download links after TTL, deletes file, and blocks reuse", async () => {
    let currentTime = 1_700_000_000_000;
    const manager = createExportManager({
      exportDir: tempDir,
      ttlMs: 5_000,
      nowFn: () => currentTime,
      loaders: {
        findUser: async (id) => (id === USER_A.id ? USER_A : null),
        findPreferences: async () => null,
        findCalendarTasks: async () => [],
        findNotifications: async () => [],
        findCommunityPosts: async () => [],
        findCourseFeedbacks: async () => [],
        findFlashcardDecks: async () => [],
        findPayments: async () => [],
      },
    });

    const created = await manager.requestExport(USER_A.id, { sync: true });
    assert.equal(created.status, "ready");
    assert.equal(created.progress, 100);
    assert.ok(created.downloadUrl);

    const parsedUrl = new URL(`http://localhost${created.downloadUrl}`);
    const token = parsedUrl.searchParams.get("token");
    assert.ok(token);

    // Valid before expiry
    const verificationBefore = verifyDownloadToken(token, {
      jobId: created.id,
      userId: USER_A.id,
      now: currentTime + 1_000,
    });
    assert.equal(verificationBefore.valid, true);

    const fileInfo = await manager.getDownloadFile(created.id, USER_A.id, token);
    assert.ok(fs.existsSync(fileInfo.filePath));

    // Advance clock past TTL (5s)
    currentTime += 6_000;

    // Download attempt after expiry must fail with 410 EXPORT_EXPIRED
    await assert.rejects(
      () => manager.getDownloadFile(created.id, USER_A.id, token),
      (err) => err.statusCode === 410 && err.code === "EXPORT_EXPIRED",
    );

    // File must be removed from disk and status marked expired
    assert.equal(fs.existsSync(fileInfo.filePath), false);
    const expiredStatus = await manager.getJobStatus(created.id, USER_A.id);
    assert.equal(expiredStatus.status, "expired");
    assert.equal(expiredStatus.downloadUrl, null);
  });

  test("rejects tampered tokens and cross-user access", async () => {
    const manager = createExportManager({
      exportDir: tempDir,
      nowFn: () => 1_700_000_000_000,
      loaders: {
        findUser: async () => USER_A,
        findPreferences: async () => null,
        findCalendarTasks: async () => [],
        findNotifications: async () => [],
        findCommunityPosts: async () => [],
        findCourseFeedbacks: async () => [],
        findFlashcardDecks: async () => [],
        findPayments: async () => [],
      },
    });

    const job = await manager.requestExport(USER_A.id, { sync: true });
    const token = new URL(`http://localhost${job.downloadUrl}`).searchParams.get("token");

    // Cross-user status & download rejected with 403
    await assert.rejects(
      () => manager.getJobStatus(job.id, USER_B.id),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );
    await assert.rejects(
      () => manager.getDownloadFile(job.id, USER_B.id, token),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    // Tampered token rejected with 403
    const tampered = `${token.slice(0, -4)}dead`;
    await assert.rejects(
      () => manager.getDownloadFile(job.id, USER_A.id, tampered),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    // Missing token rejected with 403
    await assert.rejects(
      () => manager.getDownloadFile(job.id, USER_A.id, ""),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );
  });

  test("marks failed export jobs cleanly without leaking internal errors", async () => {
    const manager = createExportManager({
      exportDir: tempDir,
      loaders: {
        findUser: async () => USER_A,
        findPreferences: async () => {
          throw new Error('SQLSTATE 42P01: relation "Preferences" missing at /srv/db.js');
        },
        findCalendarTasks: async () => [],
        findNotifications: async () => [],
        findCommunityPosts: async () => [],
        findCourseFeedbacks: async () => [],
        findFlashcardDecks: async () => [],
        findPayments: async () => [],
      },
    });

    const job = await manager.requestExport(USER_A.id, { sync: true });
    assert.equal(job.status, "failed");
    assert.equal(job.progress, 0);
    assert.equal(job.downloadUrl, null);
    assert.ok(job.error);
    assert.equal(job.error.includes("SQLSTATE"), false);
    assert.equal(job.error.includes("/srv/db.js"), false);
  });
});

describe("Account data export HTTP endpoints", () => {
  let server;
  let baseUrl;
  let tokenA;
  let tokenB;

  before(async () => {
    tokenA = makeToken(USER_A);
    tokenB = makeToken(USER_B);
    server = app.listen(0);
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await accountExportManager.resetForTests();
    server.closeAllConnections?.();
    server.close();
  });

  beforeEach(() => {
    mock.method(User, "findByPk", async (id) => {
      if (String(id) === USER_A.id) return USER_A;
      if (String(id) === USER_B.id) return USER_B;
      return null;
    });
    mock.method(Preference, "findOne", async ({ where }) =>
      where?.user_id === USER_A.id
        ? {
            user_id: USER_A.id,
            explanation_type: "concise",
            learning_style: "visual",
            teaching_pace: "fast",
            example_type: "code",
            focus_area: "backend",
          }
        : null,
    );
    mock.method(CalendarTask, "findAll", async () => []);
    mock.method(Notification, "findAll", async () => []);
    mock.method(CommunityPost, "findAll", async () => []);
    mock.method(CourseFeedback, "findAll", async () => []);
    mock.method(FlashcardDeck, "findAll", async () => []);
    mock.method(Payment, "findAll", async () => [
      {
        id: "pay-a",
        userId: USER_A.id,
        courseId: 10,
        courseTitle: "Intro to AI",
        amount: 49900,
        currency: "inr",
        status: "success",
        gateway: "stripe",
        stripeSessionId: "cs_live_secret",
      },
    ]);
  });

  afterEach(async () => {
    mock.restoreAll();
    await accountExportManager.resetForTests();
  });

  test("requires authentication on export request, status, and download endpoints", async () => {
    const reqRes = await fetch(`${baseUrl}/api/users/data-export`, { method: "POST" });
    assert.equal(reqRes.status, 401);

    const statusRes = await fetch(`${baseUrl}/api/users/data-export/some-id`);
    assert.equal(statusRes.status, 401);

    const dlRes = await fetch(`${baseUrl}/api/users/data-export/some-id/download?token=abc`);
    assert.equal(dlRes.status, 401);
  });

  test("authenticated learner completes export flow and cross-user access is blocked", async () => {
    // 1. Request export as User A
    const createRes = await fetch(`${baseUrl}/api/users/data-export`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(createRes.status, 202);
    const createBody = await createRes.json();
    assert.equal(createBody.success, true);
    const jobId = createBody.job.id;
    assert.ok(jobId);

    // Wait for background generation to finish
    await accountExportManager.waitForJob(jobId);

    // 2. Poll status as User A
    const statusRes = await fetch(`${baseUrl}/api/users/data-export/${jobId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.job.status, "ready");
    assert.equal(statusBody.job.progress, 100);
    assert.ok(statusBody.job.downloadUrl);

    // 3. User B cannot access status or download even with User A's signed link
    const crossStatusRes = await fetch(`${baseUrl}/api/users/data-export/${jobId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(crossStatusRes.status, 403);

    const crossDownloadRes = await fetch(`${baseUrl}${statusBody.job.downloadUrl}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(crossDownloadRes.status, 403);

    // 4. Static path to exports folder must not be publicly exposed
    const publicProbe = await fetch(`${baseUrl}/exports/${jobId}.json`);
    assert.equal(publicProbe.status, 404);

    // 5. User A downloads successfully with security headers
    const dlRes = await fetch(`${baseUrl}${statusBody.job.downloadUrl}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(dlRes.status, 200);
    assert.match(dlRes.headers.get("content-disposition") || "", /^attachment; filename="/);
    assert.match(dlRes.headers.get("cache-control") || "", /no-store/);

    const exportedJson = await dlRes.json();
    assert.equal(exportedJson.profile.email, USER_A.email);
    assert.equal("password" in exportedJson.profile, false);
    assert.equal("googleId" in exportedJson.profile, false);
    assert.equal("stripeSessionId" in exportedJson.payments[0], false);
  });
});
