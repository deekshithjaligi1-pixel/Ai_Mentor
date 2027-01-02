import { Op } from "sequelize";
import {
  Course,
  Module,
  Lesson,
  LessonContent,
  CourseWishlist,
} from "../models/modelAssociations.js";
import { sequelize } from "../config/db.js";
import { sendServerError, logServerError, dependencyFailure } from "../utils/apiError.js";
import { courseDuration } from "../utils/courseDuration.js";
import { getAIServiceHeaders } from "../../shared/server/ai-client.mjs";
import { AppError, ForbiddenError, NotFoundError, forwardError } from "../utils/error.js";
import buildLogger from "../utils/logger.js";
import {
  COURSE_PRICE_OPTIONS,
  COURSE_SORT_FIELDS,
  DEFAULT_CATALOG_PAGE_SIZE,
  MAX_CATALOG_PAGE_SIZE,
  parseListQueryValues,
} from "../schemas/courseSchema.js";

const log = buildLogger("COURSE");

/* =========================
   HELPERS
========================= */

// Stable client message for any AI/syllabus failure (details go to logs only)
const syllabusUnavailable = (req, res) =>
  res.status(500).json({
    success: false,
    message: "Syllabus generation is temporarily unavailable",
    requestId: req.id,
  });

const parseLessonsCount = (lessons) => {
  if (typeof lessons !== "string") return 0;

  try {
    if (lessons.includes(" of ")) {
      const value = parseInt(lessons.split(" of ")[1], 10);
      return Number.isNaN(value) ? 0 : value;
    }

    const value = parseInt(lessons.split(" ")[0], 10);
    return Number.isNaN(value) ? 0 : value;
  } catch {
    return 0;
  }
};

const formatCourse = (course) => ({
  id: course.id,
  title: course.title,
  category: course.category,
  categoryColor: course.categoryColor,
  level: course.level,
  lessons: course.lessons,
  lessonsCount: course.lessonsCount ?? parseLessonsCount(course.lessons),
  price: course.price,
  priceValue: course.priceValue,
  currency: course.currency,
  rating: course.rating,
  students: course.students,
  studentsCount: course.studentsCount,
  image: course.image,
  isBookmarked: course.isBookmarked,
});

const SORT_ORDER_MAP = {
  oldest: [
    ["createdAt", "ASC"],
    ["id", "ASC"],
  ],
  newest: [
    ["createdAt", "DESC"],
    ["id", "DESC"],
  ],
  title_asc: [
    ["title", "ASC"],
    ["id", "ASC"],
  ],
  title_desc: [
    ["title", "DESC"],
    ["id", "DESC"],
  ],
  price_asc: [
    ["priceValue", "ASC"],
    ["id", "ASC"],
  ],
  price_desc: [
    ["priceValue", "DESC"],
    ["id", "DESC"],
  ],
  popular: [
    ["studentsCount", "DESC"],
    ["id", "ASC"],
  ],
  rating: [
    ["rating", "DESC"],
    ["id", "ASC"],
  ],
};
const normalizeOrderValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return Number.POSITIVE_INFINITY;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : Number.POSITIVE_INFINITY;
};

const normalizeTimestamp = (value) => {
  if (!value) return Number.POSITIVE_INFINITY;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
};

const compareByOrderThenCreatedAtThenId = (a, b) => {
  const orderDiff = normalizeOrderValue(a?.order) - normalizeOrderValue(b?.order);
  if (orderDiff !== 0) return orderDiff;

  const timeDiff = normalizeTimestamp(a?.createdAt) - normalizeTimestamp(b?.createdAt);
  if (timeDiff !== 0) return timeDiff;

  const idA = Number(a?.id);
  const idB = Number(b?.id);
  if (Number.isFinite(idA) && Number.isFinite(idB) && idA !== idB) {
    return idA - idB;
  }
  return String(a?.id ?? "").localeCompare(String(b?.id ?? ""));
};

const normalizeCategoryName = (category) => (category === "Databases" ? "Database" : category);

