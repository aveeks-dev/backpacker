// "Compare with friends": a person's week packed into a short, URL-safe code
// that lives after the # of a link, plus the comparisons the Friends page
// draws from it. No accounts: the link is the whole record. Imports must
// stay relative (no "@/") so plain Node can run the tests.

import type { Day } from "./registrar.ts";
import type { Picks, TimeBlock } from "./calendar.ts";

/** Busy time with no label, so a shared link never says what it is. */
export type Busy = { days: Day[]; start: number; end: number }; // minutes from midnight

export type Week = { name: string; picks: Picks; busy: Busy[] };

export type Interval = { day: Day; start: number; end: number };

export const MAX_NAME = 24;
export const MAX_COURSES = 12;
export const MAX_SECTIONS = 6;
export const MAX_BUSY = 30;
const MAX_CODE = 2000;
const VERSION = "1";

// Encoded string, before base64url:
//   1~Sam~eecs-281:001.011,math-215:002~MWf0-hi,Rs0-u0
// version ~ name ~ course:section.section,... ~ days start-end (base36 minutes),...
const DAY_ORDER: Day[] = ["M", "T", "W", "Th", "F", "S", "Su"];
const DAY_CODE: Record<Day, string> = { M: "M", T: "T", W: "W", Th: "R", F: "F", S: "S", Su: "U" };
const CODE_DAY: Record<string, Day> = Object.fromEntries(DAY_ORDER.map((d) => [DAY_CODE[d], d]));

const COURSE_ID = /^[a-z0-9]{1,12}-[a-z0-9]{1,8}$/;
const SECTION = /^[0-9]{3}$/;
const CODE = /^[A-Za-z0-9_-]+$/;

