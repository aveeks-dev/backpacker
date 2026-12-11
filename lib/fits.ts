// "What fits": every course that can still be added to a week the student
// has already built, meaning at least one valid section combination sits
// entirely in their free time. Bundles (valid section combinations merged by
// meeting time) come from the schedule generator and are built once per
// course in buildFitIndex, so a search is one bitset AND per bundle.
// Imports must stay relative (no "@/") so plain Node can run the tests.

import type { Day, ScheduleSection } from "./registrar.ts";
import { buildBundles, buildMask, overlaps, toMinutes, type Bundle, type SchedulableCourse } from "./scheduler.ts";
import { componentLabel, formatMeetings, formatMinutes } from "./format.ts";

/** A busy stretch of one day, in minutes since midnight. */
export type Interval = { day: Day; start: number; end: number };

export type FitCourse = SchedulableCourse & {
  code: string;
  title: string;
  department: string;
  credits: string | null;
};

export type FitLevel = 100 | 200 | 300 | 400;

export type FitFilters = {
  department?: string; // subject code, "EECS"
  level?: FitLevel; // 400 means 400 and above
  credits?: number; // matches "4", and also ranges like "1-4"
  earliestStart?: string; // "HH:MM": nothing may start before this
  latestEnd?: string; // "HH:MM": nothing may end after this
  daysOff?: Day[]; // no meetings on these days, e.g. ["F"]
  exclude?: string[]; // course ids already in the week
  q?: string; // matches code or title
  includeUnscheduled?: boolean; // count combinations with no set meeting time (online, arranged)
};

export type FitOption = {
  sections: Pick<ScheduleSection, "number" | "component" | "meetings" | "instructors">[];
  sameTime: number; // other section combinations meeting at exactly these times
  summary: string; // "Lecture 001 TTh 1pm–2:30pm · Lab 012 F 10am–12pm"
  newDays: Day[]; // days this adds to the student's week
};

export type FitResult = {
  id: string;
  code: string;
  title: string;
  department: string;
  credits: string | null;
  summary: string; // "Fits Tue/Thu 1pm–2:30pm"
  optionCount: number; // distinct meeting-time options that fit
  options: FitOption[]; // best first, capped
};

export type FitSearch = { total: number; results: FitResult[] };

type IndexedBundle = {
  bundle: Bundle;
  start: number; // earliest start, minutes; Infinity when there are no meetings
  end: number; // latest end, minutes; -Infinity when there are no meetings
  dayBits: number;
  timed: boolean;
};

type IndexedCourse = {
  course: FitCourse;
  level: number;
  creditLo: number;
  creditHi: number;
  haystack: string;
  bundles: IndexedBundle[];
};

export type FitIndex = { courses: IndexedCourse[] };

const DAY_ORDER: Day[] = ["M", "T", "W", "Th", "F", "S", "Su"];
const dayBit = (day: Day) => 1 << DAY_ORDER.indexOf(day);

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, "");

function courseLevel(code: string): number {
  const m = code.match(/\b(\d{2,4})/);
  return m ? Math.floor(parseInt(m[1], 10) / 100) * 100 : 0;
}

function creditBounds(credits: string | null): [number, number] {
  const [lo, hi] = (credits ?? "").split("-").map((v) => parseFloat(v));
  if (!Number.isFinite(lo)) return [0, 0];
  return [lo, Number.isFinite(hi) ? hi : lo];
}

function indexBundle(bundle: Bundle): IndexedBundle {
  let start = Infinity;
  let end = -Infinity;
  let dayBits = 0;
  for (const iv of bundle.intervals) {
    start = Math.min(start, iv.start);
    end = Math.max(end, iv.end);
    dayBits |= dayBit(iv.day);
  }
  return { bundle, start, end, dayBits, timed: bundle.intervals.length > 0 };
}

/** Builds every course's section bundles once. Courses with no valid combination are dropped. */
export function buildFitIndex(courses: FitCourse[]): FitIndex {
  const indexed: IndexedCourse[] = [];
  for (const course of courses) {
    const bundles = buildBundles(course).map(indexBundle);
    if (bundles.length === 0) continue;
    const [creditLo, creditHi] = creditBounds(course.credits);
    indexed.push({
      course,
      level: courseLevel(course.code),
      creditLo,
      creditHi,
      haystack: normalize(`${course.code} ${course.title}`),
      bundles,
    });
  }
  return { courses: indexed };
}

/** The student's week as intervals: picked sections plus their own time blocks. */
export function busyIntervals(
  sections: Pick<ScheduleSection, "meetings">[],
  blocks: { days: Day[]; start: string; end: string }[],
): Interval[] {
  const out: Interval[] = [];
  for (const s of sections)
    for (const m of s.meetings) for (const day of m.days) out.push({ day, start: toMinutes(m.start), end: toMinutes(m.end) });
  for (const b of blocks) for (const day of b.days) out.push({ day, start: toMinutes(b.start), end: toMinutes(b.end) });
  return out;
}

