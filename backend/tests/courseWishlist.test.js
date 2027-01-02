import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import jwt from "jsonwebtoken";
import { UniqueConstraintError } from "sequelize";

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

const { User, Course, CourseWishlist } = await import("../models/modelAssociations.js");
const { default: courseRoutes } = await import("../routes/courseRoutes.js");
const { errorHandler } = await import("../middleware/errorMiddleware.js");

const originalJwtSecret = process.env.JWT_SECRET;
const runtimeTestSecret = crypto.randomBytes(32).toString("hex");

const app = express();
app.use(express.json());
app.use("/api/courses", courseRoutes);
app.use(errorHandler);

const dispatch = (method, path, { headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const req = new PassThrough();
    req.method = method;
    req.url = path;
    req.originalUrl = path;
    req.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    req.connection = { remoteAddress: "127.0.0.1" };
    req.socket = req.connection;

    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    if (payload) {
      req.headers["content-type"] = "application/json";
      req.headers["content-length"] = String(payload.length);
      req.end(payload);
    } else {
      req.end();
    }

    const res = new EventEmitter();
    const resHeaders = {};
    const chunks = [];
    res.statusCode = 200;
    res.headersSent = false;
    res.locals = {};
    res.setHeader = (name, value) => {
      resHeaders[name.toLowerCase()] = value;
    };
    res.getHeader = (name) => resHeaders[name.toLowerCase()];
    res.getHeaders = () => ({ ...resHeaders });
    res.hasHeader = (name) => name.toLowerCase() in resHeaders;
    res.removeHeader = (name) => {
      delete resHeaders[name.toLowerCase()];
    };
    res.writeHead = (statusCode, headersArg) => {
      res.statusCode = statusCode;
      if (headersArg && typeof headersArg === "object") {
        for (const [k, v] of Object.entries(headersArg)) res.setHeader(k, v);
      }
      return res;
    };
    res.write = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) res.write(chunk);
      res.headersSent = true;
      res.finished = true;
      const text = Buffer.concat(chunks).toString("utf8");
      let json = null;
      if (text) {
        try {
          json = JSON.parse(text);
        } catch {
          json = null;
        }
      }
      res.emit("finish");
      resolve({ status: res.statusCode, headers: resHeaders, text, body: json });
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
    });
  });

const signUserToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "1h" });

const seedLearner = async (suffix) =>
  User.create({
    name: `Learner ${suffix}`,
    email: `learner-${suffix}-${Date.now()}-${Math.random()}@example.com`,
    password: "hashed-password",
    role: "user",
    purchasedCourses: [],
  });

const seedCourse = async (overrides = {}) =>
  Course.create({
    title: "Course Title",
    category: "Development",
    level: "Beginner",
    lessons: "4 lessons",
    lessonsCount: 4,
    price: "₹499",
    priceValue: 499,
    currency: "INR",
    rating: 4.7,
    students: "100 students",
    studentsCount: 100,
    image: "/course.png",
    status: "published",
    ...overrides,
  });

before(async () => {
  process.env.JWT_SECRET = runtimeTestSecret;
  await sequelize.authenticate();
  await sequelize.query("PRAGMA foreign_keys = ON;");
  await sequelize.sync({ force: true });
});

beforeEach(async () => {
  await CourseWishlist.destroy({ where: {} });
  await Course.destroy({ where: {} });
  await User.destroy({ where: {} });
});

after(async () => {
  await sequelize.close();
  if (originalJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = originalJwtSecret;
  }
});

test("wishlist endpoints require authentication", async () => {
  const [listRes, addRes, removeRes] = await Promise.all([
    dispatch("GET", "/api/courses/wishlist"),
    dispatch("POST", "/api/courses/wishlist/1"),
    dispatch("DELETE", "/api/courses/wishlist/1"),
  ]);

  assert.equal(listRes.status, 401);
  assert.equal(addRes.status, 401);
  assert.equal(removeRes.status, 401);
});