/** Trims a display name to something short and printable. */
export function cleanName(name: string): string {
  const flat = name.replace(/[~\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return Array.from(flat).slice(0, MAX_NAME).join("").trim();
}

function toBase64Url(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(code: string): string {
  const binary = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

const sortDays = (days: Day[]) => DAY_ORDER.filter((d) => days.includes(d));

function validBusy(b: Busy): boolean {
  return (
    Array.isArray(b.days) &&
    b.days.length > 0 &&
    b.days.every((d) => DAY_ORDER.includes(d)) &&
    Number.isInteger(b.start) &&
    Number.isInteger(b.end) &&
    b.start >= 0 &&
    b.end <= 24 * 60 &&
    b.start < b.end
  );
}

/** A week as a short base64url code for the part of a link after #w=. */
export function encodeWeek(week: Week): string {
  const courses = Object.entries(week.picks)
    .map(([id, numbers]) => [id, [...new Set(numbers.filter((n) => SECTION.test(n)))].sort().slice(0, MAX_SECTIONS)] as const)
    .filter(([id, numbers]) => COURSE_ID.test(id) && numbers.length > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, MAX_COURSES)
    .map(([id, numbers]) => `${id}:${numbers.join(".")}`);
  const busy = [
    ...new Set(
      week.busy
        .filter(validBusy)
        .map((b) => `${sortDays(b.days).map((d) => DAY_CODE[d]).join("")}${b.start.toString(36)}-${b.end.toString(36)}`),
    ),
  ].slice(0, MAX_BUSY);
  return toBase64Url([VERSION, cleanName(week.name), courses.join(","), busy.join(",")].join("~"));
}

/** The week in a code, or null for anything malformed. Never throws. */
export function decodeWeek(code: unknown): Week | null {
  try {
    if (typeof code !== "string" || code.length > MAX_CODE || !CODE.test(code)) return null;
    const parts = fromBase64Url(code).split("~");
    if (parts.length !== 4 || parts[0] !== VERSION) return null;
    const [, rawName, rawCourses, rawBusy] = parts;

    const picks: Picks = {};
    const courses = rawCourses ? rawCourses.split(",") : [];
    if (courses.length > MAX_COURSES) return null;
    for (const entry of courses) {
      const [id, numbers, extra] = entry.split(":");
      if (extra !== undefined || !COURSE_ID.test(id) || !numbers || picks[id]) return null;
      const list = numbers.split(".");
      if (list.length > MAX_SECTIONS || !list.every((n) => SECTION.test(n))) return null;
      picks[id] = [...new Set(list)];
    }

    const busy: Busy[] = [];
    const blocks = rawBusy ? rawBusy.split(",") : [];
    if (blocks.length > MAX_BUSY) return null;
    for (const entry of blocks) {
      const match = /^([MTWRFSU]{1,7})([0-9a-z]{1,3})-([0-9a-z]{1,3})$/.exec(entry);
      if (!match) return null;
      const days = [...new Set(Array.from(match[1], (ch) => CODE_DAY[ch]))];
      const b: Busy = { days: sortDays(days), start: parseInt(match[2], 36), end: parseInt(match[3], 36) };
      if (!validBusy(b)) return null;
      busy.push(b);
    }

    return { name: cleanName(rawName), picks, busy };
  } catch {
    return null;
  }
}

/** The code from a pasted link ("…/friends#w=CODE"), a bare "#w=CODE", or a bare code. */
export function codeFromText(text: string): string | null {
  const trimmed = text.trim();
  const match = /[#?&]w=([A-Za-z0-9_-]+)/.exec(trimmed);
  if (match) return match[1];
  return CODE.test(trimmed) ? trimmed : null;
}

/** Every week link in pasted text, one per line or separated by spaces. */
export function weeksFromText(text: string): { code: string; week: Week }[] {
  const found: { code: string; week: Week }[] = [];
  for (const piece of text.split(/\s+/)) {
    if (!piece) continue;
    const code = codeFromText(piece);
    const week = code ? decodeWeek(code) : null;
    if (code && week && !found.some((f) => f.code === code)) found.push({ code, week });
  }
  return found;
}

/** A calendar's time blocks as unlabeled busy time. */
export function busyFromBlocks(blocks: TimeBlock[]): Busy[] {
  const minutes = (clock: string) => {
    const [h, m] = clock.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  return blocks.map((b) => ({ days: sortDays(b.days), start: minutes(b.start), end: minutes(b.end) })).filter(validBusy);
}

export function busyIntervals(busy: Busy[]): Interval[] {
  return busy.flatMap((b) => b.days.map((day) => ({ day, start: b.start, end: b.end })));
}

export type FreeOptions = { days?: Day[]; from?: number; to?: number; minLength?: number };

/**
 * Gaps of at least minLength minutes, between from and to on each day, when
 * none of the busy intervals are happening. Defaults: weekdays, 8am-8pm, 30 min.
 */
export function freeTogether(busy: Interval[], { days = ["M", "T", "W", "Th", "F"], from = 8 * 60, to = 20 * 60, minLength = 30 }: FreeOptions = {}): Interval[] {
  const free: Interval[] = [];
  for (const day of days) {
    const taken = busy
      .filter((b) => b.day === day && b.end > from && b.start < to)
      .sort((a, b) => a.start - b.start);
    let cursor = from;
    for (const b of taken) {
      if (b.start - cursor >= minLength) free.push({ day, start: cursor, end: b.start });
      cursor = Math.max(cursor, b.end);
    }
    if (to - cursor >= minLength) free.push({ day, start: cursor, end: to });
  }
  return free;
}

/** Courses both people picked, with the section numbers they share. */
export function sharedClasses(mine: Picks, theirs: Picks): { courseId: string; sameSections: string[] }[] {
  return Object.keys(mine)
    .filter((id) => (mine[id]?.length ?? 0) > 0 && (theirs[id]?.length ?? 0) > 0)
    .sort()
    .map((courseId) => ({ courseId, sameSections: mine[courseId].filter((n) => theirs[courseId].includes(n)) }));
}

type Timetable = ReadonlyMap<string, {
  code: string;
  sections: { number: string; meetings: { days: Day[] }[] }[];
}>;

/** Explain gaps in the evidence for availability without exposing private block labels. */
export function availabilityGaps(picks: Picks, busy: Busy[], courses: Timetable): string[] {
  const gaps: string[] = [];
  let hasPicks = false;
  for (const [id, numbers] of Object.entries(picks)) {
    const course = courses.get(id);
    for (const number of new Set(numbers)) {
      hasPicks = true;
      const section = course?.sections.find(s => s.number === number);
      const label = (course?.code ?? id.replace("-", " ").toUpperCase()) + " " + number;
      if (!section) gaps.push(label + " (unavailable)");
      else if (!section.meetings.length || section.meetings.some(m => !m.days.length)) {
        gaps.push(label + " (time not listed)");
      }
    }
  }
  if (!hasPicks && !busy.length) gaps.push("no schedule entered");
  return gaps;
}
