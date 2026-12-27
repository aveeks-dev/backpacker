export const MAX_COURSES = 8;

export function parseSharedPlan(raw: string | null) {
  if (raw === null) return null;
  return Array.from(new Set(raw.split(",").map((id) => id.trim()).filter(Boolean)));
}

export function comparePlans(saved: string[], shared: string[]) {
  const added = shared.filter((id) => !saved.includes(id));
  const removed = saved.filter((id) => !shared.includes(id));
  const merged = [...saved, ...added];
  return {
    added,
    removed,
    merged: merged.length <= MAX_COURSES ? merged : null,
    same: !added.length && !removed.length,
  };
}
