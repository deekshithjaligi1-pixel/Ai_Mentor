import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";

const { User, Course } = await import("../models/index.js");
const { getAllEnrollments } = await import("../controllers/dataController.js");

const originalUserFindAll = User.findAll;
const originalCourseFindAll = Course.findAll;

const mockRes = () => {
  const out = { statusCode: 200, body: null };

  return {
    out,
    res: {
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(body) {
        out.body = body;
        return this;
      },
    },
  };
};

const fixedNow = new Date("2026-12-18T12:00:00.000Z");

const makeUser = (id, purchasedCourses) => ({
  id,
  purchasedCourses,
  email: `${id}@test.com`,
  name: id,
});

const makeCourse = () => ({
  id: 101,
  priceValue: 500,
  title: "Test Course",
});

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: fixedNow });

  User.findAll = async () => [];
  Course.findAll = async () => [makeCourse()];
});

afterEach(() => {
  User.findAll = originalUserFindAll;
  Course.findAll = originalCourseFindAll;

  mock.timers.reset();
});

test("counts recent lesson views even without course-level activity", async () => {
  const recent = new Date(fixedNow.getTime() - 24 * 60 * 60 * 1000).toISOString();

  User.findAll = async () => [
    makeUser("asha", [
      {
        courseId: 101,
        progress: {
          lessonData: {
            lesson1: { watchHistory: { lastWatched: recent } },
            lesson2: { watchHistory: { lastWatched: recent } },
          },
        },
      },
    ]),
  ];

  const { res, out } = mockRes();
  await getAllEnrollments({ query: { type: "stats" } }, res);

  assert.equal(out.statusCode, 200);
  assert.equal(out.body.data.activeUsers, 1);
  assert.equal(out.body.data.totalEnrollments, 1);
  assert.equal(out.body.data.totalRevenue, 500);
});

test("counts activity exactly seven days old", async () => {
  const exactlySevenDaysAgo = new Date(fixedNow.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  User.findAll = async () => [
    makeUser("ravi", [
      {
        courseId: 101,
        progress: { lastWatched: exactlySevenDaysAgo },
      },
    ]),
  ];

  const { res, out } = mockRes();
  await getAllEnrollments({ query: { type: "stats" } }, res);

  assert.equal(out.body.data.activeUsers, 1);
});

test("counts each learner only once across multiple courses and lessons", async () => {
  const recent = new Date(fixedNow.getTime() - 24 * 60 * 60 * 1000).toISOString();

  User.findAll = async () => [
    makeUser("asha", [
      {
        courseId: 101,
        progress: {
          lastWatched: recent,
          lessonData: {
            lesson1: { watchHistory: { lastWatched: recent } },
            lesson2: { watchHistory: { lastWatched: recent } },
          },
        },
      },
      {
        courseId: 102,
        progress: {
          lessonData: {
            lesson3: { watchHistory: { lastWatched: recent } },
          },
        },
      },
    ]),
  ];

  const { res, out } = mockRes();
  await getAllEnrollments({ query: { type: "stats" } }, res);

  assert.equal(out.body.data.activeUsers, 1);
  assert.equal(out.body.data.totalEnrollments, 2);
});

test("does not count old, future, or invalid activity dates", async () => {
  const old = new Date(fixedNow.getTime() - 9 * 24 * 60 * 60 * 1000).toISOString();

  const future = new Date(fixedNow.getTime() + 60 * 60 * 1000).toISOString();

  User.findAll = async () => [
    makeUser("meera", [
      {
        courseId: 101,
        progress: {
          lastWatched: old,
          lessonData: {
            lesson1: { watchHistory: { lastWatched: old } },
          },
        },
      },
    ]),
    makeUser("future", [
      {
        courseId: 101,
        progress: { lastWatched: future },
      },
    ]),
    makeUser("invalid", [
      {
        courseId: 101,
        progress: {
          lastWatched: "not-a-date",
          lessonData: {
            lesson1: { watchHistory: { lastWatched: "invalid" } },
          },
        },
      },
    ]),
  ];

  const { res, out } = mockRes();
  await getAllEnrollments({ query: { type: "stats" } }, res);

  assert.equal(out.body.data.activeUsers, 0);
  assert.equal(out.body.data.totalEnrollments, 3);
  assert.equal(out.body.data.totalRevenue, 1500);
});