const expandCategoryVariants = (categories) => {
  const expanded = new Set();
  for (const category of categories) {
    expanded.add(category);
    if (category === "Database") expanded.add("Databases");
    if (category === "Databases") expanded.add("Database");
  }
  return [...expanded];
};

const escapeLikePattern = (value) => value.replace(/[\\%_]/g, "\\$&");

const getPositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const parseCatalogParams = (rawQuery = {}) => {
  const isCatalogRequest = Boolean(
    rawQuery.paginated === true ||
    rawQuery.paginated === "true" ||
    rawQuery.paginated === "1" ||
    rawQuery.q !== undefined ||
    rawQuery.category !== undefined ||
    rawQuery.level !== undefined ||
    rawQuery.price !== undefined ||
    rawQuery.sort !== undefined,
  );

  const page = getPositiveInt(rawQuery.page, 1);
  const rawLimit = getPositiveInt(
    rawQuery.limit,
    isCatalogRequest ? DEFAULT_CATALOG_PAGE_SIZE : 10,
  );
  const limit = Math.min(rawLimit, MAX_CATALOG_PAGE_SIZE);
  const offset = (page - 1) * limit;

  const q = typeof rawQuery.q === "string" ? rawQuery.q.trim().slice(0, 120) : "";
  const category = (parseListQueryValues(rawQuery.category) || []).map(normalizeCategoryName);
  const level = parseListQueryValues(rawQuery.level) || [];
  const price = [
    ...new Set((parseListQueryValues(rawQuery.price) || []).map((v) => v.toLowerCase())),
  ].filter((v) => COURSE_PRICE_OPTIONS.includes(v));
  const rawSort = typeof rawQuery.sort === "string" ? rawQuery.sort.trim().toLowerCase() : "";
  const sort = COURSE_SORT_FIELDS.includes(rawSort) ? rawSort : "oldest";

  return {
    isCatalogRequest,
    page,
    limit,
    offset,
    q,
    category,
    level,
    price,
    sort,
  };
};

const buildCatalogWhere = ({ baseWhere = {}, q, category, level, price }) => {
  const where = { ...baseWhere, status: "published" };
  const andConditions = [];

  if (q) {
    const pattern = `%${escapeLikePattern(q)}%`;
    const searchOperator = sequelize?.getDialect?.() === "postgres" ? Op.iLike : Op.like;
    andConditions.push({
      [Op.or]: [
        { title: { [searchOperator]: pattern } },
        { category: { [searchOperator]: pattern } },
      ],
    });
  }

  if (category.length > 0) {
    where.category = { [Op.in]: expandCategoryVariants(category) };
  }

  if (level.length > 0) {
    where.level = { [Op.in]: level };
  }

  if (price.length === 1) {
    if (price[0] === "free") {
      andConditions.push({
        [Op.or]: [{ priceValue: { [Op.lte]: 0 } }, { priceValue: null }],
      });
    } else if (price[0] === "paid") {
      where.priceValue = { [Op.gt]: 0 };
    }
  }

  if (andConditions.length > 0) {
    where[Op.and] = andConditions;
  }

  return where;
};

const buildCatalogFacets = async (baseWhere = {}) => {
  const facetRows = await Course.findAll({
    where: { ...baseWhere, status: "published" },
    attributes: ["category", "level"],
    raw: true,
  });

  const categories = new Set();
  const levels = new Set();
  for (const row of Array.isArray(facetRows) ? facetRows : []) {
    const cat = typeof row?.category === "string" ? normalizeCategoryName(row.category.trim()) : "";
    const lvl = typeof row?.level === "string" ? row.level.trim() : "";
    if (cat) categories.add(cat);
    if (lvl) levels.add(lvl);
  }

  return {
    categories: [...categories].sort((a, b) => a.localeCompare(b)),
    levels: [...levels].sort((a, b) => a.localeCompare(b)),
  };
};

const buildPaginationMeta = ({ page, limit, total }) => {
  const totalCount = Number.isFinite(Number(total)) ? Number(total) : 0;
  const totalPages = totalCount > 0 ? Math.ceil(totalCount / limit) : 0;
  return {
    page,
    limit,
    total: totalCount,
    totalPages,
    hasNextPage: totalPages > 0 && page < totalPages,
    hasPrevPage: totalCount > 0 && page > 1,
  };
};

