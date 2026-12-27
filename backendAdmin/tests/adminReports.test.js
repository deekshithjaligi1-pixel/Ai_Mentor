import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { Op } from "sequelize";

process.env.NODE_ENV = "test";

const { Admin, Report } = await import("../models/index.js");
const { CourseReports } = await import("../models/CourseReports.js");
const { protectAdmin } = await import("../middleware/adminAuthMiddleware.js");
const { getAllCourseReports } = await import("../controllers/courseReportsController.js");
const { getAllReports } = await import("../controllers/dataController.js");

const SECRET = "test-secret";
const origAdminFind = Admin.findByPk;
const origCourseFind = CourseReports.findAndCountAll;
const origReportFind = Report.findAndCountAll;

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

beforeEach(() => {
  process.env.JWT_SECRET = SECRET;
  Admin.findByPk = origAdminFind;
  CourseReports.findAndCountAll = origCourseFind;
  Report.findAndCountAll = origReportFind;
});

after(() => {
  Admin.findByPk = origAdminFind;
  CourseReports.findAndCountAll = origCourseFind;
  Report.findAndCountAll = origReportFind;
});

test("protectAdmin blocks missing token (401) and suspended admin (403)", async () => {
  const m1 = mockRes();
  await protectAdmin({ headers: {} }, m1.res, () => {});
  assert.equal(m1.out.statusCode, 401);

  Admin.findByPk = async () => ({ id: "a1", status: "on-hold" });
  const token = jwt.sign({ id: "a1" }, SECRET);
  const m2 = mockRes();
  await protectAdmin({ headers: { authorization: `Bearer ${token}` } }, m2.res, () => {});
  assert.equal(m2.out.statusCode, 403);
});

test("models define indexes for createdAt and (status, createdAt)", () => {
  assert.deepEqual(
    CourseReports.options.indexes.map((i) => i.fields),
    [["createdAt"], ["status", "createdAt"]],
  );
  assert.deepEqual(
    Report.options.indexes.map((i) => i.fields),
    [["createdAt"], ["status", "createdAt"]],
  );
});

test("getAllCourseReports rejects invalid limit, status, and date ranges with 400", async () => {
  for (const query of [
    { limit: "101" },
    { status: "unknown" },
    { startDate: "2026-12-10", endDate: "2026-12-01" },
  ]) {
    const { res, out } = mockRes();
    await getAllCourseReports({ query }, res);
    assert.equal(out.statusCode, 400);
    assert.equal(out.body.success, false);
  }
});

test("getAllCourseReports filters by status/UTC dates and returns deterministic pagination", async () => {
  let usedQuery = null;
  CourseReports.findAndCountAll = async (q) => {
    usedQuery = q;
    return { count: 25, rows: [{ id: "r1", status: "pending" }] };
  };

  const { res, out } = mockRes();
  await getAllCourseReports(
    {
      query: {
        page: "2",
        limit: "10",
        status: "pending",
        startDate: "2026-12-01",
        endDate: "2026-12-12",
      },
    },
    res,
  );

  assert.equal(out.statusCode, 200);
  assert.equal(usedQuery.limit, 10);
  assert.equal(usedQuery.offset, 10);
  assert.deepEqual(usedQuery.order, [
    ["createdAt", "DESC"],
    ["id", "DESC"],
  ]);
  assert.equal(usedQuery.where.createdAt[Op.gte].toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(usedQuery.where.createdAt[Op.lte].toISOString(), "2026-12-12T23:59:59.999Z");
  assert.deepEqual(out.body.pagination, {
    page: 2,
    limit: 10,
    total: 25,
    totalPages: 3,
    hasNextPage: true,
    hasPrevPage: true,
  });
});

test("getAllCourseReports and getAllReports handle empty results safely", async () => {
  CourseReports.findAndCountAll = async () => ({ count: 0, rows: [] });
  Report.findAndCountAll = async () => ({ count: 0, rows: [] });

  const c = mockRes();
  await getAllCourseReports({ query: {} }, c.res);
  assert.equal(c.out.statusCode, 200);
  assert.deepEqual(c.out.body.data, []);
  assert.equal(c.out.body.pagination.total, 0);

  const r = mockRes();
  await getAllReports({ query: { status: "resolved" } }, r.res);
  assert.equal(r.out.statusCode, 200);
  assert.deepEqual(r.out.body.data, []);
  assert.equal(r.out.body.pagination.total, 0);
});
