import { readEvents } from "../../../shared/sse.mjs";

export async function generateSyllabusStream(courseId, onPreview) {
  const token = localStorage.getItem("token");
  const response = await fetch(`/api/admin/courses/${courseId}/generate-syllabus`, {
    method: "POST",
    headers: {
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent("admin-session-expired"));
      throw new Error("Your session has expired. Please log in again.");
    }
    throw new Error(data?.message || "Syllabus generation failed");
  }
  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    return response.json();
  }
  for await (const { name, data } of readEvents(response.body)) {
    if (name === "delta") onPreview((text) => text + data.text);
    if (name === "reset") onPreview("");
    if (name === "error") throw new Error(data.message || "Syllabus generation failed");
    if (name === "done") return data;
  }
  throw new Error("Connection interrupted. Refresh the syllabus before retrying.");
}