const buildAppliedFilters = ({ q, category, level, price, sort }) => ({
  q,
  category,
  level,
  price,
  sort,
});

const buildCatalogPayload = ({
  courses = [],
  page,
  limit,
  total = 0,
  facets = { categories: [], levels: [] },
  catalog,
}) => ({
  courses,
  pagination: buildPaginationMeta({ page, limit, total }),
  facets,
  applied: buildAppliedFilters(catalog),
});

const formatMyCourse = (course) => ({
  id: course.id,
  title: course.title,
  category: course.category,
  level: course.level,
  lessons: course.lessons,
  lessonsCount: course.lessonsCount ?? parseLessonsCount(course.lessons),
  image: course.image,
  duration: courseDuration(course.modules),
});

const getCourses = async (req, res, next) => {
  try {
    const catalog = parseCatalogParams(req.validatedQuery ?? req.query ?? {});

    if (!catalog.isCatalogRequest) {
      const { rows } = await Course.findAndCountAll({
        where: { status: "published" },
        order: [
          ["createdAt", "ASC"],
          ["id", "ASC"],
        ],
        limit: catalog.limit,
        offset: catalog.offset,
      });

      // Preserve array response for existing unpaginated callers.
      return res.json(rows.map(formatCourse));
    }

    const where = buildCatalogWhere(catalog);
    const [{ count, rows }, facets] = await Promise.all([
      Course.findAndCountAll({
        where,
        order: SORT_ORDER_MAP[catalog.sort],
        limit: catalog.limit,
        offset: catalog.offset,
      }),
      buildCatalogFacets(),
    ]);

    return res.json(
      buildCatalogPayload({
        courses: rows.map(formatCourse),
        page: catalog.page,
        limit: catalog.limit,
        total: count,
        facets,
        catalog,
      }),
    );
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to load courses",
      ),
      error,
    );
  }
};

const getCourseById = async (req, res, next) => {
  try {
    const courseId = String(req.params.id);

    const course = await Course.findByPk(courseId);

    if (!course) {
      return forwardError(next, res, new NotFoundError("Course not found"));
    }

    if (course.status !== "published") {
      return forwardError(next, res, new ForbiddenError("This course is not currently available."));
    }

    res.json(formatCourse(course));
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to load course",
      ),
      error,
    );
  }
};

/* =========================
   GET MY COURSES (DB)
========================= */
const getMyCourses = async (req, res) => {
  try {
    const catalog = parseCatalogParams(req.validatedQuery ?? req.query ?? {});

    if (!req.user) {
      return catalog.isCatalogRequest
        ? res.json(buildCatalogPayload({ page: catalog.page, limit: catalog.limit, catalog }))
        : res.json([]);
    }

    const purchasedIds = req.user.purchasedCourses?.map((c) => String(c.courseId)) || [];

    if (purchasedIds.length === 0) {
      return catalog.isCatalogRequest
        ? res.json(buildCatalogPayload({ page: catalog.page, limit: catalog.limit, catalog }))
        : res.json([]);
    }

    if (!catalog.isCatalogRequest) {
      const myCourses = await Course.findAll({
        where: {
          id: purchasedIds,
          status: "published",
        },
        order: [["createdAt", "ASC"]],
        include: [
          {
            model: Module,
            as: "modules",
            attributes: ["id"],
            include: [{ model: Lesson, as: "lessons", attributes: ["id", "duration"] }],
          },
        ],
      });

      return res.json(myCourses.map(formatMyCourse));
    }

    const baseWhere = { id: purchasedIds };
    const where = buildCatalogWhere({ ...catalog, baseWhere });
    const [{ count, rows }, facets] = await Promise.all([
      Course.findAndCountAll({
        where,
        order: SORT_ORDER_MAP[catalog.sort],
        limit: catalog.limit,
        offset: catalog.offset,
        distinct: true,
        include: [
          {
            model: Module,
            as: "modules",
            attributes: ["id"],
            include: [{ model: Lesson, as: "lessons", attributes: ["id", "duration"] }],
          },
        ],
      }),
      buildCatalogFacets(baseWhere),
    ]);

    return res.json(
      buildCatalogPayload({
        courses: rows.map(formatMyCourse),
        page: catalog.page,
        limit: catalog.limit,
        total: count,
        facets,
        catalog,
      }),
    );
  } catch (error) {
    log.error({ err: error, requestId: req.id }, "My courses error");
    res.status(500).json({
      success: false,
      message: "Failed to fetch your courses. Please try again.",
    });
  }
};

