import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.TEST_DB_DIALECT = "sqlite";
process.env.TEST_DB_STORAGE = ":memory:";

const { Course } = await import("../models/index.js");
const sequelize = Course.sequelize;

if (sequelize.getDialect() !== "sqlite") {
  throw new Error("These tests must run with SQLite.");
}

const { createCourse } = await import("../controllers/courseController.js");

const createResponse = () => {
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

const makeReq = (body) => ({
  body: { title: "Test Course", ...body },
  id: "test-request-id",
  method: "POST",
  originalUrl: "/api/admin/courses",
});

const createAndCheckInvalidCategory = async (body) => {
  const { state, res } = createResponse();

  await createCourse(makeReq(body), res);

  assert.equal(state.statusCode, 400);
  assert.equal(await Course.count(), 0);
};

before(async () => {
  await sequelize.authenticate();
  await sequelize.sync({ force: true });
});

beforeEach(async () => {
  await Course.destroy({ where: {} });
});
after(async () => {
  await sequelize.close();
});

test("createCourse rejects a missing category without inserting a course", async () => {
  await createAndCheckInvalidCategory({});
});

test("createCourse rejects a null category without inserting a course", async () => {
  await createAndCheckInvalidCategory({ category: null });
});

test("createCourse rejects a whitespace-only category without inserting a course", async () => {
  await createAndCheckInvalidCategory({ category: "   \t  " });
});

test("createCourse rejects a non-string category without inserting a course", async () => {
  await createAndCheckInvalidCategory({ category: 123 });
});

test("createCourse rejects a category longer than 255 characters", async () => {
  await createAndCheckInvalidCategory({ category: "A".repeat(256) });
});

test("createCourse trims a valid multilingual category", async () => {
  const { state, res } = createResponse();

  await createCourse(makeReq({ category: "  कंप्यूटर विज्ञान  " }), res);

  assert.equal(state.statusCode, 201);
  assert.equal(state.body.data.category, "कंप्यूटर विज्ञान");
  assert.equal(await Course.count(), 1);
});

test("createCourse preserves internal spaces in a valid category", async () => {
  const { state, res } = createResponse();

  await createCourse(makeReq({ category: "  Web Development  Basics  " }), res);

  assert.equal(state.statusCode, 201);
  assert.equal(state.body.data.category, "Web Development  Basics");
  assert.equal(await Course.count(), 1);
});
