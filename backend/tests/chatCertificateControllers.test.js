import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Op } from "sequelize";

process.env.NODE_ENV = "test";

const { default: User } = await import("../models/User.js");
const { default: Preference } = await import("../models/Preference.js");
const { default: Course } = await import("../models/Course.js");
const { default: Certificate } = await import("../models/Certificate.js");
const { getChatContext, chatWithAssistant } = await import("../controllers/chatController.js");
const { getCertificates, generateCertificate, verifyCertificate } =
  await import("../controllers/certificateController.js");

const originals = {
  userFindByPk: User.findByPk,
  preferenceFindOne: Preference.findOne,
  courseFindByPk: Course.findByPk,
  courseFindAll: Course.findAll,
  certificateFindOne: Certificate.findOne,
  certificateFindAll: Certificate.findAll,
  certificateCreate: Certificate.create,
};

const response = () => {
  const state = { statusCode: 200, body: undefined, headers: {}, sent: undefined };
  return {
    state,
    res: {
      status(code) {
        state.statusCode = code;
        return this;
      },
      json(body) {
        state.body = body;
        return this;
      },
      setHeader(name, value) {
        state.headers[name] = value;
      },
      send(body) {
        state.sent = body;
        return this;
      },
    },
  };
};

beforeEach(() => {
  User.findByPk = async () => null;
  Preference.findOne = async () => null;
  Course.findByPk = async () => null;
  Course.findAll = async () => [];
  Certificate.findOne = async () => null;
  Certificate.findAll = async () => [];
  Certificate.create = async (data) => data;
});

after(() => {
  User.findByPk = originals.userFindByPk;
  Preference.findOne = originals.preferenceFindOne;
  Course.findByPk = originals.courseFindByPk;
  Course.findAll = originals.courseFindAll;
  Certificate.findOne = originals.certificateFindOne;
  Certificate.findAll = originals.certificateFindAll;
  Certificate.create = originals.certificateCreate;
});

test("chat context is scoped to the authenticated user and supplies defaults", async () => {
  let userId;
  let preferenceWhere;
  User.findByPk = async (id) => {
    userId = id;
    return {
      id,
      name: "Learner",
      email: "learner@example.com",
      purchasedCourses: null,
      settings: null,
    };
  };
  Preference.findOne = async ({ where }) => {
    preferenceWhere = where;
    return null;
  };
  const { state, res } = response();
  await getChatContext({ user: { id: "user-1" } }, res);
  assert.equal(userId, "user-1");
  assert.deepEqual(preferenceWhere, { user_id: "user-1" });
  assert.deepEqual(state.body, {
    user: { name: "Learner", email: "learner@example.com" },
    purchasedCourses: [],
    settings: {},
    preferences: {},
  });
});

test("chat rejects empty messages before loading user data", async () => {
  let lookups = 0;
  User.findByPk = async () => {
    lookups += 1;
  };
  const { state, res } = response();
  await chatWithAssistant({ user: { id: "u" }, body: { message: "   " } }, res);
  assert.equal(state.statusCode, 400);
  assert.deepEqual(state.body, {
    success: false,
    error: {
      code: "BAD_REQUEST",
      message: "Message is required",
      details: [],
    },
  });
  assert.equal(lookups, 0);
});

test("chat returns 404 when the authenticated user no longer exists", async () => {
  const { state, res } = response();
  await chatWithAssistant({ user: { id: "missing" }, body: { message: "Open settings" } }, res);
  assert.equal(state.statusCode, 404);
  assert.deepEqual(state.body, {
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "User not found",
      details: [],
    },
  });
});

test("chat navigation intent returns a route without external AI", async () => {
  User.findByPk = async () => ({ id: "u", name: "Learner", purchasedCourses: [] });
  const { state, res } = response();
  await chatWithAssistant({ user: { id: "u" }, body: { message: "Open settings" } }, res);
  assert.deepEqual(state.body, {
    replyKey: "assistant.responses.open_route",
    replyParams: { route: "/settings" },
    route: "/settings",
  });
});