/* =========================
   GET COURSE LEARNING DATA (DB)
========================= */
const getCourseLearningData = async (req, res, next) => {
  try {
    const courseId = String(req.params.id);

    const course = await Course.findByPk(courseId);

    if (!course) {
      return forwardError(next, res, new NotFoundError("Learning data not found"));
    }

    if (course.status === "disabled") {
      return forwardError(next, res, new ForbiddenError("This course is currently disabled."));
    }

    if (course.status === "deleted") {
      return forwardError(next, res, new NotFoundError("Learning data not found"));
    }

    const purchasedCourses = req.user.purchasedCourses?.map((c) => String(c.courseId)) || [];

    const hasAccess = purchasedCourses.includes(String(course.id));

    const priceValue = parseFloat(course.priceValue) || 0;
    const isFree = priceValue === 0;

    if (!hasAccess && req.user.role !== "admin" && !isFree) {
      return forwardError(
        next,
        res,
        new ForbiddenError("Access denied. Please purchase/enroll in this course."),
      );
    }

    const modules = await Module.findAll({
      where: { courseId },
      order: [
        ["order", "ASC"],
        ["createdAt", "ASC"],
        ["id", "ASC"],
      ],
    });

    const formattedModules = await Promise.all(
      modules.map(async (module) => {
        const lessons = await Lesson.findAll({
          where: { moduleId: module.id },
          include: [
            {
              model: LessonContent,
              as: "content",
              required: false,
            },
          ],
          order: [
            ["order", "ASC"],
            ["createdAt", "ASC"],
            ["id", "ASC"],
          ],
        });

        return {
          id: module.id,
          title: module.title,
          lessons: lessons.map((lesson) => ({
            id: lesson.id,
            title: lesson.title,
            duration: lesson.duration,
            completed: lesson.completed,
            playing: lesson.playing,
            type: lesson.type,
            youtubeUrl: lesson.youtubeUrl,
            videoUrl: lesson.videoUrl,
            content: lesson.content
              ? {
                  introduction: lesson.content.introduction,
                  keyConcepts: lesson.content.keyConcepts,
                }
              : undefined,
          })),
        };
      }),
    );

    const enrollment = req.user.purchasedCourses?.find(
      (entry) => entry?.courseId != null && String(entry.courseId) === String(course.id),
    );
    const progress = enrollment?.progress;
    const completedIds = new Set(
      (Array.isArray(progress?.completedLessons) ? progress.completedLessons : [])
        .filter((entry) => entry?.lessonId != null)
        .map((entry) => String(entry.lessonId)),
    );
    const lessons = formattedModules.flatMap((module) =>
      module.lessons.map((lesson) => ({ ...lesson, module: module.title })),
    );
    const savedId = progress?.currentLesson?.lessonId;
    const savedLesson =
      savedId == null ? null : lessons.find((lesson) => String(lesson.id) === String(savedId));
    const currentLesson =
      (savedLesson && !completedIds.has(String(savedLesson.id)) ? savedLesson : null) ??
      lessons.find((lesson) => !completedIds.has(String(lesson.id))) ??
      lessons.at(-1) ??
      null;

    res.json({
      modules: formattedModules,
      course: {
        id: course.id,
        title: course.title,
        subtitle: course.category,
        logo: course.image,
        progress: 0,
      },
      currentLesson,
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to load learning data",
      ),
      error,
    );
  }
};
/* =================================
   GET COURSE AND LESSON TITLES
===================================== */
const getCourseAndLessonTitles = async (courseId, lessonId) => {
  try {
    const course = await Course.findByPk(courseId);
    const lesson = await Lesson.findByPk(lessonId);

    if (!course || !lesson) return null;

    const module = await Module.findOne({
      where: { id: lesson.moduleId, courseId: course.id },
    });

    if (!module) return null;

    return {
      courseTitle: course.title || null,
      lessonTitle: lesson.title || null,
    };
  } catch (error) {
    log.error({ err: error }, "Error reading course/lesson titles");
    return null;
  }
};

