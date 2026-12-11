// Times the "What fits" search across every Winter 2027 course.
//
//   npm run bench:fits
//
// Builds the fit index once (as the API route does on its first request),
// then times searches around a typical week: two courses and an afternoon job.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import type { ScheduleCourse } from "../lib/registrar.ts";
import { buildFitIndex, busyIntervals, findFits } from "../lib/fits.ts";

const RUNS = 30;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schedule = JSON.parse(readFileSync(join(root, "data", "schedule", "WN2027.json"), "utf8")) as { courses: ScheduleCourse[] };

let start = performance.now();
const index = buildFitIndex(schedule.courses);
const buildMs = performance.now() - start;

const sections = (id: string, numbers: string[]) => schedule.courses.find((c) => c.id === id)?.sections.filter((s) => numbers.includes(s.number)) ?? [];
const week = [...sections("eecs-281", ["001", "011"]), ...sections("math-215", ["010", "011"])];
const busy = busyIntervals(week, [{ days: ["M", "W"], start: "15:00", end: "18:00" }]);

const times: number[] = [];
let result = findFits(index, busy);
for (let i = 0; i < RUNS; i++) {
  start = performance.now();
  result = findFits(index, busy, { exclude: ["eecs-281", "math-215"] });
  times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
const bundles = index.courses.reduce((n, c) => n + c.bundles.length, 0);
console.log(`${schedule.courses.length} courses, ${index.courses.length} schedulable, ${bundles} meeting-time options`);
console.log(`index build: ${buildMs.toFixed(0)} ms (once per server process)`);
console.log(`search: median ${times[RUNS >> 1].toFixed(2)} ms, slowest ${times[RUNS - 1].toFixed(2)} ms, ${result.total} courses fit`);
