import type { CourseSummary } from "./courses";

// Only validated summaries may become selectable course IDs.
export function readSearchResponse(data: unknown): CourseSummary[] {
  if (!data || typeof data !== "object" || !("courses" in data) || !Array.isArray(data.courses)) {
    throw new Error("Missing search results");
  }
  const ids = new Set<string>();
  for (const entry of data.courses) {
    if (!entry || typeof entry.id !== "string" || !entry.id.trim() || ids.has(entry.id) ||
        typeof entry.code !== "string" || !entry.code.trim() || typeof entry.title !== "string" ||
        typeof entry.offered !== "boolean" || (entry.credits !== null && typeof entry.credits !== "string")) {
      throw new Error("Invalid course summary");
    }
    ids.add(entry.id);
  }
  return data.courses;
}