/* =========================
   GET STATS CARDS (DB)
========================= */
const getStatsCards = async (req, res, next) => {
  try {
    const totalCourses = await Course.count({ where: { status: "published" } });

    res.json({
      totalCourses,
      completedCourses: 0,
      hoursLearned: 0,
      certificates: 0,
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to load stats",
      ),
      error,
    );
  }
};

/* =========================
   ADMIN STUBS (UNCHANGED)
========================= */
const addCourse = async (req, res, _next) => {
  try {
    const course = await Course.create({
      ...req.body,
      status: "published",
    });
    res.status(201).json(course);
  } catch (error) {
    return sendServerError(req, res, error, "courseController.addCourse");
  }
};

const deleteCourse = async (req, res, next) => {
  try {
    const deletedCount = await Course.destroy({ where: { id: req.params.id } });
    if (deletedCount === 0) {
      return forwardError(next, res, new NotFoundError("Course not found"));
    }
    res.json({ message: "Course deleted successfully" });
  } catch (error) {
    return sendServerError(req, res, error, "courseController.deleteCourse");
  }
};

const updateLessonVideo = async (req, res, next) => {
  try {
    const { courseId, lessonId } = req.params;
    const { videoUrl } = req.body;

    const course = await Course.findByPk(courseId);
    if (!course) {
      return forwardError(next, res, new NotFoundError("Course not found"));
    }

    const lesson = await Lesson.findByPk(lessonId);
    if (!lesson) {
      return forwardError(next, res, new NotFoundError("Lesson not found"));
    }

    const module = await Module.findOne({
      where: { id: lesson.moduleId, courseId: course.id },
    });
    if (!module) {
      return forwardError(
        next,
        res,
        new NotFoundError("Lesson does not belong to the specified course"),
      );
    }

    lesson.youtubeUrl = videoUrl;
    await lesson.save();

    return res.json(lesson);
  } catch (error) {
    return sendServerError(req, res, error, "courseController.updateLessonVideo");
  }
};

const addSubtopics = async (req, res, next) => {
  try {
    const { courseId } = req.params;
    const { moduleId, subtopics } = req.body;

    const outcome = await sequelize.transaction(async (transaction) => {
      const course = await Course.findByPk(courseId, { transaction });
      if (!course) return { missing: "course" };

      const module = await Module.findOne({
        where: { id: moduleId, courseId },
        transaction,
        lock: true,
      });
      if (!module) return { missing: "module" };

      const maxOrder =
        (await Lesson.max("order", {
          where: { moduleId },
          transaction,
        })) || 0;

      const results = [];
      for (const [index, subtopic] of subtopics.entries()) {
        const topics = subtopic.topics ?? [];
        const tools = subtopic.tools ?? [];
        const activities = subtopic.activities ?? [];

        const lesson = await Lesson.create(
          {
            moduleId,
            title: subtopic.title,
            duration: "5 mins",
            type: "text",
            order: maxOrder + index + 1,
          },
          { transaction },
        );

        await LessonContent.create(
          {
            lessonId: lesson.id,
            introduction: subtopic.goal ?? null,
            keyConcepts: { topics, tools, activities },
          },
          { transaction },
        );

        results.push({
          id: lesson.id,
          title: subtopic.title,
          goal: subtopic.goal ?? null,
          topics,
          tools,
          activities,
        });
      }
      return { results };
    });

    if (outcome.missing === "course") {
      return forwardError(next, res, new NotFoundError("Course not found"));
    }
    if (outcome.missing === "module") {
      return forwardError(next, res, new NotFoundError("Module not found for this course"));
    }

    return res.status(201).json(outcome.results);
  } catch (error) {
    return sendServerError(req, res, error, "courseController.addSubtopics");
  }
};

