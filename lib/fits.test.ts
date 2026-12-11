import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ScheduleCourse, ScheduleSection } from "./registrar.ts";
import { buildFitIndex, busyIntervals, findFits, type FitCourse } from "./fits.ts";

function section(number: string, component: string, days: string, start: string, end: string): ScheduleSection {
  const dayList = days.match(/Th|Su|[MTWFS]/g) as ScheduleSection["meetings"][number]["days"];
  return {
    classNumber: `${component}${number}`,
    number,
    component,
    instructors: [],
    meetings: days ? [{ days: dayList, start, end, location: "" }] : [],
  };
}

function course(id: string, sections: ScheduleSection[], credits = "4"): FitCourse {
  const [dept, num] = id.split("-");
  return { id, code: `${dept.toUpperCase()} ${num}`, title: `Title ${id}`, department: dept.toUpperCase(), credits, sections };
}

// math-215: lecture 010 owns lab 011, lecture 020 owns lab 021.
const math = course("math-215", [
  section("010", "LEC", "MWF", "09:00", "10:00"),
  section("011", "LAB", "Th", "10:00", "11:00"),
  section("020", "LEC", "MWF", "13:00", "14:00"),
  section("021", "LAB", "T", "08:00", "09:00"),
]);
const hist = course("hist-101", [section("001", "LEC", "TTh", "13:00", "14:30")], "3");
const eecs = course("eecs-482", [section("001", "LEC", "MW", "10:30", "12:00"), section("002", "LEC", "MW", "15:00", "16:30")]);
const online = course("comm-401", [section("001", "LEC", "", "", "")], "3");
const index = buildFitIndex([eecs, hist, math, online]);

const ids = (r: ReturnType<typeof findFits>) => r.results.map((c) => c.id);

test("an empty week fits every course with a set meeting time", () => {
  const r = findFits(index, []);
  assert.deepEqual(ids(r), ["eecs-482", "hist-101", "math-215"]);
  assert.equal(r.total, 3);
});

test("a course fits only through a combination that is entirely free", () => {
  // Busy MWF 9-10 knocks out lecture 010, so only 020 + 021 is left.
  const busy = busyIntervals([], [{ days: ["M", "W", "F"], start: "09:00", end: "10:00" }]);
  const fit = findFits(index, busy).results.find((c) => c.id === "math-215");
  assert.ok(fit);
  assert.equal(fit.optionCount, 1);
  assert.deepEqual(fit.options[0].sections.map((s) => s.number), ["020", "021"]);
});

test("linking is respected: a free lab never pairs with another lecture's slot", () => {
  // Block lecture 020 and lab 011: 010 still needs 011, 020 is gone, so nothing fits.
  const busy = busyIntervals([], [
    { days: ["M"], start: "13:00", end: "13:30" },
    { days: ["Th"], start: "10:00", end: "11:00" },
  ]);
  assert.ok(!ids(findFits(index, busy)).includes("math-215"));
});

test("picked sections count as busy and touching meetings don't conflict", () => {
  const busy = busyIntervals([hist.sections[0]], []);
  const r = findFits(index, busy, { exclude: ["hist-101"] });
  // hist is excluded; math 020 lab on Tuesday 8-9 ends before hist starts.
  assert.deepEqual(ids(r), ["eecs-482", "math-215"]);
  const back = busyIntervals([], [{ days: ["T"], start: "14:30", end: "15:00" }]);
  assert.ok(ids(findFits(index, back)).includes("hist-101"));
});

test("time and day filters", () => {
  assert.deepEqual(ids(findFits(index, [], { earliestStart: "10:00" })), ["eecs-482", "hist-101"]);
  assert.deepEqual(ids(findFits(index, [], { latestEnd: "12:00" })), ["eecs-482", "math-215"]);
  assert.deepEqual(ids(findFits(index, [], { daysOff: ["F"] })), ["eecs-482", "hist-101"]);
});

test("subject, level, credits, and text filters", () => {
  assert.deepEqual(ids(findFits(index, [], { department: "MATH" })), ["math-215"]);
  assert.deepEqual(ids(findFits(index, [], { level: 400 })), ["eecs-482"]);
  assert.deepEqual(ids(findFits(index, [], { level: 100 })), ["hist-101"]);
  assert.deepEqual(ids(findFits(index, [], { credits: 3 })), ["hist-101"]);
  assert.deepEqual(ids(findFits(index, [], { q: "eecs 48" })), ["eecs-482"]);
});

test("credit ranges match any value inside them", () => {
  const research = course("bio-300", [section("001", "LEC", "F", "15:00", "16:00")], "1-4");
  const idx = buildFitIndex([research]);
  assert.equal(findFits(idx, [], { credits: 2 }).total, 1);
  assert.equal(findFits(idx, [], { credits: 5 }).total, 0);
});

test("courses with no set time appear only when asked for", () => {
  assert.ok(!ids(findFits(index, [])).includes("comm-401"));
  const r = findFits(index, [], { includeUnscheduled: true });
  const fit = r.results.find((c) => c.id === "comm-401");
  assert.ok(fit);
  assert.match(fit.summary, /No set meeting time/);
});

test("options that add no new campus days come first, with a readable summary", () => {
  const busy = busyIntervals([], [{ days: ["M", "W"], start: "08:00", end: "09:00" }]);
  const fit = findFits(index, busy).results.find((c) => c.id === "eecs-482")!;
  assert.equal(fit.optionCount, 2);
  assert.deepEqual(fit.options[0].newDays, []);
  assert.equal(fit.options[0].summary, "Lecture 001 MW 10:30am–12pm");
  assert.equal(fit.summary, "Fits MW 10:30am–12pm");
  const m = findFits(index, busy).results.find((c) => c.id === "math-215")!;
  assert.deepEqual(m.options[0].newDays, ["T", "F"]);
  assert.equal(m.summary, "Fits MWF 1pm–2pm, T 8am–9am");
});

test("paging counts every match but only details the requested page", () => {
  const r = findFits(index, [], {}, { limit: 1, offset: 1 });
  assert.equal(r.total, 3);
  assert.deepEqual(ids(r), ["hist-101"]);
  assert.equal(findFits(index, [], {}, { maxOptions: 1 }).results.find((c) => c.id === "eecs-482")!.options.length, 1);
});

test("real Winter 2027 data: searching every course stays fast", () => {
  const schedule = JSON.parse(readFileSync(new URL("../data/schedule/WN2027.json", import.meta.url), "utf8")) as { courses: ScheduleCourse[] };
  const big = buildFitIndex(schedule.courses);
  assert.ok(big.courses.length > 1000);
  const busy = busyIntervals([], [
    { days: ["M", "T", "W", "Th"], start: "10:00", end: "12:00" },
    { days: ["F"], start: "08:00", end: "20:00" },
  ]);
  findFits(big, busy); // warm up
  const start = performance.now();
  const r = findFits(big, busy, { latestEnd: "17:00" });
  const ms = performance.now() - start;
  assert.ok(r.total > 0);
  assert.ok(ms < 200, `search took ${ms.toFixed(1)} ms`);
  for (const c of r.results)
    for (const s of c.options[0].sections)
      for (const m of s.meetings) {
        assert.ok(!m.days.includes("F"));
        assert.ok(m.end <= "17:00");
      }
});