test("chat course and progress responses use only the authenticated user's courses", async () => {
  User.findByPk = async () => ({
    id: "u",
    firstName: "Neeraj",
    purchasedCourses: [
      { courseTitle: "Node", progress: { completedLessons: [1, 2] } },
      { courseTitle: "React", progress: { completedLessons: [1] } },
    ],
  });
  let outcome = response();
  await chatWithAssistant(
    { user: { id: "u" }, body: { message: "What courses am I enrolled in?" } },
    outcome.res,
  );
  assert.equal(outcome.state.body.replyKey, "assistant.responses.course_list");
  assert.equal(outcome.state.body.replyParams.name, "Neeraj");
  assert.match(outcome.state.body.replyParams.courses, /1\. Node/);
  assert.match(outcome.state.body.replyParams.courses, /2\. React/);
  outcome = response();
  await chatWithAssistant(
    { user: { id: "u" }, body: { message: "Show my course progress" } },
    outcome.res,
  );
  assert.equal(outcome.state.body.replyKey, "assistant.responses.progress");
  assert.equal(outcome.state.body.replyParams.completedCount, 3);
  assert.deepEqual(outcome.state.body.replyParams.courseProgress, [
    { course: "Node", completedCount: 2 },
    { course: "React", completedCount: 1 },
  ]);
});

test("chat exposes preferences, settings, and current lesson deterministically", async () => {
  User.findByPk = async () => ({
    id: "u",
    name: "Learner",
    settings: { appearance: { theme: "dark", language: "hi" } },
    purchasedCourses: [{ courseTitle: "Node", progress: { currentLesson: 4 } }],
  });
  Preference.findOne = async () => ({
    learning_goal: "Backend",
    experience_level: "Intermediate",
    learning_style: "Practice",
    weekly_commitment: "5 hours",
  });
  let outcome = response();
  await chatWithAssistant(
    { user: { id: "u" }, body: { message: "Show my learning style" } },
    outcome.res,
  );
  assert.equal(outcome.state.body.replyKey, "assistant.responses.preferences");
  assert.equal(outcome.state.body.replyParams.goal, "Backend");
  outcome = response();
  await chatWithAssistant(
    { user: { id: "u" }, body: { message: "What is my current lesson?" } },
    outcome.res,
  );
  assert.equal(outcome.state.body.replyKey, "assistant.responses.current_lesson");
  assert.equal(outcome.state.body.replyParams.lesson, 4);
  assert.equal(outcome.state.body.replyParams.course, "Node");
  outcome = response();
  await chatWithAssistant(
    { user: { id: "u" }, body: { message: "Show my settings" } },
    outcome.res,
  );
  assert.equal(outcome.state.body.replyKey, "assistant.responses.settings");
  assert.deepEqual(outcome.state.body.replyParams, { theme: "dark", language: "hi" });
});

test("certificate list calculates completed and in-progress course statistics", async () => {
  let findByPkCalls = 0;
  let findAllCalls = 0;
  Course.findByPk = async () => {
    findByPkCalls += 1;
    return null;
  };
  Course.findAll = async () => {
    findAllCalls += 1;
    return [
      {
        id: 1,
        title: "Course 1",
        lessonsCount: 2,
        image: null,
        category: "Development",
      },
      {
        id: 2,
        title: "Course 2",
        lessonsCount: 3,
        image: null,
        category: "Development",
      },
    ];
  };
  const req = {
    user: {
      purchasedCourses: [
        { courseId: 1, courseTitle: "Complete", progress: { completedLessons: [1, 2] } },
        { courseId: 2, courseTitle: "In Progress", progress: { completedLessons: [1] } },
      ],
    },
  };
  const { state, res } = response();
  await getCertificates(req, res);
  assert.equal(findByPkCalls, 0);
  assert.equal(findAllCalls, 1);
  assert.deepEqual(state.body.stats, {
    totalEnrolled: 2,
    completed: 1,
    certificatesEarned: 1,
    inProgress: 1,
  });
  assert.equal(state.body.courses[0].isCompleted, true);
  assert.equal(state.body.courses[1].isCompleted, false);
});

