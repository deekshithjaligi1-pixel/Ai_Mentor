import { z } from "zod";

export const addCourseSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  category: z.string().trim().min(1, "Category is required"),
  level: z.string().trim().optional(),
  price: z.number().nonnegative().optional(),
  image: z.string().url().optional(),
  description: z.string().trim().optional(),
});

export const addModulesSchema = z.object({
  modules: z.array(
    z.object({
      title: z.string().trim().min(1, "Module title is required"),
      lessons: z.array(z.any()).optional(),
    }),
  ),
});

export const addLessonsSchema = z.object({
  lessons: z.array(
    z.object({
      id: z.string().trim().min(1, "Lesson ID is required"),
      title: z.string().trim().min(1, "Lesson title is required"),
      videoUrl: z.string().url().optional(),
    }),
  ),
});

export const updateLessonVideoSchema = z.object({
  videoUrl: z.string().url("Invalid video URL"),
});

const stringList = z.array(z.string().trim().min(1)).default([]);

export const COURSE_SORT_FIELDS = [
  "oldest",
  "newest",
  "title_asc",
  "title_desc",
  "price_asc",
  "price_desc",
  "popular",
  "rating",
];

export const COURSE_PRICE_OPTIONS = ["free", "paid"];
export const DEFAULT_CATALOG_PAGE_SIZE = 12;
export const MAX_CATALOG_PAGE_SIZE = 50;

export const parseListQueryValues = (raw) => {
  if (raw == null || raw === "") return [];
  const items = Array.isArray(raw) ? raw : [raw];
  const seen = new Set();
  const result = [];
  for (const item of items) {
    if (typeof item !== "string") return null;
    for (const part of item.split(",")) {
      const trimmed = part.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
};

const listQuerySchema = (label, { maxItems = 20, maxLength = 80 } = {}) =>
  z
    .any()
    .transform((val, ctx) => {
      const parsed = parseListQueryValues(val);
      if (parsed === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Invalid ${label} parameter`,
        });
        return z.NEVER;
      }
      if (parsed.length > maxItems) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Too many ${label} filters (max ${maxItems})`,
        });
        return z.NEVER;
      }
      if (parsed.some((entry) => entry.length > maxLength)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} filter value is too long`,
        });
        return z.NEVER;
      }
      return parsed;
    })
    .optional();

const optionalIntQuery = (label, { min = 1, max = 10000 } = {}) =>
  z
    .any()
    .transform((val, ctx) => {
      if (val == null || String(val).trim() === "") return undefined;
      if (typeof val !== "string" && typeof val !== "number") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Invalid ${label}` });
        return z.NEVER;
      }
      const raw = String(val).trim();
      if (!/^-?\d+$/.test(raw)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${label} must be an integer` });
        return z.NEVER;
      }
      const num = Number.parseInt(raw, 10);
      if (num < min || num > max) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} must be between ${min} and ${max}`,
        });
        return z.NEVER;
      }
      return num;
    })
    .optional();

export const getCoursesQuerySchema = z.object({
  q: z.string().trim().max(120, "Search query must be 120 characters or less").optional(),
  category: listQuerySchema("category", { maxItems: 20, maxLength: 80 }),
  level: listQuerySchema("level", { maxItems: 10, maxLength: 60 }),
  price: listQuerySchema("price", { maxItems: 2, maxLength: 20 }).transform((vals, ctx) => {
    if (vals === undefined) return undefined;
    const normalized = [...new Set(vals.map((v) => v.toLowerCase()))];
    const invalid = normalized.filter((v) => !COURSE_PRICE_OPTIONS.includes(v));
    if (invalid.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unsupported price filter: ${invalid.join(", ")}. Allowed: free, paid`,
      });
      return z.NEVER;
    }
    return normalized;
  }),
  sort: z
    .any()
    .transform((val, ctx) => {
      if (val == null || String(val).trim() === "") return undefined;
      const normalized = typeof val === "string" ? val.trim().toLowerCase() : "";
      if (!COURSE_SORT_FIELDS.includes(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Unsupported sort field. Allowed: ${COURSE_SORT_FIELDS.join(", ")}`,
        });
        return z.NEVER;
      }
      return normalized;
    })
    .optional(),
  page: optionalIntQuery("page", { min: 1, max: 10000 }),
  limit: optionalIntQuery("limit", { min: 1, max: MAX_CATALOG_PAGE_SIZE }),
  paginated: z
    .any()
    .transform((val, ctx) => {
      if (val == null || val === "") return undefined;
      if (val === true || val === "true" || val === "1") return true;
      if (val === false || val === "false" || val === "0") return false;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid paginated flag",
      });
      return z.NEVER;
    })
    .optional(),
});

export const addSubtopicsSchema = z.object({
  moduleId: z.coerce.number().int().positive("Module ID is required"),
  subtopics: z
    .array(
      z.object({
        title: z.string().trim().min(1, "Subtopic title is required"),
        goal: z.string().trim().optional(),
        topics: stringList,
        tools: stringList,
        activities: stringList,
      }),
    )
    .min(1, "At least one subtopic is required"),
});
