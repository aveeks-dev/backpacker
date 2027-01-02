export const MAX_COURSES = 8;

export function parseSharedPlan(raw: string | null) {
  if (raw === null) return null;
  return Array.from(new Set(raw.split(",").map((id) => id.trim()).filter(Boolean)));
}

/** Add a whole requirement or none of it. Never trim an existing plan. */
export function withCourses(saved: string[], requested: readonly string[]) {
  const next = Array.from(new Set([...saved, ...requested]));
  return next.length <= MAX_COURSES ? next : null;
}

export function comparePlans(saved: string[], shared: string[]) {
  const added = shared.filter((id) => !saved.includes(id));
  const removed = saved.filter((id) => !shared.includes(id));
  return {
    added,
    removed,
    merged: withCourses(saved, added),
    same: !added.length && !removed.length,
  };
}