function optionSummary(sections: ScheduleSection[]): string {
  return sections.map((s) => `${componentLabel(s.component)} ${s.number} ${formatMeetings(s)}`).join(" · ");
}

function daysOf(bits: number): Day[] {
  return DAY_ORDER.filter((d) => bits & dayBit(d));
}

/** "Fits TTh 4pm–5:30pm, Th 8am–9am": the best option's meeting times, grouped by time. */
function courseSummary(best: IndexedBundle): string {
  if (!best.timed) return "No set meeting time (online or arranged)";
  const byTime = new Map<string, { start: number; end: number; bits: number }>();
  for (const iv of best.bundle.intervals) {
    const key = `${iv.start}-${iv.end}`;
    const group = byTime.get(key) ?? { start: iv.start, end: iv.end, bits: 0 };
    group.bits |= dayBit(iv.day);
    byTime.set(key, group);
  }
  const parts = [...byTime.values()]
    .sort((a, b) => (a.bits & -a.bits) - (b.bits & -b.bits) || a.start - b.start)
    .map((g) => `${daysOf(g.bits).join("")} ${formatMinutes(g.start)}–${formatMinutes(g.end)}`);
  return `Fits ${parts.join(", ")}`;
}

function bitCount(n: number): number {
  let c = 0;
  for (; n; n &= n - 1) c++;
  return c;
}

export type FitPaging = { limit?: number; offset?: number; maxOptions?: number };

/**
 * Courses with at least one section combination that fits around `busy` and
 * the filters, in index order (department, then course number). Each result
 * lists its fitting options, those adding the fewest new days first.
 */
export function findFits(index: FitIndex, busy: Interval[], filters: FitFilters = {}, paging: FitPaging = {}): FitSearch {
  const limit = paging.limit ?? 50;
  const offset = paging.offset ?? 0;
  const maxOptions = paging.maxOptions ?? 3;

  const busyMask = buildMask(busy);
  let busyDays = 0;
  for (const iv of busy) busyDays |= dayBit(iv.day);

  const earliest = filters.earliestStart ? toMinutes(filters.earliestStart) : -Infinity;
  const latest = filters.latestEnd ? toMinutes(filters.latestEnd) : Infinity;
  let offBits = 0;
  for (const d of filters.daysOff ?? []) offBits |= dayBit(d);
  const exclude = new Set(filters.exclude ?? []);
  const needle = filters.q ? normalize(filters.q) : "";
  const includeUnscheduled = filters.includeUnscheduled ?? false;

  const results: FitResult[] = [];
  let total = 0;

  for (const entry of index.courses) {
    const { course } = entry;
    if (exclude.has(course.id)) continue;
    if (filters.department && course.department !== filters.department) continue;
    if (filters.level && (filters.level === 400 ? entry.level < 400 : entry.level !== filters.level)) continue;
    if (filters.credits !== undefined && (filters.credits < entry.creditLo || filters.credits > entry.creditHi)) continue;
    if (needle && !entry.haystack.includes(needle)) continue;

    const fitting: IndexedBundle[] = [];
    for (const b of entry.bundles) {
      if (!b.timed) {
        if (includeUnscheduled) fitting.push(b);
        continue;
      }
      if (b.start < earliest || b.end > latest || b.dayBits & offBits) continue;
      if (overlaps(busyMask, b.bundle.mask)) continue;
      fitting.push(b);
    }
    if (fitting.length === 0) continue;

    total++;
    // Only build details for the page being returned.
    if (total <= offset || results.length >= limit) continue;

    fitting.sort(
      (a, b) =>
        Number(b.timed) - Number(a.timed) ||
        bitCount(a.dayBits & ~busyDays) - bitCount(b.dayBits & ~busyDays) ||
        bitCount(a.dayBits) - bitCount(b.dayBits) ||
        a.start - b.start,
    );
    results.push({
      id: course.id,
      code: course.code,
      title: course.title,
      department: course.department,
      credits: course.credits,
      summary: courseSummary(fitting[0]),
      optionCount: fitting.length,
      options: fitting.slice(0, maxOptions).map((b) => {
        const sections = b.bundle.alternatives[0];
        return {
          sections: sections.map((s) => ({ number: s.number, component: s.component, meetings: s.meetings, instructors: s.instructors })),
          sameTime: b.bundle.alternatives.length - 1,
          summary: optionSummary(sections),
          newDays: daysOf(b.dayBits & ~busyDays),
        };
      }),
    });
  }
  return { total, results };
}
