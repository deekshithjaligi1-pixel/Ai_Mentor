import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";

const associations = await import("../models/modelAssociations.js");
const { Course, Module, Lesson, LessonContent, CourseWishlist } = associations;
const { sequelize } = await import("../config/db.js");
const { addLessonsSchema, updateLessonVideoSchema, getCoursesQuerySchema } =
  await import("../schemas/courseSchema.js");
const { Op } = await import("sequelize");
const validate = (await import("../middleware/validate.js")).default;
const { protect, admin } = await import("../middleware/authMiddleware.js");
const {
  addCourse,
  addLessons,
  addModules,
  deleteCourse,
  getCourseById,
  getCourseLearningData,
  getCourses,
  getMyCourses,
  getStatsCards,
  updateLessonVideo,
  getRecommendedCourses,
  addCourseToWishlist,
  removeCourseFromWishlist,
  getWishlist,
} = await import("../controllers/courseController.js");

const originals = {
  courseFindAndCountAll: Course.findAndCountAll,
  courseFindByPk: Course.findByPk,
  courseFindAll: Course.findAll,
  moduleFindOne: Module.findOne,
  courseCount: Course.count,
  courseCreate: Course.create,
  courseDestroy: Course.destroy,
  moduleFindAll: Module.findAll,
  moduleMax: Module.max,
  moduleCreate: Module.create,
  lessonFindByPk: Lesson.findByPk,
  lessonFindAll: Lesson.findAll,
  lessonMax: Lesson.max,
  lessonCreate: Lesson.create,
  transaction: sequelize.transaction,
  wishlistFindOrCreate: CourseWishlist.findOrCreate,
  wishlistFindOne: CourseWishlist.findOne,
  wishlistDestroy: CourseWishlist.destroy,
  wishlistFindAndCountAll: CourseWishlist.findAndCountAll,
};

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

const course = (overrides = {}) => ({
  id: 1,
  title: "Testing Course",
  category: "Development",
  categoryColor: "blue",
  level: "Beginner",
  lessons: "2 lessons",
  lessonsCount: null,
  price: "₹499",
  priceValue: 499,
  currency: "INR",
  rating: 4.5,
  students: "10 students",
  studentsCount: 10,
  image: "/course.png",
  isBookmarked: false,
  status: "published",
  ...overrides,
});

beforeEach(() => {
  Course.findAndCountAll = async () => ({ rows: [], count: 0 });
  Course.findByPk = async () => null;
  Course.findAll = async () => [];
  Course.count = async () => 0;
  Course.create = async (data) => ({ id: 1, ...data });
  Course.destroy = async () => 0;
  CourseWishlist.findOrCreate = async () => [{ id: 1, userId: "user-1", courseId: 1 }, true];
  CourseWishlist.findOne = async () => null;
  CourseWishlist.destroy = async () => 1;
  CourseWishlist.findAndCountAll = async () => ({
    rows: [],
    count: 0,
  });
  Module.findAll = async () => [];
  Module.findOne = async () => ({ id: 10, courseId: 1 });
  Module.max = async () => 0;
  Module.create = async (data) => ({ id: 1, ...data });
  Lesson.findByPk = async () => null;
  Lesson.findAll = async () => [];
  Lesson.max = async () => 0;
  Lesson.create = async (data) => ({ id: 1, ...data });
});

after(() => {
  Course.findAndCountAll = originals.courseFindAndCountAll;
  Course.findByPk = originals.courseFindByPk;
  Course.findAll = originals.courseFindAll;
  Course.count = originals.courseCount;
  Course.create = originals.courseCreate;
  Course.destroy = originals.courseDestroy;
  Module.findAll = originals.moduleFindAll;
  Module.findOne = originals.moduleFindOne;
  Module.max = originals.moduleMax;
  Module.create = originals.moduleCreate;
  Lesson.findByPk = originals.lessonFindByPk;
  Lesson.findAll = originals.lessonFindAll;
  Lesson.max = originals.lessonMax;
  Lesson.create = originals.lessonCreate;
  CourseWishlist.findOrCreate = originals.wishlistFindOrCreate;
  CourseWishlist.findOne = originals.wishlistFindOne;
  CourseWishlist.destroy = originals.wishlistDestroy;
  CourseWishlist.findAndCountAll = originals.wishlistFindAndCountAll;
  sequelize.transaction = originals.transaction;
});

test("getCourses sanitizes pagination and returns only formatted published courses", async () => {
  let query;
  Course.findAndCountAll = async (options) => {
    query = options;
    return { rows: [course()], count: 1 };
  };
  const { state, res } = response();
  await getCourses({ query: { page: "-4", limit: "0" } }, res);
  assert.deepEqual(query, {
    where: { status: "published" },
    order: [
      ["createdAt", "ASC"],
      ["id", "ASC"],
    ],
    limit: 10,
    offset: 0,
  });
  assert.equal(state.body.length, 1);
  assert.equal(state.body[0].lessonsCount, 2);
  assert.equal("status" in state.body[0], false);
});

test("getCourseById returns 404 for missing and 403 for unpublished courses", async () => {
  let outcome = response();
  await getCourseById({ params: { id: "99" } }, outcome.res);
  assert.equal(outcome.state.statusCode, 404);
  assert.deepEqual(outcome.state.body, {
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "Course not found",
      details: [],
    },
  });

  Course.findByPk = async () => course({ status: "disabled" });
  outcome = response();
  await getCourseById({ params: { id: "1" } }, outcome.res);
  assert.equal(outcome.state.statusCode, 403);
});

