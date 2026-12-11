import { getAllCourses, getCourse, getDepartments, isOffered } from "@/lib/courses";
import { buildFitIndex, busyIntervals, findFits, type FitFilters, type FitIndex, type FitLevel } from "@/lib/fits";
import type { Day, ScheduleSection } from "@/lib/registrar";

// POST /api/fits
// {
//   picks: { "eecs-281": ["001", "011"] },         // the calendar's picked sections
//   blocks: [{ days: ["M"], start: "15:00", end: "18:00" }],  // the student's own time
//   exclude: ["eecs-281"],                          // course ids already in the week
//   filters: { department, level, credits, earliestStart, latestEnd, daysOff, q, includeUnscheduled },
//   offset: 0, limit: 30
// }
// -> { total, offset, results: FitResult[] }
//
// The search runs here so the browser never downloads every section.

const MAX_BODY_BYTES = 16_000;
const MAX_PICKED_COURSES = 20;
const MAX_SECTIONS_PER_COURSE = 6;
const MAX_BLOCKS = 40;
const MAX_EXCLUDE = 50;
const MAX_LIMIT = 50;
const MAX_OFFSET = 10_000;
const MAX_QUERY = 60;

const DAYS = new Set<Day>(["M", "T", "W", "Th", "F", "S", "Su"]);
const LEVELS = new Set<number>([100, 200, 300, 400]);
const COURSE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SECTION_NUMBER = /^[0-9A-Za-z]{1,4}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

let index: FitIndex | null = null;
let departments: Set<string> | null = null;

/** Built on the first request, then reused for the life of the server process. */
function getIndex(): FitIndex {
  index ??= buildFitIndex(getAllCourses().filter(isOffered));
  return index;
}

class BadRequest extends Error {}

function fail(message: string): never {
  throw new BadRequest(message);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function list(v: unknown, max: number, name: string): unknown[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) fail(`${name} must be an array`);
  if (v.length > max) fail(`${name} can have at most ${max} entries`);
  return v;
}

function clock(v: unknown, name: string): string {
  if (typeof v !== "string" || !CLOCK.test(v)) fail(`${name} must be a 24-hour "HH:MM" time`);
  return v;
}

function days(v: unknown, name: string): Day[] {
  const out = list(v, 7, name).map((d) => {
    if (typeof d !== "string" || !DAYS.has(d as Day)) fail(`${name} has an unknown day`);
    return d as Day;
  });
  return [...new Set(out)];
}

function courseId(v: unknown, name: string): string {
  if (typeof v !== "string" || v.length > 40 || !COURSE_ID.test(v)) fail(`${name} has an invalid course id`);
  return v;
}

function int(v: unknown, fallback: number, min: number, max: number, name: string): number {
  if (v === undefined) return fallback;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) fail(`${name} must be a whole number from ${min} to ${max}`);
  return v;
}

function parsePicks(v: unknown): ScheduleSection[] {
  if (v === undefined) return [];
  if (!isObject(v)) fail("picks must be an object");
  const entries = Object.entries(v);
  if (entries.length > MAX_PICKED_COURSES) fail(`picks can have at most ${MAX_PICKED_COURSES} courses`);
  const sections: ScheduleSection[] = [];
  for (const [id, numbers] of entries) {
    courseId(id, "picks");
    const wanted = list(numbers, MAX_SECTIONS_PER_COURSE, `picks.${id}`).map((n) => {
      if (typeof n !== "string" || !SECTION_NUMBER.test(n)) fail(`picks.${id} has an invalid section number`);
      return n;
    });
    // Unknown courses or sections (say, from an older term) take up no time.
    const course = getCourse(id);
    if (course) sections.push(...course.sections.filter((s) => wanted.includes(s.number)));
  }
  return sections;
}

function parseBlocks(v: unknown) {
  return list(v, MAX_BLOCKS, "blocks").map((b, i) => {
    if (!isObject(b)) fail(`blocks[${i}] must be an object`);
    const start = clock(b.start, `blocks[${i}].start`);
    const end = clock(b.end, `blocks[${i}].end`);
    if (end <= start) fail(`blocks[${i}] must end after it starts`);
    return { days: days(b.days, `blocks[${i}].days`), start, end };
  });
}

function parseFilters(v: unknown, exclude: string[]): FitFilters {
  if (v === undefined) return { exclude };
  if (!isObject(v)) fail("filters must be an object");
  const filters: FitFilters = { exclude };
  if (v.department !== undefined && v.department !== "") {
    departments ??= new Set(getDepartments());
    if (typeof v.department !== "string" || !departments.has(v.department)) fail("filters.department is not a known subject");
    filters.department = v.department;
  }
  if (v.level !== undefined) {
    if (typeof v.level !== "number" || !LEVELS.has(v.level)) fail("filters.level must be 100, 200, 300, or 400");
    filters.level = v.level as FitLevel;
  }
  if (v.credits !== undefined) filters.credits = int(v.credits, 0, 0, 20, "filters.credits");
  if (v.earliestStart !== undefined) filters.earliestStart = clock(v.earliestStart, "filters.earliestStart");
  if (v.latestEnd !== undefined) filters.latestEnd = clock(v.latestEnd, "filters.latestEnd");
  if (v.daysOff !== undefined) filters.daysOff = days(v.daysOff, "filters.daysOff");
  if (v.q !== undefined) {
    if (typeof v.q !== "string" || v.q.length > MAX_QUERY) fail(`filters.q must be text up to ${MAX_QUERY} characters`);
    filters.q = v.q.trim();
  }
  if (v.includeUnscheduled !== undefined) {
    if (typeof v.includeUnscheduled !== "boolean") fail("filters.includeUnscheduled must be true or false");
    filters.includeUnscheduled = v.includeUnscheduled;
  }
  return filters;
}

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return Response.json({ error: "Request is too large" }, { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return Response.json({ error: "Request is too large" }, { status: 413 });

  try {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      fail("Body must be JSON");
    }
    if (!isObject(body)) fail("Body must be a JSON object");

    const sections = parsePicks(body.picks);
    const blocks = parseBlocks(body.blocks);
    // Courses already in the week are never suggested again.
    const exclude = list(body.exclude, MAX_EXCLUDE, "exclude").map((id) => courseId(id, "exclude"));
    if (isObject(body.picks)) exclude.push(...Object.keys(body.picks));
    const filters = parseFilters(body.filters, exclude);
    const offset = int(body.offset, 0, 0, MAX_OFFSET, "offset");
    const limit = int(body.limit, 30, 1, MAX_LIMIT, "limit");

    const { total, results } = findFits(getIndex(), busyIntervals(sections, blocks), filters, { offset, limit });
    return Response.json({ total, offset, results });
  } catch (err) {
    if (err instanceof BadRequest) return Response.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
