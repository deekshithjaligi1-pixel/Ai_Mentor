const VALID_TABS = new Set(["explore", "my-courses"]);
const VALID_PRICES = new Set(["free", "paid"]);

export const DEFAULT_CATALOG_SORT = "oldest";
export const DEFAULT_CATALOG_LIMIT = 12;
export const MAX_CATALOG_LIMIT = 50;

export const COURSE_SORT_OPTIONS = [
  { value: "oldest", label: "Oldest first" },
  { value: "newest", label: "Newest first" },
  { value: "title_asc", label: "Title: A–Z" },
  { value: "title_desc", label: "Title: Z–A" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "popular", label: "Most Popular" },
  { value: "rating", label: "Highest Rated" },
];

const VALID_SORTS = new Set(COURSE_SORT_OPTIONS.map((option) => option.value));

const parsePositiveIntParam = (raw, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
  if (raw == null || !/^\d+$/.test(String(raw).trim())) return fallback;
  const value = Number.parseInt(String(raw).trim(), 10);
  if (!Number.isInteger(value) || value < min || value > max) return fallback;
  return value;
};

function parseListParam(rawValue, allowedSet = null, { lowercase = false } = {}) {
  if (!rawValue || typeof rawValue !== "string") return [];
  const seen = new Set();
  const result = [];

  for (const part of rawValue.split(",")) {
    const trimmed = lowercase ? part.trim().toLowerCase() : part.trim();
    if (!trimmed) continue;
    if (allowedSet && !allowedSet.has(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }

  return result;
}

/**
 * Parses and validates course discovery state from URLSearchParams.
 * Unknown or malformed values are dropped and fall back to safe defaults.
 */
export function parseCourseFilters(
  searchParams,
  { validCategories = null, validLevels = null } = {},
) {
  const params =
    searchParams instanceof URLSearchParams
      ? searchParams
      : new URLSearchParams(searchParams || "");

  const rawTab = (params.get("tab") || "").trim().toLowerCase();
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : "explore";

  const searchQuery = (params.get("q") || "").trim();

  const categorySet = validCategories ? new Set(validCategories) : null;
  const levelSet = validLevels ? new Set(validLevels) : null;

  const filters = {
    category: parseListParam(params.get("category"), categorySet),
    level: parseListParam(params.get("level"), levelSet),
    price: parseListParam(params.get("price"), VALID_PRICES, { lowercase: true }),
  };

  return { activeTab, searchQuery, filters };
}

/**
 * Serializes course discovery state into URLSearchParams,
 * omitting empty or default values to keep URLs clean.
 */
export function serializeCourseFilters({
  activeTab = "explore",
  searchQuery = "",
  filters = {},
} = {}) {
  const params = new URLSearchParams();

  if (VALID_TABS.has(activeTab) && activeTab !== "explore") {
    params.set("tab", activeTab);
  }

  const trimmedQuery = String(searchQuery || "").trim();
  if (trimmedQuery) {
    params.set("q", trimmedQuery);
  }

  const category = parseListParam((filters.category || []).join(","));
  if (category.length > 0) {
    params.set("category", category.join(","));
  }

  const level = parseListParam((filters.level || []).join(","));
  if (level.length > 0) {
    params.set("level", level.join(","));
  }

  const price = parseListParam((filters.price || []).join(","), VALID_PRICES, { lowercase: true });
  if (price.length > 0) {
    params.set("price", price.join(","));
  }

  return params;
}

/**
 * Parses full server-paginated course catalog state (filters + sort + pagination)
 * from URLSearchParams, defaulting invalid values cleanly.
 */
export function parseCourseCatalogParams(searchParams, options = {}) {
  const params =
    searchParams instanceof URLSearchParams
      ? searchParams
      : new URLSearchParams(searchParams || "");

  const base = parseCourseFilters(params, options);
  const rawSort = (params.get("sort") || "").trim().toLowerCase();
  const sort = VALID_SORTS.has(rawSort) ? rawSort : DEFAULT_CATALOG_SORT;
  const page = parsePositiveIntParam(params.get("page"), 1, { min: 1, max: 10000 });
  const limit = parsePositiveIntParam(params.get("limit"), DEFAULT_CATALOG_LIMIT, {
    min: 1,
    max: MAX_CATALOG_LIMIT,
  });

  return {
    ...base,
    sort,
    page,
    limit,
  };
}

/**
 * Serializes full server-paginated course catalog state into URLSearchParams,
 * omitting default sort, page 1, and default limit values.
 */
export function serializeCourseCatalogParams({
  activeTab = "explore",
  searchQuery = "",
  filters = {},
  sort = DEFAULT_CATALOG_SORT,
  page = 1,
  limit = DEFAULT_CATALOG_LIMIT,
} = {}) {
  const params = serializeCourseFilters({ activeTab, searchQuery, filters });

  const normalizedSort = String(sort || "")
    .trim()
    .toLowerCase();
  if (VALID_SORTS.has(normalizedSort) && normalizedSort !== DEFAULT_CATALOG_SORT) {
    params.set("sort", normalizedSort);
  }

  const parsedPage = parsePositiveIntParam(page, 1, { min: 1, max: 10000 });
  if (parsedPage > 1) {
    params.set("page", String(parsedPage));
  }

  const parsedLimit = parsePositiveIntParam(limit, DEFAULT_CATALOG_LIMIT, {
    min: 1,
    max: MAX_CATALOG_LIMIT,
  });
  if (parsedLimit !== DEFAULT_CATALOG_LIMIT) {
    params.set("limit", String(parsedLimit));
  }

  return params;
}