test("getCourseById returns a formatted published course", async () => {
  Course.findByPk = async (id) => {
    assert.equal(id, "1");
    return course();
  };
  const { state, res } = response();
  await getCourseById({ params: { id: 1 } }, res);
  assert.equal(state.statusCode, 200);
  assert.equal(state.body.id, 1);
  assert.equal(state.body.lessonsCount, 2);
});

test("getMyCourses returns empty without purchases and queries only owned published IDs", async () => {
  let outcome = response();
  await getMyCourses({ user: { purchasedCourses: [] } }, outcome.res);
  assert.deepEqual(outcome.state.body, []);

  let query;
  Course.findAll = async (options) => {
    query = options;
    return [
      course({ id: "2", modules: [{ lessons: [{ duration: "45 min" }, { duration: "30 min" }] }] }),
    ];
  };
  outcome = response();
  await getMyCourses({ user: { purchasedCourses: [{ courseId: 2 }] } }, outcome.res);
  assert.deepEqual(query.where, { id: ["2"], status: "published" });
  assert.equal(outcome.state.body[0].id, "2");
  assert.equal(outcome.state.body[0].duration, "1h 15m");
  assert.equal(query.include[0].as, "modules");
  assert.equal(query.include[0].include[0].as, "lessons");
  assert.equal("priceValue" in outcome.state.body[0], false);
});