test("certificate list skips course queries when learner has no enrollments", async () => {
  let findByPkCalls = 0;
  let findAllCalls = 0;
  Course.findByPk = async () => {
    findByPkCalls += 1;
    return null;
  };
  Course.findAll = async () => {
    findAllCalls += 1;
    return [];
  };

  for (const purchasedCourses of [[], null, undefined]) {
    const { state, res } = response();
    await getCertificates({ user: { purchasedCourses } }, res);
    assert.deepEqual(state.body, {
      stats: {
        totalEnrolled: 0,
        completed: 0,
        certificatesEarned: 0,
        inProgress: 0,
      },
      courses: [],
    });
  }

  assert.equal(findByPkCalls, 0);
  assert.equal(findAllCalls, 0);
});

test("certificate list batches 20 courses and preserves enrollment order", async () => {
  let findByPkCalls = 0;
  let findAllCalls = 0;
  let capturedWhere;

  const courses = Array.from({ length: 20 }, (_, index) => ({
    id: index + 1,
    title: `Course ${index + 1}`,
    image: `/img/${index + 1}.png`,
    category: index % 2 === 0 ? "Backend" : "Frontend",
    lessonsCount: 4,
  }));

  Course.findByPk = async () => {
    findByPkCalls += 1;
    return null;
  };
  Course.findAll = async (options) => {
    findAllCalls += 1;
    capturedWhere = options.where;
    // Return in reverse order to ensure original enrollment order is preserved.
    return [...courses].reverse();
  };

  const enrollments = courses.map((course, index) => ({
    courseId: course.id,
    progress: {
      completedLessons: index % 2 === 0 ? [1, 2, 3, 4] : [1],
    },
  }));

  const { state, res } = response();
  await getCertificates({ user: { purchasedCourses: enrollments } }, res);

  assert.equal(findByPkCalls, 0);
  assert.equal(findAllCalls, 1);
  assert.deepEqual(
    capturedWhere.id[Op.in],
    courses.map((c) => c.id),
  );
  assert.deepEqual(state.body.stats, {
    totalEnrolled: 20,
    completed: 10,
    certificatesEarned: 10,
    inProgress: 10,
  });
  assert.deepEqual(
    state.body.courses.map((c) => c.courseId),
    courses.map((c) => c.id),
  );
  assert.equal(state.body.courses[0].courseTitle, "Course 1");
  assert.equal(state.body.courses[0].courseImage, "/img/1.png");
  assert.equal(state.body.courses[0].isCompleted, true);
  assert.equal(state.body.courses[1].isCompleted, false);
});

