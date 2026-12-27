import { describe, expect, it } from "vitest";
import {
  DEFAULT_CATALOG_LIMIT,
  DEFAULT_CATALOG_SORT,
  parseCourseCatalogParams,
  parseCourseFilters,
  serializeCourseCatalogParams,
  serializeCourseFilters,
} from "../utils/courseFiltersUrl";

describe("courseFiltersUrl", () => {
  it("parses valid tab, search query, category, level, and price", () => {
    const params = new URLSearchParams(
      "tab=my-courses&q=react&category=Web,Database&level=Beginner&price=free,paid",
    );
    const result = parseCourseFilters(params);

    expect(result).toEqual({
      activeTab: "my-courses",
      searchQuery: "react",
      filters: {
        category: ["Web", "Database"],
        level: ["Beginner"],
        price: ["free", "paid"],
      },
    });
  });

  it("normalizes case for tab and price (Free/Paid)", () => {
    const params = new URLSearchParams("tab=MY-COURSES&price=Free,PAID");
    const result = parseCourseFilters(params);

    expect(result.activeTab).toBe("my-courses");
    expect(result.filters.price).toEqual(["free", "paid"]);
  });

  it("drops unknown or malformed values and falls back safely", () => {
    const params = new URLSearchParams("tab=invalid&price=crypto,free,free&category= ,AI,&level=");
    const result = parseCourseFilters(params, {
      validCategories: ["Web", "AI"],
      validLevels: ["Beginner"],
    });

    expect(result).toEqual({
      activeTab: "explore",
      searchQuery: "",
      filters: {
        category: ["AI"],
        level: [],
        price: ["free"],
      },
    });
  });

  it("serializes state while omitting default and empty values", () => {
    const params = serializeCourseFilters({
      activeTab: "explore",
      searchQuery: "   ",
      filters: { category: ["Web"], level: [], price: ["Free"] },
    });

    expect(params.toString()).toBe("category=Web&price=free");
  });

  it("parses and serializes sort, page, and limit cleanly with safe defaults", () => {
    const parsed = parseCourseCatalogParams(
      new URLSearchParams("tab=explore&q=node&sort=PRICE_ASC&page=3&limit=24"),
    );

    expect(parsed).toEqual({
      activeTab: "explore",
      searchQuery: "node",
      filters: { category: [], level: [], price: [] },
      sort: "price_asc",
      page: 3,
      limit: 24,
    });

    const sanitized = parseCourseCatalogParams(
      new URLSearchParams("sort=DROP_TABLE&page=-5&limit=999"),
    );
    expect(sanitized.sort).toBe(DEFAULT_CATALOG_SORT);
    expect(sanitized.page).toBe(1);
    expect(sanitized.limit).toBe(DEFAULT_CATALOG_LIMIT);

    const cleanSerialized = serializeCourseCatalogParams({
      activeTab: "explore",
      searchQuery: "",
      filters: { category: ["Web"], level: [], price: [] },
      sort: DEFAULT_CATALOG_SORT,
      page: 1,
      limit: DEFAULT_CATALOG_LIMIT,
    });
    expect(cleanSerialized.toString()).toBe("category=Web");

    const fullSerialized = serializeCourseCatalogParams({
      activeTab: "my-courses",
      searchQuery: "react",
      filters: { category: ["Web"], level: ["Beginner"], price: ["free"] },
      sort: "newest",
      page: 2,
      limit: 24,
    });
    expect(fullSerialized.toString()).toBe(
      "tab=my-courses&q=react&category=Web&level=Beginner&price=free&sort=newest&page=2&limit=24",
    );
  });
});
