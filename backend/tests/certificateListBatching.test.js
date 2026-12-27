import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.TEST_DB_DIALECT = "sqlite";

const { sequelize } = await import("../config/db.js");

const dialect = sequelize.getDialect();
const host = sequelize.config?.host;
if (dialect !== "sqlite" || (host && host !== "localhost" && host !== "127.0.0.1")) {
  throw new Error(
    `Refusing to run DB tests against non-SQLite or remote host (dialect=${dialect}, host=${host})`,
  );
}

const { default: Course } = await import("../models/Course.js");
const { getCertificates } = await import("../controllers/certificateController.js");

let courseQueryCount = 0;

const response = () => {
  const state = { statusCode: 200, body: undefined };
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
    },
  };
};

before(async () => {
  await sequelize.authenticate();
  await sequelize.sync({ force: true });

  for (let i = 1; i <= 20; i += 1) {
    await Course.create({
      id: i,
      title: `Course ${i}`,
      category: i % 2 === 0 ? "Backend" : "Frontend",
      priceValue: 0,
      lessonsCount: 5,
      image: `/img/${i}.png`,
    });
  }

  sequelize.options.logging = (sql) => {
    if (typeof sql === "string" && /\bFROM\s+[`"]?Courses[`"]?/i.test(sql)) {
      courseQueryCount += 1;
    }
  };
});

beforeEach(() => {
  courseQueryCount = 0;
});

after(async () => {
  sequelize.options.logging = false;
  await sequelize.close();
});

test("getCertificates executes zero course queries for empty enrollments", async () => {
  const { state, res } = response();
  await getCertificates({ user: { purchasedCourses: [] } }, res);

  assert.equal(courseQueryCount, 0);
  assert.deepEqual(state.body, {
    stats: {
      totalEnrolled: 0,
      completed: 0,
      certificatesEarned: 0,
      inProgress: 0,
    },
    courses: [],
  });
});

test("getCertificates executes one grouped course query for 1 and 20 enrollments", async () => {
  const oneReq = {
    user: {
      purchasedCourses: [{ courseId: 1, progress: { completedLessons: [1, 2, 3, 4, 5] } }],
    },
  };
  const oneOutcome = response();
  await getCertificates(oneReq, oneOutcome.res);

  assert.equal(courseQueryCount, 1);
  assert.equal(oneOutcome.state.body.courses.length, 1);
  assert.equal(oneOutcome.state.body.courses[0].isCompleted, true);

  courseQueryCount = 0;

  // Enrollment order intentionally descending while SQLite returns ascending primary key order.
  const twentyEnrollments = Array.from({ length: 20 }, (_, index) => {
    const courseId = 20 - index;
    return {
      courseId,
      progress: {
        completedLessons: courseId % 2 === 0 ? [1, 2, 3, 4, 5] : [1, 2],
      },
    };
  });

  const twentyOutcome = response();
  await getCertificates({ user: { purchasedCourses: twentyEnrollments } }, twentyOutcome.res);

  assert.equal(courseQueryCount, 1);
  assert.deepEqual(twentyOutcome.state.body.stats, {
    totalEnrolled: 20,
    completed: 10,
    certificatesEarned: 10,
    inProgress: 10,
  });
  assert.deepEqual(
    twentyOutcome.state.body.courses.map((c) => c.courseId),
    twentyEnrollments.map((e) => e.courseId),
  );
});

test("getCertificates loads remaining courses when one record is missing", async () => {
  const req = {
    user: {
      purchasedCourses: [
        { courseId: "1", progress: { completedLessons: [1, 2, 3, 4, 5] } },
        { courseId: 9999, courseTitle: "Deleted Course", progress: { completedLessons: [1, 2] } },
        { courseId: 2, progress: { completedLessons: [1] } },
      ],
    },
  };

  const { state, res } = response();
  await getCertificates(req, res);

  assert.equal(courseQueryCount, 1);
  assert.deepEqual(state.body.stats, {
    totalEnrolled: 3,
    completed: 1,
    certificatesEarned: 1,
    inProgress: 2,
  });
  assert.deepEqual(state.body.courses, [
    {
      courseId: "1",
      courseTitle: "Course 1",
      courseImage: "/img/1.png",
      category: "Frontend",
      isCompleted: true,
      completedLessons: 5,
      totalLessons: 5,
    },
    {
      courseId: 9999,
      courseTitle: "Deleted Course",
      courseImage: null,
      category: "General",
      isCompleted: false,
      completedLessons: 2,
      totalLessons: 10,
    },
    {
      courseId: 2,
      courseTitle: "Course 2",
      courseImage: "/img/2.png",
      category: "Backend",
      isCompleted: false,
      completedLessons: 1,
      totalLessons: 5,
    },
  ]);
});