test("certificate list keeps fallback behavior for missing courses and legacy IDs", async () => {
  let capturedWhere;
  Course.findAll = async (options) => {
    capturedWhere = options.where;
    return [
      {
        id: 1,
        title: "Node Mastery",
        image: "/node.png",
        category: "Backend",
        lessons: "3 of 4",
        lessonsCount: null,
      },
      {
        id: 3,
        title: "React Basics",
        image: "/react.png",
        category: "Frontend",
        lessons: "5 lessons",
        lessonsCount: null,
      },
    ];
  };

  const req = {
    user: {
      purchasedCourses: [
        {
          courseId: "1",
          progress: {
            completedLessons: [1],
            lessonData: {
              1: { watchHistory: { progressPercent: 100 } },
              2: { watchHistory: { progressPercent: 95 } },
              3: { watchHistory: { progressPercent: 96 } },
              4: { watchHistory: { progressPercent: 98 } },
              5: { watchHistory: { progressPercent: 99 } },
            },
          },
        },
        {
          courseId: 2,
          courseTitle: "Archived Course",
          progress: { completedLessons: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
        },
        {
          courseId: 3,
          progress: { completedLessons: [1, 2] },
        },
        {
          courseId: null,
          progress: {},
        },
      ],
    },
  };

  const { state, res } = response();
  await getCertificates(req, res);

  assert.deepEqual(capturedWhere.id[Op.in], [1, 2, 3]);
  assert.deepEqual(state.body.stats, {
    totalEnrolled: 4,
    completed: 2,
    certificatesEarned: 2,
    inProgress: 2,
  });
  assert.deepEqual(state.body.courses, [
    {
      courseId: "1",
      courseTitle: "Node Mastery",
      courseImage: "/node.png",
      category: "Backend",
      isCompleted: true,
      completedLessons: 4,
      totalLessons: 4,
    },
    {
      courseId: 2,
      courseTitle: "Archived Course",
      courseImage: null,
      category: "General",
      isCompleted: true,
      completedLessons: 10,
      totalLessons: 10,
    },
    {
      courseId: 3,
      courseTitle: "React Basics",
      courseImage: "/react.png",
      category: "Frontend",
      isCompleted: false,
      completedLessons: 2,
      totalLessons: 5,
    },
    {
      courseId: null,
      courseTitle: "Unknown Course",
      courseImage: null,
      category: "General",
      isCompleted: false,
      completedLessons: 0,
      totalLessons: 10,
    },
  ]);
});

test("certificate generation validates required course, ownership, name, and completion", async () => {
  let outcome = response();
  await generateCertificate(
    { user: { name: "Neeraj Kumar Saini", purchasedCourses: [] }, query: {} },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 400);

  outcome = response();
  await generateCertificate(
    { user: { name: "Neeraj Kumar Saini", purchasedCourses: [] }, query: { courseId: "1" } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 404);

  outcome = response();
  await generateCertificate(
    {
      user: {
        name: "Neeraj Kumar Saini",
        purchasedCourses: [{ courseId: 1, progress: { completedLessons: [1] } }],
      },
      query: { courseId: "1", enteredName: "Completely Different Person" },
    },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 400);

  Course.findByPk = async () => ({ lessonsCount: 2, title: "Node" });
  outcome = response();
  await generateCertificate(
    {
      user: {
        name: "Neeraj Kumar Saini",
        purchasedCourses: [{ courseId: 1, progress: { completedLessons: [1] } }],
      },
      query: { courseId: "1" },
    },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 403);
});

test("completed course generation returns a downloadable PDF", async () => {
  Course.findByPk = async () => ({ lessonsCount: 2, title: "Node" });
  const { state, res } = response();
  await generateCertificate(
    {
      user: {
        name: "Neeraj Kumar Saini",
        purchasedCourses: [
          { courseId: 1, courseTitle: "Node", progress: { completedLessons: [1, 2] } },
        ],
      },
      query: { courseId: "1", enteredName: "Neeraj Kumar Saini" },
    },
    res,
  );
  assert.equal(state.headers["Content-Type"], "application/pdf");
  assert.equal(state.headers["Content-Disposition"], "attachment; filename=Certificate_1.pdf");
  assert.ok(Buffer.isBuffer(state.sent));
  assert.equal(state.sent.subarray(0, 5).toString("ascii"), "%PDF-");
});

test("certificate generation returns a safe error when course lookup fails", async () => {
  Course.findByPk = async () => {
    throw new Error("Database connection details");
  };

  const { state, res } = response();

  await generateCertificate(
    {
      user: {
        name: "Neeraj Kumar Saini",
        purchasedCourses: [
          { courseId: 1, courseTitle: "Node", progress: { completedLessons: [1, 2] } },
        ],
      },
      query: { courseId: "1" },
    },
    res,
  );

  assert.equal(state.statusCode, 500);
  assert.deepEqual(state.body, {
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal Server Error",
      details: [],
    },
  });
  assert.equal(state.sent, undefined);
});

test("invalid AI service route is dropped and empty replies use a localization key", async () => {
  const source = await import("node:fs/promises").then(({ readFile }) =>
    readFile(new URL("../controllers/chatController.js", import.meta.url), "utf8"),
  );
  assert.match(source, /Object\.values\(APP_ROUTES\)\.includes\(result\.route\)/);
  assert.match(source, /assistant\.responses\.empty_response/);
});

test("certificate verification returns approved public fields for valid certificate without private data", async () => {
  const issuedAt = new Date("2026-05-01T10:00:00.000Z");
  Certificate.findOne = async ({ where }) => {
    assert.equal(where.certificateId, "CERT-A1B2C3D4E5F67890");
    return {
      id: "internal-uuid-should-not-leak",
      certificateId: "CERT-A1B2C3D4E5F67890",
      userId: "private-user-uuid",
      email: "private@example.com",
      courseId: 42,
      recipientName: "Alex Rivera",
      courseTitle: "Full-Stack React & Node",
      issuedAt,
      status: "valid",
    };
  };

  const { state, res } = response();
  await verifyCertificate({ params: { certificateId: "cert-a1b2c3d4e5f67890" } }, res);

  assert.equal(state.statusCode, 200);
  assert.deepEqual(state.body, {
    status: "valid",
    valid: true,
    certificateId: "CERT-A1B2C3D4E5F67890",
    recipientName: "Alex Rivera",
    courseTitle: "Full-Stack React & Node",
    issuedAt,
    issuer: "UptoSkills",
  });
  assert.equal(state.body.userId, undefined);
  assert.equal(state.body.email, undefined);
  assert.equal(state.body.id, undefined);
});

test("certificate verification returns revoked status without leaking private data", async () => {
  const issuedAt = new Date("2026-04-01T10:00:00.000Z");
  const revokedAt = new Date("2026-04-15T12:00:00.000Z");
  Certificate.findOne = async () => ({
    id: "internal-uuid",
    certificateId: "CERT-REVOKED12345678",
    userId: "private-user-uuid",
    recipientName: "Alex Rivera",
    courseTitle: "System Design",
    issuedAt,
    revokedAt,
    status: "revoked",
  });

  const { state, res } = response();
  await verifyCertificate({ params: { certificateId: "CERT-REVOKED12345678" } }, res);

  assert.equal(state.statusCode, 200);
  assert.deepEqual(state.body, {
    status: "revoked",
    valid: false,
    certificateId: "CERT-REVOKED12345678",
    courseTitle: "System Design",
    issuedAt,
    revokedAt,
  });
  assert.equal(state.body.userId, undefined);
  assert.equal(state.body.recipientName, undefined);
});

test("certificate verification returns 404 invalid for unknown or malformed identifiers without DB lookup on invalid format", async () => {
  let lookups = 0;
  Certificate.findOne = async () => {
    lookups += 1;
    return null;
  };

  // Malformed / enumeration-probing identifiers should not hit the database
  for (const badId of ["", "123", "CERT-SHORT", "CERT-../admin", "invalid-format"]) {
    const { state, res } = response();
    await verifyCertificate({ params: { certificateId: badId } }, res);
    assert.equal(state.statusCode, 404);
    assert.deepEqual(state.body, {
      status: "invalid",
      valid: false,
      message: "Certificate not found or invalid.",
    });
  }
  assert.equal(lookups, 0);

  // Well-formed but non-existent identifier queries DB and returns 404 invalid
  const { state, res } = response();
  await verifyCertificate({ params: { certificateId: "CERT-0000000000000000" } }, res);
  assert.equal(lookups, 1);
  assert.equal(state.statusCode, 404);
  assert.deepEqual(state.body, {
    status: "invalid",
    valid: false,
    message: "Certificate not found or invalid.",
  });
});
