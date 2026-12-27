import { z } from "zod";
import { Op } from "sequelize";

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 1.Date & Timezone Assumptions (UTC):
 2.Date-only strings ("YYYY-MM-DD") are interpreted in UTC:
 3.startDate -> YYYY-MM-DDT00:00:00.000Z (inclusive)
 4.endDate   -> YYYY-MM-DDT23:59:59.999Z (inclusive)
 5.Full ISO-8601 timestamps are parsed as exact UTC instants.
 */
const parseDateBoundary = (value, boundary) => {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  const raw = String(value).trim();
  if (DATE_ONLY_REGEX.test(raw)) {
    const suffix = boundary === "start" ? "T00:00:00.000Z" : "T23:59:59.999Z";
    const parsed = new Date(`${raw}${suffix}`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const parseReportQuery = (query = {}, allowedStatuses = []) => {
  const schema = z.object({
    page: z.coerce.number().int().min(1, "page must be at least 1").default(1),
    limit: z.coerce
      .number()
      .int()
      .min(1, "limit must be at least 1")
      .max(100, "limit must not exceed 100")
      .default(20),
    status: z
      .string()
      .trim()
      .optional()
      .refine((val) => !val || allowedStatuses.includes(val), {
        message: `status must be one of: ${allowedStatuses.join(", ")}`,
      }),
    startDate: z.string().trim().optional(),
    endDate: z.string().trim().optional(),
  });

  const parsed = schema.safeParse(query);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message || "Invalid query parameters",
    };
  }

  const { page, limit, status, startDate, endDate } = parsed.data;

  const start = startDate ? parseDateBoundary(startDate, "start") : null;
  if (startDate && !start) {
    return { ok: false, message: "Invalid startDate format. Use YYYY-MM-DD or ISO-8601." };
  }

  const end = endDate ? parseDateBoundary(endDate, "end") : null;
  if (endDate && !end) {
    return { ok: false, message: "Invalid endDate format. Use YYYY-MM-DD or ISO-8601." };
  }

  if (start && end && start > end) {
    return { ok: false, message: "startDate must be before or equal to endDate." };
  }

  const where = {};
  if (status) {
    where.status = status;
  }
  if (start || end) {
    where.createdAt = {};
    if (start) where.createdAt[Op.gte] = start;
    if (end) where.createdAt[Op.lte] = end;
  }

  return {
    ok: true,
    page,
    limit,
    offset: (page - 1) * limit,
    where,
  };
};

export const buildPaginationMeta = ({ page, limit, total }) => {
  const totalPages = total > 0 ? Math.ceil(total / limit) : 0;
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page * limit < total,
    hasPrevPage: page > 1,
  };
};
