import axios from "axios";
import { normalizeApiError } from "./errorHandling.js";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";
export const SESSION_EXPIRED_EVENT = "auth:session-expired";

function isProtectedApi(url) {
  const target = new URL(url, window.location.origin);
  return (
    [window.location.origin, new URL(API_BASE_URL).origin].includes(target.origin) &&
    target.pathname.startsWith("/api/") &&
    !target.pathname.startsWith("/api/auth/")
  );
}

export function handleUnauthorized(url, authorization) {
  if (!isProtectedApi(url) || !authorization?.startsWith("Bearer ")) return;
  const token = authorization.slice(7);
  // Ignore duplicate responses and responses from a previous login.
  if (!token || localStorage.getItem("token") !== token) return;
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  localStorage.removeItem("preferencesSkipped");
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

export const apiFetch = async (url, options = {}) => {
  const target = url.startsWith("/api/") ? `${API_BASE_URL.replace(/\/$/, "")}${url}` : url;
  const headers = new Headers(options.headers);
  const token = localStorage.getItem("token");
  if (isProtectedApi(target) && token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (typeof options.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response;
  try {
    response = await window.fetch(target, { ...options, headers });
  } catch (error) {
    throw normalizeApiError(error);
  }

  if (response.status === 401) {
    handleUnauthorized(target, headers.get("Authorization"));
  }
  // Preserve the Response contract for existing callers.
  return response;
};

export function buildCourseCatalogQuery({
  q = "",
  category = [],
  level = [],
  price = [],
  sort = "oldest",
  page = 1,
  limit = 12,
} = {}) {
  const params = new URLSearchParams({
    paginated: "true",
    page: String(Math.max(1, Number.parseInt(page, 10) || 1)),
    limit: String(Math.max(1, Number.parseInt(limit, 10) || 12)),
  });

  const trimmedQuery = String(q || "").trim();
  if (trimmedQuery) params.set("q", trimmedQuery);
  if (Array.isArray(category) && category.length > 0) params.set("category", category.join(","));
  if (Array.isArray(level) && level.length > 0) params.set("level", level.join(","));
  if (Array.isArray(price) && price.length > 0) params.set("price", price.join(","));
  if (sort && sort !== "oldest") params.set("sort", sort);

  return params;
}

const normalizeCatalogPayload = (payload, { page = 1, limit = 12 } = {}) => {
  if (Array.isArray(payload)) {
    const total = payload.length;
    return {
      courses: payload,
      pagination: {
        page: 1,
        limit: total || limit,
        total,
        totalPages: total > 0 ? 1 : 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
      facets: { categories: [], levels: [] },
    };
  }

  const courses = Array.isArray(payload?.courses) ? payload.courses : [];
  const total = Number(payload?.pagination?.total ?? courses.length);
  const currentLimit = Number(payload?.pagination?.limit ?? limit) || 12;
  const totalPages =
    payload?.pagination?.totalPages ?? (total > 0 ? Math.ceil(total / currentLimit) : 0);

  return {
    courses,
    pagination: {
      page: Number(payload?.pagination?.page ?? page) || 1,
      limit: currentLimit,
      total,
      totalPages,
      hasNextPage: Boolean(payload?.pagination?.hasNextPage),
      hasPrevPage: Boolean(payload?.pagination?.hasPrevPage),
    },
    facets: {
      categories: Array.isArray(payload?.facets?.categories) ? payload.facets.categories : [],
      levels: Array.isArray(payload?.facets?.levels) ? payload.facets.levels : [],
    },
  };
};

async function fetchCatalogEndpoint(basePath, params = {}, options = {}) {
  const query = buildCourseCatalogQuery(params).toString();
  const response = await apiFetch(`${basePath}?${query}`, options);
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      body?.error?.message || body?.message || "Courses could not be loaded. Please try again.";
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return normalizeCatalogPayload(body, params);
}

export function fetchCourseCatalog(params = {}, options = {}) {
  return fetchCatalogEndpoint("/api/courses", params, options);
}

export function fetchMyCourseCatalog(params = {}, options = {}) {
  return fetchCatalogEndpoint("/api/courses/my-courses", params, options);
}

export async function fetchCourseLessons(courseId, options = {}) {
  return apiFetch(`/api/courses/${courseId}/learning`, options);
}

const inspectAxiosResponse = (response) => {
  if (response?.status === 401) {
    const config = response.config;
    const url = axios.getUri(config);
    const headers = axios.AxiosHeaders.from(config.headers);
    handleUnauthorized(url, headers.get("Authorization"));
  }
};

axios.interceptors.response.use(
  (response) => {
    inspectAxiosResponse(response);
    return response;
  },
  (error) => {
    inspectAxiosResponse(error.response);
    return Promise.reject(error);
  },
);

const parseJsonResponse = async (response) => {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
};

const extractDownloadFilename = (contentDisposition) => {
  if (!contentDisposition || typeof contentDisposition !== "string") {
    return "account-data-export.json";
  }
  const match = /filename="?([^";\n]+)"?/i.exec(contentDisposition);
  return match?.[1]?.trim() || "account-data-export.json";
};

const toApiError = (response, payload, fallbackMessage) => {
  const normalized = normalizeApiError(
    { response: { status: response.status, data: payload } },
    fallbackMessage,
  );
  const error = new Error(normalized.message);
  error.code = normalized.code;
  error.status = normalized.status;
  error.details = normalized.details;
  return error;
};

export const requestAccountDataExport = async () => {
  const response = await apiFetch("/api/users/data-export", { method: "POST" });
  const payload = await parseJsonResponse(response);
  if (!response.ok) {
    throw toApiError(response, payload, "Failed to start account data export.");
  }
  return payload;
};

export const getLatestAccountDataExport = async () => {
  const response = await apiFetch("/api/users/data-export", { method: "GET" });
  const payload = await parseJsonResponse(response);
  if (!response.ok) {
    throw toApiError(response, payload, "Failed to fetch account data export status.");
  }
  return payload;
};

export const getAccountDataExportStatus = async (jobId) => {
  const response = await apiFetch(`/api/users/data-export/${encodeURIComponent(jobId)}`, {
    method: "GET",
  });
  const payload = await parseJsonResponse(response);
  if (!response.ok) {
    throw toApiError(response, payload, "Failed to check account data export status.");
  }
  return payload;
};

export const downloadAccountDataExport = async (downloadUrl) => {
  if (typeof downloadUrl !== "string" || !downloadUrl.startsWith("/api/users/data-export/")) {
    throw new Error("Invalid export download URL.");
  }
  const response = await apiFetch(downloadUrl, { method: "GET" });
  if (!response.ok) {
    const payload = await parseJsonResponse(response);
    throw toApiError(response, payload, "Failed to download account data export.");
  }
  const blob = await response.blob();
  const filename = extractDownloadFilename(response.headers?.get?.("Content-Disposition"));
  return { blob, filename };
};

export default API_BASE_URL;
