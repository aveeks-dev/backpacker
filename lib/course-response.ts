import type { Course } from "./courses";

// Plan may remove retired IDs after a successful lookup. A truncated response
// must never masquerade as confirmation that the omitted courses were retired.
export function readCourseResponse(ids: string[], data: unknown): Course[] {
  if (!data || typeof data !== "object" || !("courses" in data) || !Array.isArray(data.courses)) {
    throw new Error("Missing course list");
  }
  const pending = new Set(ids);
  for (const course of data.courses) {
    if (!course || !Array.isArray(course.sections) || typeof course.code !== "string" || !pending.delete(course.id)) {
      throw new Error("Invalid course entry");
    }
  }
  const missing = "missing" in data ? data.missing : [];
  if (!Array.isArray(missing) || missing.some((id) => !pending.delete(id)) || pending.size) {
    throw new Error("Incomplete course lookup");
  }
  return data.courses;
}