const hasValidTitledItems = (items) =>
  Array.isArray(items) &&
  items.every(
    (item) =>
      item !== null &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      typeof item.title === "string" &&
      item.title.trim().length > 0,
  ) &&
  new Set(items.map((item) => item.title.trim().toLowerCase())).size === items.length;

const hasValidLessons = (lessons) =>
  hasValidTitledItems(lessons) &&
  lessons.every(
    (lesson) =>
      (lesson.duration === undefined || typeof lesson.duration === "string") &&
      (lesson.type === undefined || typeof lesson.type === "string"),
  );

const addLessons = async (req, res, next) => {
  try {
    const { courseId, moduleId } = req.params;
    const lessons = req.body?.lessons;

    if (!hasValidLessons(lessons)) {
      return res.status(400).json({
        success: false,
        error: { code: "BAD_REQUEST", message: "Invalid lessons payload", details: [] },
      });
    }

    const createdLessons = await sequelize.transaction(async (transaction) => {
      const module = await Module.findOne({
        where: { id: moduleId, courseId },
        transaction,
        lock: true,
      });

      if (!module) return null;

      const maxOrder =
        (await Lesson.max("order", {
          where: { moduleId },
          transaction,
        })) || 0;

      const results = [];
      for (const [index, lesson] of lessons.entries()) {
        results.push(
          await Lesson.create(
            {
              moduleId,
              title: lesson.title.trim(),
              duration: lesson.duration || "5 mins",
              type: lesson.type || "video",
              order: maxOrder + index + 1,
            },
            { transaction },
          ),
        );
      }
      return results;
    });

    if (createdLessons === null) {
      return forwardError(
        next,
        res,
        new NotFoundError("Module not found for the specified course"),
      );
    }

    return res.status(201).json(createdLessons);
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to add lessons",
      ),
    );
  }
};

const addModules = async (req, res, next) => {
  try {
    const { courseId } = req.params;
    const modules = req.body?.modules;

    if (!hasValidTitledItems(modules)) {
      return res.status(400).json({
        success: false,
        error: { code: "BAD_REQUEST", message: "Invalid modules payload", details: [] },
      });
    }

    const createdModules = await sequelize.transaction(async (transaction) => {
      const course = await Course.findByPk(courseId, {
        transaction,
        lock: true,
      });

      if (!course) return null;

      const maxOrder =
        (await Module.max("order", {
          where: { courseId },
          transaction,
        })) || 0;

      const results = [];
      for (const [index, module] of modules.entries()) {
        results.push(
          await Module.create(
            {
              courseId,
              title: module.title.trim(),
              order: maxOrder + index + 1,
            },
            { transaction },
          ),
        );
      }
      return results;
    });

    if (createdModules === null) {
      return forwardError(next, res, new NotFoundError("Course not found"));
    }

    return res.status(201).json(createdModules);
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to add modules",
      ),
    );
  }
};
const generateCourseSyllabusWithAI = async (req, res, next) => {
  try {
    const { id } = req.params;
    const course = await Course.findByPk(id);

    if (!course) {
      return forwardError(next, res, new NotFoundError("Course not found"));
    }

    const aiHeaders = await getAIServiceHeaders(undefined, req.id).catch(() => null);

    if (!aiHeaders) {
      logServerError(req, dependencyFailure("AI_SERVICE_AUTH_FAILED"), "generateSyllabus.auth");
      return syllabusUnavailable(req, res);
    }

    const aiResponse = await fetch(`${process.env.AI_SERVICE_URL}/generate-syllabus`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...aiHeaders,
      },
      body: JSON.stringify({
        course_title: course.title,
        category: course.category,
      }),
    }).catch(() => null);

    if (!aiResponse) {
      logServerError(req, dependencyFailure("AI_SERVICE_UNREACHABLE"), "generateSyllabus.provider");
      return syllabusUnavailable(req, res);
    }

    if (!aiResponse.ok) {
      logServerError(
        req,
        dependencyFailure("AI_SERVICE_BAD_STATUS", aiResponse.status),
        "generateSyllabus.provider",
      );
      return syllabusUnavailable(req, res);
    }

    const data = await aiResponse.json();

    if (data.error) {
      logServerError(
        req,
        dependencyFailure("AI_SERVICE_ERROR_PAYLOAD"),
        "generateSyllabus.provider",
      );
      return syllabusUnavailable(req, res);
    }

    let moduleOrder = 1;

    for (const mod of data.modules) {
      const newModule = await Module.create({
        courseId: course.id,
        title: mod.title,
        order: moduleOrder++,
      });

      let lessonOrder = 1;

      for (const les of mod.lessons) {
        await Lesson.create({
          moduleId: newModule.id,
          title: les.title,
          duration: les.duration || "5 mins",
          type: les.type || "video",
          order: lessonOrder++,
        });
      }
    }

    res.json({ message: "Syllabus generated successfully", data: data });
  } catch (error) {
    return sendServerError(req, res, error, "courseController.generateSyllabus");
  }
};