test("wishlist enforces per-learner uniqueness at DB and endpoint levels without side effects", async () => {
  const learner = await seedLearner("unique");
  const token = signUserToken(learner);
  const course = await seedCourse({ title: "SQLite Persistence Course" });

  const firstRes = await dispatch("POST", `/api/courses/wishlist/${course.id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(firstRes.status, 201);
  assert.equal(firstRes.body.success, true);
  assert.equal(firstRes.body.isSaved, true);

  // Repeat POST via API does not duplicate
  const duplicateRes = await dispatch("POST", `/api/courses/wishlist/${course.id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(duplicateRes.status, 200);
  assert.equal(duplicateRes.body.isSaved, true);

  const count = await CourseWishlist.count({
    where: { userId: learner.id, courseId: course.id },
  });
  assert.equal(count, 1);

  // Persistence-layer unique index rejects duplicate insert directly
  await assert.rejects(
    CourseWishlist.create({ userId: learner.id, courseId: course.id }),
    UniqueConstraintError,
  );

  // Wishlist actions do not enroll or create purchases
  const reloadedLearner = await User.findByPk(learner.id);
  assert.deepEqual(reloadedLearner.purchasedCourses, []);
});

test("wishlist enforces strict learner ownership across list and delete", async () => {
  const learnerA = await seedLearner("owner-a");
  const learnerB = await seedLearner("owner-b");
  const tokenA = signUserToken(learnerA);
  const tokenB = signUserToken(learnerB);

  const course = await seedCourse({ title: "Owned Wishlist Course" });

  const addRes = await dispatch("POST", `/api/courses/wishlist/${course.id}`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(addRes.status, 201);

  // Learner B sees an empty wishlist
  const listBRes = await dispatch("GET", "/api/courses/wishlist", {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(listBRes.status, 200);
  assert.equal(listBRes.body.courses.length, 0);

  // Learner B trying to delete courseId cannot delete Learner A's wishlist entry
  const deleteBRes = await dispatch("DELETE", `/api/courses/wishlist/${course.id}`, {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(deleteBRes.status, 200);
  assert.equal(deleteBRes.body.removed, false);

  // Learner A still sees their saved course
  const listARes = await dispatch("GET", "/api/courses/wishlist", {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(listARes.status, 200);
  assert.equal(listARes.body.courses.length, 1);
  assert.equal(listARes.body.courses[0].id, course.id);
  assert.equal(listARes.body.courses[0].isAvailable, true);

  // Learner B can save the same course independently
  const addBRes = await dispatch("POST", `/api/courses/wishlist/${course.id}`, {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(addBRes.status, 201);

  // Learner A removes their own entry; Learner B keeps theirs
  const deleteARes = await dispatch("DELETE", `/api/courses/wishlist/${course.id}`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(deleteARes.status, 200);

  const afterA = await dispatch("GET", "/api/courses/wishlist", {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  const afterB = await dispatch("GET", "/api/courses/wishlist", {
    headers: { Authorization: `Bearer ${tokenB}` },
  });

  assert.equal(afterA.body.courses.length, 0);
  assert.equal(afterB.body.courses.length, 1);
});

test("wishlist paginates saved courses and redacts disabled or deleted courses safely", async () => {
  const learner = await seedLearner("pagination");
  const token = signUserToken(learner);

  const publishedCourses = [];
  for (let i = 1; i <= 3; i += 1) {
    publishedCourses.push(await seedCourse({ title: `Published Course ${i}` }));
  }
  const hiddenCourse = await seedCourse({
    title: "Hidden Unpublished Course",
    status: "disabled",
    priceValue: 1999,
  });

  // Cannot add disabled/unpublished course
  const addHiddenRes = await dispatch("POST", `/api/courses/wishlist/${hiddenCourse.id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(addHiddenRes.status, 404);

  for (const item of publishedCourses) {
    const res = await dispatch("POST", `/api/courses/wishlist/${item.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 201);
  }

  // Course 2 later becomes disabled
  await Course.update({ status: "disabled" }, { where: { id: publishedCourses[1].id } });

  // Page 1 (limit 2)
  const page1Res = await dispatch("GET", "/api/courses/wishlist?page=1&limit=2", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(page1Res.status, 200);
  assert.equal(page1Res.body.courses.length, 2);
  assert.deepEqual(page1Res.body.pagination, {
    page: 1,
    limit: 2,
    total: 3,
    totalPages: 2,
    hasNextPage: true,
    hasPrevPage: false,
  });

  // Page 2 (limit 2)
  const page2Res = await dispatch("GET", "/api/courses/wishlist?page=2&limit=2", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(page2Res.status, 200);
  assert.equal(page2Res.body.courses.length, 1);

  // Disabled course is flagged unavailable with no secret metadata leaked
  const allRes = await dispatch("GET", "/api/courses/wishlist?page=1&limit=10", {
    headers: { Authorization: `Bearer ${token}` },
  });
  const disabledEntry = allRes.body.courses.find((entry) => entry.id === publishedCourses[1].id);
  assert.ok(disabledEntry);
  assert.equal(disabledEntry.isAvailable, false);
  assert.equal(disabledEntry.unavailable, true);
  assert.equal("title" in disabledEntry, false);
  assert.equal("priceValue" in disabledEntry, false);

  // Learner can remove the unavailable entry
  const cleanupRes = await dispatch("DELETE", `/api/courses/wishlist/${publishedCourses[1].id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(cleanupRes.status, 200);

  const remainingCount = await CourseWishlist.count({ where: { userId: learner.id } });
  assert.equal(remainingCount, 2);
});
