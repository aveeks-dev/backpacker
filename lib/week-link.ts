import type { Picks, TimeBlock } from "./calendar.ts";
import { busyFromBlocks, busyIntervals, decodeWeek, encodeWeek, MAX_BUSY, MAX_COURSES, MAX_SECTIONS, type Busy } from "./friends.ts";

type LinkPreview = { code: string; summary: string };

// Combine only touching or overlapping ranges on the same day, then pack
// identical ranges on different days into a single entry in the existing format.
function compactBusy(busy: Busy[]): Busy[] {
  const intervals = busyIntervals(busy).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
  const merged: typeof intervals = [];
  for (const interval of intervals) {
    const last = merged.at(-1);
    if (last && last.day === interval.day && last.end >= interval.start) {
      last.end = Math.max(last.end, interval.end);
    } else merged.push(interval);
  }
  const groups = new Map<string, Busy>();
  for (const { day, start, end } of merged) {
    const key = start + "-" + end;
    const group = groups.get(key);
    if (group) group.days.push(day);
    else groups.set(key, { days: [day], start, end });
  }
  return Array.from(groups.values());
}

const blocked = (summary: string): LinkPreview => ({ code: "", summary });
const clock = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;

export function previewWeek(name: string, picks: Picks, blocks: TimeBlock[], includeBusy: boolean): LinkPreview {
  const courses = Object.entries(picks).filter(([, numbers]) => numbers.length);
  if (courses.length > MAX_COURSES) return blocked(`Selected ${courses.length} courses. A link fits up to ${MAX_COURSES}.`);
  let sections = 0;
  for (const [id, numbers] of courses) {
    const count = new Set(numbers).size;
    if (count > MAX_SECTIONS) return blocked(`Choose at most ${MAX_SECTIONS} sections for ${id.toUpperCase()}.`);
    sections += count;
  }
  const selected = includeBusy ? blocks : [];
  let busy = busyFromBlocks(selected);
  if (busy.length !== selected.length || selected.some(b =>
    !clock.test(b.start) || (!clock.test(b.end) && b.end !== "24:00") || b.days.some(d => !["Su","M","T","W","Th","F","S"].includes(d))
  )) return blocked("A time block has an invalid day or time. Edit it or turn off busy sharing.");
  if (!sections && !busy.length) return blocked("Pick a section or include busy time first.");
  if (busy.length > MAX_BUSY) {
    // A recurring block can span many days. Expanding and recombining
    // such blocks can require more entries than the original grouping.
    const unique = [...new Map(busy.map(b => [JSON.stringify(b), b])).values()];
    busy = unique.length <= MAX_BUSY ? unique : compactBusy(unique);
  }
  if (busy.length > MAX_BUSY) return blocked(`Busy time needs ${busy.length} entries. A link fits ${MAX_BUSY}. Edit your blocks or turn off busy sharing.`);

  const code = encodeWeek({ name, picks, busy });
  const decoded = decodeWeek(code);
  if (!decoded || courses.some(([id, numbers]) => numbers.some(n => !decoded.picks[id]?.includes(n)))) {
    return blocked("A selection cannot be shared. Check your course and section numbers.");
  }
  const times = selected.length;
  return { code, summary: `${sections} section${sections === 1 ? "" : "s"} · ${times} busy block${times === 1 ? "" : "s"} · No block labels` };
}