/* =========================
   GET RECOMMENDED COURSES (DB)
========================= */
const getRecommendedCourses = async (req, res) => {
  try {
    const parsedLimit = parseInt(req.query?.limit, 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 10) : 4;

    const publishedCourses = await Course.findAll({
      where: { status: "published" },
      order: [["createdAt", "ASC"]],
    });

    const purchasedIds = new Set(
      (req.user?.purchasedCourses || [])
        .map((entry) => entry?.courseId ?? entry?.id ?? entry?.course?.id)
        .filter((id) => id !== undefined && id !== null)
        .map((id) => String(id)),
    );

    const enrolledCourses = publishedCourses.filter((c) => purchasedIds.has(String(c.id)));
    const candidateCourses = publishedCourses.filter((c) => !purchasedIds.has(String(c.id)));

    const preferredCategories = new Map();
    const preferredLevels = new Set();

    for (const enrolled of enrolledCourses) {
      if (enrolled.category) {
        const key = enrolled.category.trim().toLowerCase();
        preferredCategories.set(key, (preferredCategories.get(key) || 0) + 1);
      }

      if (enrolled.level) {
        preferredLevels.add(enrolled.level.trim().toLowerCase());
      }
    }

    const scored = candidateCourses.map((course) => {
      const catKey = (course.category || "").trim().toLowerCase();
      const levelKey = (course.level || "").trim().toLowerCase();
      const rating = Number(course.rating) || 0;
      const studentsCount = Number(course.studentsCount) || 0;

      let score = 0;
      let reason = "";

      const categoryMatches = preferredCategories.get(catKey) || 0;

      if (categoryMatches > 0) {
        score += 4 * categoryMatches;
        reason = `Matches your interest in ${course.category}`;
      }

      if (levelKey && preferredLevels.has(levelKey)) {
        score += 2;

        if (!reason) {
          reason = `Fits your ${course.level} learning level`;
        }
      }

      if (rating >= 4.5) {
        score += 1;

        if (!reason) {
          reason = `Highly rated (${rating.toFixed(1)}★)`;
        }
      }

      if (!reason) {
        if (levelKey === "beginner") {
          reason = `Beginner-friendly ${course.category} course`;
        } else if (studentsCount > 0) {
          reason = `Popular in ${course.category}`;
        } else {
          reason = `Explore ${course.category}`;
        }
      }

      return {
        course,
        score,
        rating,
        studentsCount,
        reason,
      };
    });

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        b.rating - a.rating ||
        b.studentsCount - a.studentsCount ||
        Number(a.course.id) - Number(b.course.id),
    );

    const recommendations = scored.slice(0, limit).map(({ course, reason }) => ({
      ...formatCourse(course),
      reason,
    }));

    return res.json({ recommendations, total: recommendations.length });
  } catch (error) {
    console.error("RECOMMENDED COURSES ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load recommended courses. Please try again.",
    });
  }
};