test("learning data blocks missing, disabled, deleted, and unowned paid courses", async () => {
  let outcome = response();
  await getCourseLearningData(
    { params: { id: "1" }, user: { role: "user", purchasedCourses: [] } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 404);

  for (const [status, expected] of [
    ["disabled", 403],
    ["deleted", 404],
  ]) {
    Course.findByPk = async () => course({ status });
    outcome = response();
    await getCourseLearningData(
      { params: { id: "1" }, user: { role: "user", purchasedCourses: [] } },
      outcome.res,
    );
    assert.equal(outcome.state.statusCode, expected);
  }

  Course.findByPk = async () => course({ priceValue: 499 });
  outcome = response();
  await getCourseLearningData(
    { params: { id: "1" }, user: { role: "user", purchasedCourses: [] } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 403);
  assert.match(outcome.state.body.error.message, /purchase\/enroll/);
});

test("learning data permits an owner, admin, and free course", async () => {
  const scenarios = [
    { user: { role: "user", purchasedCourses: [{ courseId: 1 }] }, priceValue: 499 },
    { user: { role: "admin", purchasedCourses: [] }, priceValue: 499 },
    { user: { role: "user", purchasedCourses: [] }, priceValue: 0 },
  ];
  for (const scenario of scenarios) {
    Course.findByPk = async () => course({ priceValue: scenario.priceValue });
    Module.findAll = async () => [];
    const { state, res } = response();
    await getCourseLearningData({ params: { id: "1" }, user: scenario.user }, res);
    assert.equal(state.statusCode, 200);
    assert.deepEqual(state.body.modules, []);
    assert.equal(state.body.currentLesson, null);
  }
});

test("learning data rejects unpurchased ₹1 course", async () => {
  Course.findByPk = async () => course({ priceValue: 1 });
  const outcome = response();
  await getCourseLearningData(
    { params: { id: "1" }, user: { role: "user", purchasedCourses: [] } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 403);
  assert.match(outcome.state.body.error.message, /purchase\/enroll/);
});

test("learning data returns ordered modules, lessons, content, and first current lesson", async () => {
  Course.findByPk = async () => course();
  Module.findAll = async (options) => {
    assert.deepEqual(options.order, [
      ["order", "ASC"],
      ["createdAt", "ASC"],
      ["id", "ASC"],
    ]);
    Module.findOne = async () => ({ id: 10, courseId: 1 });
    return [{ id: 10, title: "Module One" }];
  };
  Lesson.findAll = async (options) => {
    assert.equal(options.where.moduleId, 10);
    assert.equal(options.include[0].model, LessonContent);
    return [
      {
        id: 20,
        title: "Lesson One",
        duration: "5 mins",
        type: "video",
        content: { introduction: "Intro", keyConcepts: ["A"] },
      },
    ];
  };
  const { state, res } = response();
  await getCourseLearningData(
    { params: { id: "1" }, user: { role: "user", purchasedCourses: [{ courseId: 1 }] } },
    res,
  );
  assert.equal(state.body.modules[0].lessons[0].content.introduction, "Intro");
  assert.equal(state.body.currentLesson.module, "Module One");
  assert.equal(state.body.currentLesson.id, 20);
});

const learningModules = [
  { id: 10, title: "Empty" },
  { id: 11, title: "Current title" },
  { id: 12, title: "Final module" },
  { id: 13, title: "Trailing empty" },
];

const setupLearningSyllabus = () => {
  Course.findByPk = async () => course();
  Module.findAll = async () => learningModules;
  Lesson.findAll = async ({ where: { moduleId } }) =>
    ({
      11: [
        { id: 20, title: "First", completed: true },
        { id: 21, title: "Updated lesson", completed: true },
      ],
      12: [{ id: 22, title: "Last" }],
    })[moduleId] || [];
};

const openLearningCourse = async (purchasedCourses) => {
  const { state, res } = response();
  await getCourseLearningData(
    { params: { id: "1" }, user: { role: "user", purchasedCourses } },
    res,
  );
  assert.equal(state.statusCode, 200);
  return state.body;
};

test("learning data selects the learner's saved unfinished lesson or syllabus fallback", async () => {
  setupLearningSyllabus();
  const scenarios = [
    { name: "first visit and empty modules", progress: undefined, id: 20, module: "Current title" },
    {
      name: "saved unfinished lesson with renamed module",
      progress: {
        currentLesson: { lessonId: "21", moduleTitle: "Old title", title: "Old lesson" },
      },
      id: 21,
      module: "Current title",
    },
    {
      name: "saved completed lesson",
      progress: { currentLesson: { lessonId: 21 }, completedLessons: [{ lessonId: "21" }] },
      id: 20,
      module: "Current title",
    },
    {
      name: "removed saved lesson",
      progress: { currentLesson: { lessonId: 99 }, completedLessons: [{ lessonId: 20 }] },
      id: 21,
      module: "Current title",
    },
    {
      name: "all completed",
      progress: { completedLessons: [20, "21", 22].map((lessonId) => ({ lessonId })) },
      id: 22,
      module: "Final module",
    },
    {
      name: "missing completed lessons",
      progress: { currentLesson: { lessonId: 22 } },
      id: 22,
      module: "Final module",
    },
    {
      name: "missing current lesson",
      progress: { completedLessons: null },
      id: 20,
      module: "Current title",
    },
  ];
  for (const { name, progress, id, module } of scenarios) {
    const body = await openLearningCourse([{ courseId: "1", progress }]);
    assert.equal(body.currentLesson.id, id, name);
    assert.equal(body.currentLesson.module, module, name);
    assert.deepEqual(
      body.modules.map((item) => item.id),
      [10, 11, 12, 13],
    );
    if (id === 21) assert.equal(body.currentLesson.title, "Updated lesson");
  }
});

test("learning data ignores other courses' progress and foreign saved lessons", async () => {
  setupLearningSyllabus();
  const body = await openLearningCourse([
    {
      courseId: 2,
      progress: { currentLesson: { lessonId: 22 }, completedLessons: [{ lessonId: 20 }] },
    },
    { courseId: 1, progress: { currentLesson: { lessonId: 99 } } },
  ]);
  assert.equal(body.currentLesson.id, 20);
  assert.equal(body.currentLesson.module, "Current title");
});

test("learning data keeps learners' saved positions separate without mutating progress", async () => {
  setupLearningSyllabus();
  const learners = [
    [
      {
        courseId: 1,
        progress: { currentLesson: { lessonId: 21 }, completedLessons: [{ lessonId: 20 }] },
      },
    ],
    [{ courseId: 1, progress: { currentLesson: { lessonId: 22 }, completedLessons: [] } }],
  ];
  const before = structuredClone(learners);
  for (const [index, purchasedCourses] of learners.entries()) {
    const body = await openLearningCourse(purchasedCourses);
    assert.equal(body.currentLesson.id, index === 0 ? 21 : 22);
    assert.equal(body.currentLesson.module, index === 0 ? "Current title" : "Final module");
  }
  assert.deepEqual(learners, before);
});

test("learning data returns null for a syllabus with only empty modules", async () => {
  setupLearningSyllabus();
  Lesson.findAll = async () => [];
  const body = await openLearningCourse([
    { courseId: 1, progress: { currentLesson: { lessonId: 20 } } },
  ]);
  assert.equal(body.currentLesson, null);
});

test("getStatsCards returns the published course count", async () => {
  Course.count = async (options) => {
    assert.deepEqual(options, { where: { status: "published" } });
    return 7;
  };
  const { state, res } = response();
  await getStatsCards({}, res);
  assert.deepEqual(state.body, {
    totalCourses: 7,
    completedCourses: 0,
    hoursLearned: 0,
    certificates: 0,
  });
});

test("addCourse forces published status and deleteCourse handles missing and deleted courses", async () => {
  let created;
  Course.create = async (data) => {
    created = data;
    return { id: 5, ...data };
  };
  let outcome = response();
  await addCourse(
    { body: { title: "New", category: "Dev", priceValue: 20, status: "disabled" } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 201);
  assert.equal(created.status, "published");

  outcome = response();
  await deleteCourse({ params: { id: "5" } }, outcome.res);
  assert.equal(outcome.state.statusCode, 404);

  Course.destroy = async ({ where }) => {
    assert.deepEqual(where, { id: "5" });
    return 1;
  };
  outcome = response();
  await deleteCourse({ params: { id: "5" } }, outcome.res);
  assert.deepEqual(outcome.state.body, { message: "Course deleted successfully" });
});

test("addLessons creates all lessons in one transaction", async () => {
  const pending = [];
  const saved = [];
  const transaction = { pending };
  let transactionCompleted = false;

  sequelize.transaction = async (work) => {
    const result = await work(transaction);
    saved.push(...pending);
    transactionCompleted = true;
    return result;
  };
  Lesson.max = async (field, options) => {
    assert.equal(field, "order");
    assert.equal(options.transaction, transaction);
    return 2;
  };
  Lesson.create = async (data, options) => {
    assert.equal(options.transaction, transaction);
    pending.push(data);
    return { id: pending.length, ...data };
  };

  const { state, res } = response();
  await addLessons(
    {
      params: { courseId: "1", moduleId: "10" },
      body: { lessons: [{ title: "Lesson One" }, { title: "Lesson Two", duration: "10 mins" }] },
    },
    res,
  );

  assert.equal(state.statusCode, 201);
  assert.equal(transactionCompleted, true);
  assert.equal(saved.length, 2);
  assert.deepEqual(
    state.body.map(({ order }) => order),
    [3, 4],
  );
  assert.equal(state.body[0].duration, "5 mins");
  assert.equal(state.body[1].duration, "10 mins");
});

test("addLessons rolls back earlier inserts when a later lesson fails", async () => {
  const pending = [];
  const saved = [];
  const transaction = { pending };
  let transactionRolledBack = false;
  let createCalls = 0;

  sequelize.transaction = async (work) => {
    try {
      const result = await work(transaction);
      saved.push(...pending);
      return result;
    } catch (error) {
      pending.length = 0;
      transactionRolledBack = true;
      throw error;
    }
  };
  Lesson.max = async () => 0;
  Lesson.create = async (data, options) => {
    assert.equal(options.transaction, transaction);
    createCalls += 1;
    if (createCalls === 3) throw new Error("Lesson creation failed");
    pending.push(data);
    return { id: createCalls, ...data };
  };

  const { state, res } = response();
  await addLessons(
    {
      params: { courseId: "1", moduleId: "10" },
      body: {
        lessons: [{ title: "Lesson One" }, { title: "Lesson Two" }, { title: "Lesson Three" }],
      },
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
  assert.equal(transactionRolledBack, true);
  assert.deepEqual(saved, []);
  assert.equal(createCalls, 3);
});

test("addLessons rolls back when the order lookup fails", async () => {
  let transactionRolledBack = false;
  let createCalls = 0;
  sequelize.transaction = async (work) => {
    try {
      return await work({});
    } catch (error) {
      transactionRolledBack = true;
      throw error;
    }
  };
  Lesson.max = async () => {
    throw new Error("Order lookup failed");
  };
  Lesson.create = async () => {
    createCalls += 1;
    return {};
  };

  const { state, res } = response();
  await addLessons(
    {
      params: { courseId: "1", moduleId: "10" },
      body: { lessons: [{ title: "Lesson One" }] },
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
  assert.equal(transactionRolledBack, true);
  assert.equal(createCalls, 0);
});

test("addLessons preserves the empty-list success behavior", async () => {
  const transaction = {};
  let transactionCompleted = false;
  let createCalls = 0;
  sequelize.transaction = async (work) => {
    const result = await work(transaction);
    transactionCompleted = true;
    return result;
  };
  Lesson.max = async (_field, options) => {
    assert.equal(options.transaction, transaction);
    return null;
  };
  Lesson.create = async () => {
    createCalls += 1;
    return {};
  };

  const { state, res } = response();
  await addLessons(
    {
      params: { courseId: "1", moduleId: "10" },
      body: { lessons: [] },
    },
    res,
  );

  assert.equal(state.statusCode, 201);
  assert.deepEqual(state.body, []);
  assert.equal(transactionCompleted, true);
  assert.equal(createCalls, 0);
});

test("addLessons route validation rejects invalid input before the controller runs", () => {
  const { state, res } = response();
  let nextCalled = false;
  const req = { body: { lessons: [{ id: "lesson-1", title: "" }] } };

  validate(addLessonsSchema)(req, res, () => {
    nextCalled = true;
  });

  assert.equal(state.statusCode, 400);
  assert.equal(state.body.error.message, "Validation failed");
  assert.equal(nextCalled, false);
});

test("addLessons accepts a module belonging to the requested course", async () => {
  const { res, state } = response();
  const created = [];

  Module.findOne = async (options) => {
    assert.deepEqual(options.where, { id: "10", courseId: "1" });
    return { id: 10, courseId: 1 };
  };
  Lesson.max = async () => 2;
  Lesson.create = async (data) => {
    created.push(data);
    return { id: created.length, ...data };
  };

  await addLessons(
    {
      params: { courseId: "1", moduleId: "10" },
      body: {
        lessons: [{ title: "Lesson One" }, { title: "Lesson Two" }],
      },
    },
    res,
  );

  assert.equal(state.statusCode, 201);
  assert.equal(created.length, 2);
  assert.equal(created[0].order, 3);
  assert.equal(created[1].order, 4);
});

test("addLessons rejects a module belonging to another course", async () => {
  const { res, state } = response();
  let createCalled = false;
  let maxCalled = false;

  Module.findOne = async () => null;
  Lesson.max = async () => {
    maxCalled = true;
    return 0;
  };
  Lesson.create = async () => {
    createCalled = true;
    return {};
  };

  await addLessons(
    {
      params: { courseId: "1", moduleId: "10" },
      body: { lessons: [{ title: "Lesson One" }] },
    },
    res,
  );

  assert.equal(state.statusCode, 404);
  assert.equal(state.body.error.message, "Module not found for the specified course");
  assert.equal(maxCalled, false);
  assert.equal(createCalled, false);
});

test("addModules creates a locked transactional batch with sequential order", async () => {
  const transaction = {};
  const created = [];
  sequelize.transaction = async (work) => work(transaction);
  Course.findByPk = async (id, options) => {
    assert.equal(id, "7");
    assert.equal(options.transaction, transaction);
    assert.equal(options.lock, true);
    return { id: 7 };
  };
  Module.max = async (field, options) => {
    assert.equal(field, "order");
    assert.deepEqual(options.where, { courseId: "7" });
    assert.equal(options.transaction, transaction);
    return 2;
  };
  Module.create = async (data, options) => {
    assert.equal(options.transaction, transaction);
    created.push(data);
    return { id: created.length, ...data };
  };
  const { state, res } = response();
  await addModules(
    { params: { courseId: "7" }, body: { modules: [{ title: " One " }, { title: "Two" }] } },
    res,
  );
  assert.equal(state.statusCode, 201);
  assert.deepEqual(
    created.map(({ title, order }) => ({ title, order })),
    [
      { title: "One", order: 3 },
      { title: "Two", order: 4 },
    ],
  );
});

test("addModules rejects duplicate titles before opening a transaction", async () => {
  let transactionCalls = 0;
  sequelize.transaction = async () => {
    transactionCalls += 1;
  };
  const { state, res } = response();
  await addModules(
    { params: { courseId: "7" }, body: { modules: [{ title: "Intro" }, { title: " intro " }] } },
    res,
  );
  assert.equal(state.statusCode, 400);
  assert.equal(state.body.error.code, "BAD_REQUEST");
  assert.equal(transactionCalls, 0);
});

test("addLessons locks the parent module inside the transaction", async () => {
  const transaction = {};
  let lookupOptions;
  sequelize.transaction = async (work) => work(transaction);
  Module.findOne = async (options) => {
    lookupOptions = options;
    return { id: 10, courseId: 1 };
  };
  Lesson.max = async () => 0;
  Lesson.create = async (data, options) => ({ id: 1, ...data, transaction: options.transaction });
  const { state, res } = response();
  await addLessons(
    { params: { courseId: "1", moduleId: "10" }, body: { lessons: [{ title: "Lesson" }] } },
    res,
  );
  assert.equal(state.statusCode, 201);
  assert.deepEqual(lookupOptions.where, { id: "10", courseId: "1" });
  assert.equal(lookupOptions.transaction, transaction);
  assert.equal(lookupOptions.lock, true);
});

test("addLessons rejects duplicate titles before opening a transaction", async () => {
  let transactionCalls = 0;
  sequelize.transaction = async () => {
    transactionCalls += 1;
  };
  const { state, res } = response();
  await addLessons(
    {
      params: { courseId: "1", moduleId: "10" },
      body: { lessons: [{ title: "Intro" }, { title: " intro " }] },
    },
    res,
  );
  assert.equal(state.statusCode, 400);
  assert.equal(state.body.error.code, "BAD_REQUEST");
  assert.equal(transactionCalls, 0);
});

test("updateLessonVideo updates youtubeUrl and returns the updated lesson", async () => {
  let saved = false;
  const lessonRecord = {
    id: 1,
    moduleId: 10,
    title: "What is React?",
    youtubeUrl: null,
    async save() {
      saved = true;
    },
  };

  Course.findByPk = async (id) => {
    assert.equal(id, "2");
    return course({ id: 2 });
  };
  Lesson.findByPk = async (id) => {
    assert.equal(id, "1");
    return lessonRecord;
  };
  Module.findOne = async (options) => {
    assert.deepEqual(options.where, { id: 10, courseId: 2 });
    return { id: 10, courseId: 2 };
  };

  const { state, res } = response();
  await updateLessonVideo(
    {
      params: { courseId: "2", lessonId: "1" },
      body: { videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    },
    res,
  );

  assert.equal(state.statusCode, 200);
  assert.equal(saved, true);
  assert.equal(lessonRecord.youtubeUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(state.body.youtubeUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
});

test("updateLessonVideo returns 404 for missing course, missing lesson, or course/lesson mismatch", async () => {
  let outcome = response();
  await updateLessonVideo(
    { params: { courseId: "999", lessonId: "1" }, body: { videoUrl: "https://example.com/v" } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 404);
  assert.equal(outcome.state.body.error.message, "Course not found");

  Course.findByPk = async () => course({ id: 2 });
  outcome = response();
  await updateLessonVideo(
    { params: { courseId: "2", lessonId: "999" }, body: { videoUrl: "https://example.com/v" } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 404);
  assert.equal(outcome.state.body.error.message, "Lesson not found");

  let saveCalled = false;
  Lesson.findByPk = async () => ({
    id: 1,
    moduleId: 99,
    async save() {
      saveCalled = true;
    },
  });
  Module.findOne = async () => null;
  outcome = response();
  await updateLessonVideo(
    { params: { courseId: "2", lessonId: "1" }, body: { videoUrl: "https://example.com/v" } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 404);
  assert.equal(outcome.state.body.error.message, "Lesson does not belong to the specified course");
  assert.equal(saveCalled, false);
});

test("updateLessonVideo validation rejects invalid videoUrl", () => {
  const { state, res } = response();
  let nextCalled = false;

  validate(updateLessonVideoSchema)({ body: { videoUrl: "not-a-valid-url" } }, res, () => {
    nextCalled = true;
  });

  assert.equal(state.statusCode, 400);
  assert.equal(state.body.error.message, "Validation failed");
  assert.equal(nextCalled, false);
});

test("updateLessonVideo route middleware blocks unauthenticated and non-admin users", async () => {
  const unauthOutcome = response();
  let unauthNext = false;
  await protect({ headers: {} }, unauthOutcome.res, () => {
    unauthNext = true;
  });
  assert.equal(unauthOutcome.state.statusCode, 401);
  assert.equal(unauthNext, false);

  const nonAdminOutcome = response();
  let adminNext = false;
  admin({ user: { role: "user" } }, nonAdminOutcome.res, () => {
    adminNext = true;
  });
  assert.equal(nonAdminOutcome.state.statusCode, 403);
  assert.equal(adminNext, false);
});
test("getRecommendedCourses ranks category matches first, excludes enrolled, and grounds reasons", async () => {
  let queryOptions;
  Course.findAll = async (options) => {
    queryOptions = options;
    return [
      course({ id: 1, title: "React Basics", category: "Web", level: "Beginner", rating: 4.2 }),
      course({ id: 2, title: "Python Intro", category: "AI", level: "Beginner", rating: 4.8 }),
      course({
        id: 3,
        title: "Advanced React",
        category: "Web",
        level: "Intermediate",
        rating: 4.3,
      }),
    ];
  };

  const { state, res } = response();
  await getRecommendedCourses(
    {
      query: { limit: "2" },
      user: { purchasedCourses: [{ courseId: 1 }] },
    },
    res,
  );

  assert.deepEqual(queryOptions.where, { status: "published" });
  assert.equal(state.statusCode, 200);
  assert.equal(state.body.recommendations.length, 2);
  // Course 1 is excluded (already enrolled); Course 3 matches enrolled "Web" category (+3) > Course 2 (+1 rating)
  assert.equal(state.body.recommendations[0].id, 3);
  assert.equal(state.body.recommendations[0].reason, "Matches your interest in Web");
  assert.equal(state.body.recommendations[1].id, 2);
  assert.equal(state.body.recommendations[1].reason, "Fits your Beginner learning level");
});

test("getRecommendedCourses handles cold-start and all-enrolled empty states", async () => {
  Course.findAll = async () => [
    course({ id: 1, title: "Course A", category: "Web", level: "Beginner", rating: 4.0 }),
  ];

  let outcome = response();
  await getRecommendedCourses({ query: {}, user: { purchasedCourses: [] } }, outcome.res);
  assert.equal(outcome.state.statusCode, 200);
  assert.equal(outcome.state.body.recommendations.length, 1);
  assert.equal(outcome.state.body.recommendations[0].reason, "Beginner-friendly Web course");

  outcome = response();
  await getRecommendedCourses(
    { query: {}, user: { purchasedCourses: [{ courseId: 1 }] } },
    outcome.res,
  );
  assert.equal(outcome.state.statusCode, 200);
  assert.deepEqual(outcome.state.body.recommendations, []);
});

test("getRecommendedCourses route requires authentication", async () => {
  const { state, res } = response();
  let nextCalled = false;
  await protect({ headers: {} }, res, () => {
    nextCalled = true;
  });
  assert.equal(state.statusCode, 401);
  assert.equal(nextCalled, false);
});

test("addCourseToWishlist saves a published course for the authenticated user", async () => {
  let findOrCreateOptions;

  Course.findByPk = async () => course({ id: 1, status: "published" });

  CourseWishlist.findOrCreate = async (options) => {
    findOrCreateOptions = options;
    return [{ id: 1, userId: "user-1", courseId: 1 }, true];
  };

  const { state, res } = response();

  await addCourseToWishlist(
    {
      params: { courseId: "1" },
      user: { id: "user-1" },
    },
    res,
  );

  assert.equal(state.statusCode, 201);
  assert.deepEqual(findOrCreateOptions.where, {
    userId: "user-1",
    courseId: 1,
  });
});

test("addCourseToWishlist returns 200 when the course is already saved", async () => {
  Course.findByPk = async () => course({ id: 1, status: "published" });

  CourseWishlist.findOrCreate = async () => [{ id: 1, userId: "user-1", courseId: 1 }, false];

  const { state, res } = response();

  await addCourseToWishlist(
    {
      params: { courseId: "1" },
      user: { id: "user-1" },
    },
    res,
  );

  assert.equal(state.statusCode, 200);
});

test("addCourseToWishlist handles unique constraint race without duplicating entries", async () => {
  Course.findByPk = async () => course({ id: 1, status: "published" });

  CourseWishlist.findOrCreate = async () => {
    const err = new Error("duplicate");
    err.name = "SequelizeUniqueConstraintError";
    throw err;
  };
  CourseWishlist.findOne = async ({ where }) => {
    assert.deepEqual(where, { userId: "user-1", courseId: 1 });
    return { id: 9, userId: "user-1", courseId: 1 };
  };

  const { state, res } = response();

  await addCourseToWishlist(
    {
      params: { courseId: "1" },
      user: { id: "user-1" },
    },
    res,
  );

  assert.equal(state.statusCode, 200);
  assert.equal(state.body.isSaved, true);
  assert.equal(state.body.wishlistId, 9);
});

test("removeCourseFromWishlist removes only the authenticated user's saved course", async () => {
  let destroyOptions;

  CourseWishlist.destroy = async (options) => {
    destroyOptions = options;
    return 1;
  };

  const { state, res } = response();

  await removeCourseFromWishlist(
    {
      params: { courseId: "1" },
      user: { id: "user-1" },
    },
    res,
  );

  assert.equal(state.statusCode, 200);
  assert.equal(state.body.isSaved, false);
  assert.equal(state.body.removed, true);
  assert.deepEqual(destroyOptions.where, {
    userId: "user-1",
    courseId: 1,
  });
});

test("removeCourseFromWishlist returns removed: false when entry belongs to another user or is absent", async () => {
  CourseWishlist.destroy = async ({ where }) => {
    assert.equal(where.userId, "user-2");
    return 0;
  };

  const { state, res } = response();

  await removeCourseFromWishlist(
    {
      params: { courseId: "1" },
      user: { id: "user-2" },
    },
    res,
  );

  assert.equal(state.statusCode, 200);
  assert.equal(state.body.isSaved, false);
  assert.equal(state.body.removed, false);
});

test("getWishlist returns authenticated user's saved courses with pagination and redacts unavailable courses", async () => {
  let findOptions;

  CourseWishlist.findAndCountAll = async (options) => {
    findOptions = options;
    return {
      rows: [
        {
          id: 11,
          courseId: 1,
          createdAt: "2026-12-20T10:00:00.000Z",
          Course: course({ id: 1, title: "Published Course", status: "published" }),
        },
        {
          id: 12,
          courseId: 2,
          createdAt: "2026-12-19T10:00:00.000Z",
          Course: course({
            id: 2,
            title: "Secret Unpublished Title",
            priceValue: 999,
            status: "disabled",
          }),
        },
        {
          id: 13,
          courseId: 3,
          createdAt: "2026-12-18T10:00:00.000Z",
          Course: null,
        },
      ],
      count: 8,
    };
  };

  const { state, res } = response();

  await getWishlist(
    {
      query: { page: "2", limit: "5" },
      user: { id: "user-1" },
    },
    res,
  );

  assert.equal(state.statusCode, 200);
  assert.deepEqual(findOptions.where, {
    userId: "user-1",
  });
  assert.equal(findOptions.limit, 5);
  assert.equal(findOptions.offset, 5);
  assert.equal(findOptions.include[0].required, false);
  assert.equal(findOptions.include[0].where, undefined);

  assert.equal(state.body.courses.length, 3);
  assert.equal(state.body.courses[0].title, "Published Course");
  assert.equal(state.body.courses[0].isAvailable, true);
  assert.equal(state.body.courses[0].unavailable, false);

  assert.equal(state.body.courses[1].id, 2);
  assert.equal(state.body.courses[1].wishlistId, 12);
  assert.equal(state.body.courses[1].isAvailable, false);
  assert.equal(state.body.courses[1].unavailable, true);
  assert.equal("title" in state.body.courses[1], false);
  assert.equal("priceValue" in state.body.courses[1], false);

  assert.equal(state.body.courses[2].id, 3);
  assert.equal(state.body.courses[2].isAvailable, false);
  assert.equal(state.body.courses[2].unavailable, true);

  assert.deepEqual(state.body.pagination, {
    page: 2,
    limit: 5,
    total: 8,
    totalPages: 2,
    hasNextPage: false,
    hasPrevPage: true,
  });
});

test("addCourseToWishlist rejects an unpublished course", async () => {
  Course.findByPk = async () => course({ id: 1, status: "disabled" });
  const { res } = response();
  let receivedError;

  await addCourseToWishlist(
    {
      params: { courseId: "1" },
      user: { id: "user-1" },
    },
    res,
    (error) => {
      receivedError = error;
    },
  );

  assert.equal(receivedError.statusCode, 404);
});

test("addCourseToWishlist rejects an invalid course ID", async () => {
  let courseLookupCalled = false;

  Course.findByPk = async () => {
    courseLookupCalled = true;
    return course({ id: 1, status: "published" });
  };

  const { state, res } = response();

  await addCourseToWishlist(
    {
      params: { courseId: "invalid" },
      user: { id: "user-1" },
    },
    res,
    () => {},
  );

  assert.equal(state.statusCode, 400);
  assert.equal(courseLookupCalled, false);
});

test("getCourses returns server-paginated results, safe filters, whitelisted sorting, and facets", async () => {
  let countOptions;
  let facetOptions;
  Course.findAndCountAll = async (options) => {
    countOptions = options;
    return {
      count: 15,
      rows: [course({ id: 2, title: "Postgres Essentials", category: "Databases", priceValue: 0 })],
    };
  };
  Course.findAll = async (options) => {
    facetOptions = options;
    return [
      { category: "Databases", level: "Beginner" },
      { category: "Web", level: "Intermediate" },
    ];
  };

  const { state, res } = response();
  await getCourses(
    {
      validatedQuery: {
        q: "post%",
        category: ["Database"],
        level: ["Beginner"],
        price: ["free"],
        sort: "price_asc",
        page: 2,
        limit: 5,
        paginated: true,
      },
    },
    res,
  );

  assert.equal(countOptions.where.status, "published");
  assert.deepEqual(countOptions.where.category, { [Op.in]: ["Database", "Databases"] });
  assert.deepEqual(countOptions.where.level, { [Op.in]: ["Beginner"] });
  assert.equal(countOptions.where[Op.and].length, 2);
  assert.deepEqual(countOptions.order, [
    ["priceValue", "ASC"],
    ["id", "ASC"],
  ]);
  assert.equal(countOptions.limit, 5);
  assert.equal(countOptions.offset, 5);
  assert.deepEqual(facetOptions.where, { status: "published" });

  assert.deepEqual(state.body.pagination, {
    page: 2,
    limit: 5,
    total: 15,
    totalPages: 3,
    hasNextPage: true,
    hasPrevPage: true,
  });
  assert.deepEqual(state.body.facets, {
    categories: ["Database", "Web"],
    levels: ["Beginner", "Intermediate"],
  });
  assert.deepEqual(state.body.applied, {
    q: "post%",
    category: ["Database"],
    level: ["Beginner"],
    price: ["free"],
    sort: "price_asc",
  });
  assert.equal(state.body.courses.length, 1);
  assert.equal(state.body.courses[0].id, 2);
});

test("getCourses paginates deterministically across equal and different timestamps and excludes hidden courses", async () => {
  const dataset = [
    course({ id: 4, title: "Tied D", createdAt: "2026-01-02T00:00:00.000Z", status: "published" }),
    course({ id: 2, title: "Tied B", createdAt: "2026-01-02T00:00:00.000Z", status: "published" }),
    course({
      id: 99,
      title: "Hidden Draft",
      createdAt: "2026-01-01T00:00:00.000Z",
      status: "draft",
    }),
    course({
      id: 1,
      title: "Earliest",
      createdAt: "2026-01-01T00:00:00.000Z",
      status: "published",
    }),
    course({ id: 3, title: "Tied C", createdAt: "2026-01-02T00:00:00.000Z", status: "published" }),
  ];

  Course.findAndCountAll = async (options) => {
    assert.deepEqual(options.order, [
      ["createdAt", "ASC"],
      ["id", "ASC"],
    ]);

    const filtered = dataset.filter((item) => item.status === options.where.status);
    const sorted = [...filtered].sort((a, b) => {
      for (const [field, direction] of options.order) {
        const cmp = a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0;
        if (cmp !== 0) return direction === "DESC" ? -cmp : cmp;
      }
      return 0;
    });

    const rows = sorted.slice(options.offset, options.offset + options.limit);
    return { rows, count: filtered.length };
  };

  const page1First = response();
  await getCourses({ query: { page: "1", limit: "2" } }, page1First.res);

  const page2First = response();
  await getCourses({ query: { page: "2", limit: "2" } }, page2First.res);

  // Repeat reads against unchanged data to verify stable page boundaries
  const page1Second = response();
  await getCourses({ query: { page: "1", limit: "2" } }, page1Second.res);

  const page2Second = response();
  await getCourses({ query: { page: "2", limit: "2" } }, page2Second.res);

  assert.deepEqual(
    page1First.state.body.map((c) => c.id),
    [1, 2],
  );
  assert.deepEqual(
    page2First.state.body.map((c) => c.id),
    [3, 4],
  );
  assert.deepEqual(page1Second.state.body, page1First.state.body);
  assert.deepEqual(page2Second.state.body, page2First.state.body);
});

test("getCoursesQuerySchema rejects invalid sort, price, page, and limit values", () => {
  const middleware = validate({ query: getCoursesQuerySchema });

  for (const badQuery of [
    { sort: "title;DROP TABLE" },
    { price: "crypto" },
    { page: "0" },
    { page: "abc" },
    { limit: "99" },
  ]) {
    const { state, res } = response();
    let nextCalled = false;
    middleware({ query: badQuery, path: "/api/courses" }, res, () => {
      nextCalled = true;
    });
    assert.equal(state.statusCode, 400);
    assert.equal(state.body.error.code, "VALIDATION_ERROR");
    assert.equal(nextCalled, false);
  }

  const { res } = response();
  const req = {
    query: {
      q: "  react ",
      category: "Web, Database",
      price: "Free",
      sort: "RATING",
      page: "2",
      limit: "12",
    },
  };
  let passed = false;
  middleware(req, res, () => {
    passed = true;
  });
  assert.equal(passed, true);
  assert.deepEqual(req.validatedQuery, {
    q: "react",
    category: ["Web", "Database"],
    price: ["free"],
    sort: "rating",
    page: 2,
    limit: 12,
  });
});

test("getCourses defaults unsafe direct queries and getMyCourses respects ownership in catalog mode", async () => {
  let exploreOptions;
  Course.findAndCountAll = async (options) => {
    exploreOptions = options;
    return { count: 0, rows: [] };
  };
  Course.findAll = async () => [];

  let outcome = response();
  await getCourses(
    {
      query: { paginated: "true", sort: "invalidSort", price: "bad", page: "-2", limit: "999" },
    },
    outcome.res,
  );
  assert.deepEqual(exploreOptions.order, [
    ["createdAt", "ASC"],
    ["id", "ASC"],
  ]);
  assert.equal(exploreOptions.limit, 50);
  assert.equal(exploreOptions.offset, 0);
  assert.equal(outcome.state.body.applied.sort, "oldest");
  assert.deepEqual(outcome.state.body.applied.price, []);

  let myOptions;
  Course.findAndCountAll = async (options) => {
    myOptions = options;
    return { count: 1, rows: [course({ id: 9, title: "Owned Paid", priceValue: 999 })] };
  };
  outcome = response();
  await getMyCourses(
    {
      user: { purchasedCourses: [{ courseId: 9 }] },
      validatedQuery: { paginated: true, price: ["paid"], sort: "title_desc", page: 1, limit: 12 },
    },
    outcome.res,
  );
  assert.deepEqual(myOptions.where.id, ["9"]);
  assert.equal(myOptions.where.status, "published");
  assert.deepEqual(myOptions.where.priceValue, { [Op.gt]: 0 });
  assert.deepEqual(myOptions.order, [
    ["title", "DESC"],
    ["id", "DESC"],
  ]);
  assert.equal(myOptions.distinct, true);
  assert.equal(outcome.state.body.courses.length, 1);
  assert.equal(outcome.state.body.pagination.total, 1);
});
