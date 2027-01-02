import type { Picks } from "./calendar.ts";

/** Compare entire section bundles, ignoring display order. Include obsolete IDs. */
export function calendarChanges(current: Picks, proposed: Picks) {
  const changes = [];
  for (const id of new Set([...Object.keys(current), ...Object.keys(proposed)])) {
    const before = Object.hasOwn(current, id) ? current[id] : [];
    const after = Object.hasOwn(proposed, id) ? proposed[id] : [];
    const sorted = [...after].sort();
    if (before.length === after.length && [...before].sort().every((n, i) => n === sorted[i])) continue;
    changes.push({ id, before, after });
  }
  return changes;
}