/* =========================
   COURSE WISHLIST
========================= */

const parseCourseIdParam = (rawId) => {
  const trimmed = String(rawId ?? "").trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

const formatWishlistEntry = (entry) => {
  const linkedCourse = entry.Course ?? entry.course ?? null;
  if (!linkedCourse || linkedCourse.status !== "published") {
    return {
      id: entry.courseId,
      wishlistId: entry.id,
      isAvailable: false,
      unavailable: true,
      status: "unavailable",
      savedAt: entry.createdAt ?? null,
    };
  }

  return {
    ...formatCourse(linkedCourse),
    wishlistId: entry.id,
    isAvailable: true,
    unavailable: false,
    savedAt: entry.createdAt ?? null,
  };
};

// ADD COURSE TO WISHLIST
const addCourseToWishlist = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const courseId = parseCourseIdParam(req.params.courseId);

    if (!courseId) {
      return res.status(400).json({
        success: false,
        message: "Invalid course ID",
      });
    }

    const course = await Course.findByPk(courseId);

    if (!course || course.status !== "published") {
      return forwardError(next, res, new NotFoundError("Course not found"));
    }

    let wishlistEntry;
    let created = false;
    try {
      [wishlistEntry, created] = await CourseWishlist.findOrCreate({
        where: { userId, courseId },
        defaults: { userId, courseId },
      });
    } catch (err) {
      if (err?.name === "SequelizeUniqueConstraintError") {
        wishlistEntry =
          typeof CourseWishlist.findOne === "function"
            ? await CourseWishlist.findOne({ where: { userId, courseId } })
            : null;
        created = false;
      } else {
        throw err;
      }
    }

    return res.status(created ? 201 : 200).json({
      success: true,
      message: created ? "Course added to wishlist" : "Course already saved",
      isSaved: true,
      wishlistId: wishlistEntry?.id ?? null,
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to save course",
      ),
      error,
    );
  }
};

// REMOVE COURSE FROM WISHLIST
const removeCourseFromWishlist = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const courseId = parseCourseIdParam(req.params.courseId);

    if (!courseId) {
      return res.status(400).json({
        success: false,
        message: "Invalid course ID",
      });
    }

    const deletedCount = await CourseWishlist.destroy({
      where: { userId, courseId },
    });

    return res.json({
      success: true,
      message: deletedCount > 0 ? "Course removed from wishlist" : "Course not in wishlist",
      isSaved: false,
      removed: deletedCount > 0,
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to remove course",
      ),
      error,
    );
  }
};

// GET SAVED COURSES
const getWishlist = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const query = req.validatedQuery ?? req.query ?? {};

    const page = getPositiveInt(query.page, 1);
    const limit = Math.min(getPositiveInt(query.limit, 10), 50);
    const offset = (page - 1) * limit;

    const { rows, count } = await CourseWishlist.findAndCountAll({
      where: { userId },
      include: [
        {
          model: Course,
          required: false,
        },
      ],
      order: [
        ["createdAt", "DESC"],
        ["id", "DESC"],
      ],
      limit,
      offset,
      distinct: true,
    });

    const courses = rows.map(formatWishlistEntry);
    const totalPages = count > 0 ? Math.ceil(count / limit) : 0;

    return res.json({
      success: true,
      courses,
      pagination: {
        page,
        limit,
        total: count,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1 && totalPages > 0,
      },
    });
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Failed to load wishlist",
      ),
      error,
    );
  }
};

/* =========================
   EXPORTS
========================= */
export {
  getCourses,
  getCourseById,
  getCourseLearningData,
  getCourseAndLessonTitles,
  getStatsCards,
  getMyCourses,
  addCourse,
  deleteCourse,
  updateLessonVideo,
  addSubtopics,
  addLessons,
  addModules,
  generateCourseSyllabusWithAI,
  getRecommendedCourses,
  addCourseToWishlist,
  removeCourseFromWishlist,
  getWishlist,
  compareByOrderThenCreatedAtThenId,
};
