import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ScheduleCourse, ScheduleSection } from "./registrar.ts";
import { buildBundles, generateSchedules } from "./scheduler.ts";

function section(number: string, component: string, days: string, start: string, end: string): ScheduleSection {
  const dayList = days.match(/Th|Su|[MTWFS]/g) as ScheduleSection["meetings"][number]["days"];
  return {
    classNumber: `${component}${number}`,
    number,
    component,
    instructors: [],
    meetings: [{ days: dayList, start, end, location: "" }],
  };
}

function course(id: string, sections: ScheduleSection[]): ScheduleCourse {
  return { id, code: id.toUpperCase(), title: id, department: id.split("-")[0].toUpperCase(), school: "Test", credits: "4", sections };
}

const numbers = (sections: ScheduleSection[][]) => sections.map((alt) => alt.map((s) => s.number).join("+"));

test("linked sections: lecture 010 only pairs with labs 011-019", () => {
  const math = course("math-215", [
    section("010", "LEC", "MWF", "09:00", "10:00"),
    section("011", "LAB", "Th", "10:00", "11:00"),
    section("020", "LEC", "MWF", "12:00", "13:00"),
    section("021", "LAB", "T", "08:00", "09:00"),
  ]);
  const combos = buildBundles(math).flatMap((b) => numbers(b.alternatives));
  assert.deepEqual(combos.sort(), ["010+011", "020+021"]);
});

test("unlinked sections: lectures 001-002 pair with every lab", () => {
  const eecs = course("eecs-281", [
    section("001", "LEC", "TTh", "10:30", "12:00"),
    section("002", "LEC", "TTh", "12:00", "13:30"),
    section("011", "LAB", "M", "11:30", "13:30"),
    section("012", "LAB", "F", "13:30", "15:30"),
  ]);
  assert.equal(buildBundles(eecs).length, 4);
});

test("sections with identical times merge into one bundle", () => {
  const eecs = course("eecs-281", [
    section("001", "LEC", "TTh", "10:30", "12:00"),
    section("016", "LAB", "W", "16:30", "18:30"),
    section("017", "LAB", "W", "16:30", "18:30"),
  ]);
  const bundles = buildBundles(eecs);
  assert.equal(bundles.length, 1);
  assert.deepEqual(numbers(bundles[0].alternatives), ["001+016", "001+017"]);
});

test("exam (MID) sections are ignored", () => {
  const econ = course("econ-101", [
    section("100", "LEC", "MW", "10:00", "11:30"),
    section("101", "DIS", "M", "13:00", "14:00"),
    section("199", "MID", "M", "18:00", "20:00"),
  ]);
  assert.deepEqual(numbers(buildBundles(econ).flatMap((b) => b.alternatives)), ["100+101"]);
});

test("a lecture that overlaps its own lab is dropped", () => {
  const c = course("x-100", [
    section("001", "LEC", "M", "10:00", "11:00"),
    section("011", "LAB", "M", "10:30", "11:30"),
  ]);
  assert.equal(buildBundles(c).length, 0);
});

test("generateSchedules avoids conflicts and allows back-to-back classes", () => {
  const a = course("a-100", [section("001", "LEC", "MW", "10:00", "11:00"), section("002", "LEC", "MW", "11:00", "12:00")]);
  const b = course("b-100", [section("001", "LEC", "MW", "10:30", "11:30"), section("002", "LEC", "MW", "12:00", "13:00")]);
  const { schedules } = generateSchedules([a, b]);
  const picks = schedules.map((s) => s.bundles.map((x) => x.alternatives[0][0].number).join(","));
  assert.deepEqual(picks.sort(), ["001,002", "002,002"]);
});

test("hard limits and preferences shape the results", () => {
  const a = course("a-100", [
    section("001", "LEC", "MWF", "08:00", "09:00"),
    section("002", "LEC", "MWF", "13:00", "14:00"),
  ]);
  const b = course("b-100", [
    section("001", "LEC", "TTh", "10:00", "11:30"),
    section("002", "LEC", "MW", "14:00", "15:30"),
  ]);
  const noEarly = generateSchedules([a, b], { preferences: { earliestStart: "09:00" } });
  assert.ok(noEarly.schedules.every((s) => s.stats.earliestStart >= 9 * 60));

  const noFriday = generateSchedules([a, b], { preferences: { daysOff: ["F"] } });
  assert.deepEqual(noFriday.impossible, ["a-100"]);

  // Fewest days on campus: a-002 + b-002 uses MWF only.
  const compact = generateSchedules([a, b], { preferences: { minimizeDays: true } });
  assert.equal(compact.schedules[0].stats.days, 3);
  assert.deepEqual(compact.schedules[0].bundles.map((x) => x.alternatives[0][0].number), ["002", "002"]);
});

test("allowedSections pins a course to chosen sections", () => {
  const a = course("a-100", [section("001", "LEC", "M", "09:00", "10:00"), section("002", "LEC", "T", "09:00", "10:00")]);
  const { schedules } = generateSchedules([a], { allowedSections: { "a-100": ["002"] } });
  assert.equal(schedules.length, 1);
  assert.equal(schedules[0].bundles[0].alternatives[0][0].number, "002");
});

test("real Winter 2027 data: a typical CS semester generates quickly", () => {
  const { courses } = JSON.parse(readFileSync(new URL("../data/schedule/WN2027.json", import.meta.url), "utf8")) as {
    courses: ScheduleCourse[];
  };
  const pick = ["eecs-281", "eecs-370", "math-215", "econ-101"].map((id) => courses.find((c) => c.id === id)!);
  const started = performance.now();
  const result = generateSchedules(pick, { preferences: { minimizeGaps: true, preferLateStart: true } });
  const ms = performance.now() - started;

  assert.ok(result.schedules.length > 0);
  assert.ok(ms < 2000, `took ${ms.toFixed(0)}ms`);
  // No two chosen meetings overlap.
  for (const s of result.schedules.slice(0, 10)) {
    const ivs = s.bundles.flatMap((b) => b.intervals);
    for (let i = 0; i < ivs.length; i++)
      for (let j = i + 1; j < ivs.length; j++)
        if (ivs[i].day === ivs[j].day) assert.ok(ivs[i].end <= ivs[j].start || ivs[j].end <= ivs[i].start);
  }
  console.log(`real data: ${result.explored} schedules found${result.truncated ? " (capped)" : ""} in ${ms.toFixed(0)}ms`);
});

test("pinning one lecture still pairs it only with its own labs", () => {
  const chem = course("chem-130", [
    section("100", "LEC", "MWF", "09:00", "10:00"),
    section("200", "LEC", "MWF", "11:00", "12:00"),
    section("101", "DIS", "T", "09:00", "10:00"),
    section("201", "DIS", "Th", "09:00", "10:00"),
  ]);
  const { schedules } = generateSchedules([chem], { allowedSections: { "chem-130": ["200", "101", "201"] } });
  const picked = schedules.flatMap((s) => s.bundles.flatMap((b) => numbers(b.alternatives)));
  assert.deepEqual([...new Set(picked)], ["200+201"]);
});

const at = (s: ScheduleSection, location: string): ScheduleSection => ({
  ...s,
  meetings: s.meetings.map((m) => ({ ...m, location })),
});

test("avoidTightTransfers rejects back-to-back classes on North and Central", () => {
  // EECS 280 on North ends at 10; a 10am psych lecture on Central leaves ten minutes.
  const eecs = course("eecs-280", [at(section("001", "LEC", "MW", "09:00", "10:00"), "1670 BBB")]);
  const psych = course("psych-111", [
    at(section("001", "LEC", "MW", "10:00", "11:00"), "1800 CHEM"),
    at(section("002", "LEC", "MW", "13:00", "14:00"), "1800 CHEM"),
  ]);

  const loose = generateSchedules([eecs, psych], { preferences: { minimizeGaps: true } });
  assert.equal(loose.schedules.length, 2);
  // The best schedule (no gap) has the tight transfer, flagged on Monday and Wednesday.
  const best = loose.schedules[0];
  assert.equal(best.bundles[1].alternatives[0][0].number, "001");
  assert.deepEqual(
    best.transfers.map((t) => `${t.day} ${t.from.ref.courseId}->${t.to.ref.courseId} ${t.minutes}/${t.needed}`),
    ["M eecs-280->psych-111 10/25", "W eecs-280->psych-111 10/25"],
  );
  assert.deepEqual(loose.schedules[1].transfers, []);

  const careful = generateSchedules([eecs, psych], { preferences: { minimizeGaps: true, avoidTightTransfers: true } });
  assert.equal(careful.schedules.length, 1);
  assert.equal(careful.schedules[0].bundles[1].alternatives[0][0].number, "002");
  assert.deepEqual(careful.schedules[0].transfers, []);
});

test("avoidTightTransfers allows the same campus, unknown rooms, and enough time", () => {
  const a = course("a-100", [at(section("001", "LEC", "M", "09:00", "10:00"), "1670 BBB")]);
  const sameCampus = course("b-100", [at(section("001", "LEC", "M", "10:00", "11:00"), "1013 DOW")]);
  const arranged = course("c-100", [at(section("001", "LEC", "M", "11:00", "12:00"), "ARR")]);
  // 15 listed minutes after b-100 on North, plus Michigan time: 25 minutes, enough for the bus.
  const later = course("d-100", [at(section("001", "LEC", "M", "12:15", "13:00"), "1800 CHEM")]);
  const { schedules } = generateSchedules([a, sameCampus, arranged, later], { preferences: { avoidTightTransfers: true } });
  assert.equal(schedules.length, 1);
});

test("avoidTightTransfers drops a lecture and lab that are too far apart", () => {
  const c = course("x-100", [
    at(section("001", "LEC", "T", "09:00", "10:00"), "1324 EECS"),
    at(section("011", "LAB", "T", "10:00", "11:00"), "2306 MH"),
    at(section("012", "LAB", "T", "10:00", "11:00"), "1005 DOW"),
  ]);
  // Without the check, both labs share a bundle (same times).
  assert.equal(buildBundles(c).length, 1);
  // With it, they split by campus and only the lab on North survives.
  const bundles = buildBundles(c, { avoidTightTransfers: true });
  assert.equal(bundles.length, 1);
  assert.deepEqual(numbers(bundles[0].alternatives), ["001+012"]);
});

test("avoidTightTransfers keeps same-time sections in other buildings apart", () => {
  const lec = course("y-100", [
    at(section("001", "LEC", "W", "10:00", "11:00"), "1324 EECS"),
    at(section("002", "LEC", "W", "10:00", "11:00"), "2306 MH"),
  ]);
  const before = course("z-100", [at(section("001", "LEC", "W", "09:00", "10:00"), "1800 CHEM")]);
  const { schedules } = generateSchedules([lec, before], { preferences: { avoidTightTransfers: true } });
  assert.equal(schedules.length, 1);
  assert.deepEqual(numbers(schedules[0].bundles[0].alternatives), ["002"]);
});

test("explains a three-way conflict even when each pair fits", () => {
  const sections = [section("001", "LEC", "M", "09:00", "10:00"), section("002", "LEC", "M", "10:00", "11:00")];
  const a = course("a-100", sections);
  const b = course("b-100", sections);
  const c = course("c-100", sections);
  const independent = course("unrelated-100", [section("001", "LEC", "T", "12:00", "13:00")]);
  const options = { explainConflicts: true };
  const { schedules, impossible, conflicting } = generateSchedules([a, independent, b, c], options);
  assert.deepEqual(schedules, []);
  assert.deepEqual(impossible, []);
  assert.deepEqual(conflicting, ["a-100", "b-100", "c-100"]);
  for (const pair of [[a, b], [a, c], [b, c]]) {
    const result = generateSchedules(pair, options);
    assert(result.schedules.length > 0);
    assert.equal(result.conflicting, undefined);
  }
});

test("explains conflicts under locked sections and preserves the individual impossibility path", () => {
  const slots = [section("001", "LEC", "M", "09:00", "10:00"), section("002", "LEC", "M", "10:00", "11:00")];
  const a = course("a-100", slots);
  const b = course("b-100", slots);
  const locked = generateSchedules([a, b], {
    explainConflicts: true, allowedSections: { "a-100": ["001"], "b-100": ["001"] },
  });
  assert.deepEqual(locked.conflicting, ["a-100", "b-100"]);
  const impossible = generateSchedules([a, b], {
    explainConflicts: true, allowedSections: { "a-100": [] },
  });
  assert.deepEqual(impossible.impossible, ["a-100"]);
  assert.equal(impossible.conflicting, undefined);
});

test("deferral previews retain unrelated courses and respect locked sections", () => {
  const slots = [section("001", "LEC", "M", "09:00", "10:00"), section("002", "LEC", "M", "10:00", "11:00")];
  const courses = [course("a", slots), course("b", slots), course("c", slots),
    course("other", [section("003", "LEC", "W", "12:00", "13:00")])];
  const options = { explainConflicts: true, allowedSections: { a: ["002"] } };
  const { previews } = generateSchedules(courses, options);
  assert.deepEqual(previews?.map(p => p.deferred[0]), ["a", "b", "c"]);
  for (const { deferred: [deferred], bundles } of previews!) {
    assert.deepEqual(bundles.map(b => b.courseId).sort(), courses.map(c => c.id).filter(id => id !== deferred));
    if (deferred !== "a") assert.equal(bundles.find(b => b.courseId === "a")!.alternatives[0][0].number, "002");
    assert.equal(new Set(bundles.map(b => b.intervals[0].start)).size, 3);
  }
});

test("two disjoint conflicts have no single-course fix", () => {
  const courses = ["a", "b", "c", "d"].map((id, i) =>
    course(id, [section("001", "LEC", i < 2 ? "M" : "W", "09:00", "10:00")]));
  courses.push(course("free", [section("001", "LEC", "T", "09:00", "10:00")]));
  const { previews } = generateSchedules(courses, { explainConflicts: true });
  assert.deepEqual(previews?.map(p => p.deferred), [["a","c"], ["a","d"], ["b","c"], ["b","d"]]);
  for (const preview of previews!) {
    const kept = courses.filter(c => !preview.deferred.includes(c.id));
    assert.equal(kept.length, 3);
    assert.deepEqual(preview.stats, generateSchedules(kept).schedules[0].stats);
    assert.ok(preview.bundles.some(b => b.courseId === "free"));
  }
});

test("three independent clashes exceed the two-course preview limit", () => {
  const courses = ["M","M","W","W","F","F"].map((day, i) =>
    course(String(i), [section("001", "LEC", day, "09:00", "10:00")]));
  const result = generateSchedules(courses, { explainConflicts: true });
  assert.deepEqual(result.previews, []);
  assert.ok(!result.alternativesIncomplete);
});

test("daily spans handle duplicate meetings, an intervening class and multiple days", () => {
  const lecture = section("001", "LEC", "MW", "09:00", "10:00");
  lecture.meetings.push(lecture.meetings[0], ...section("002", "LEC", "M", "12:00", "13:00").meetings);
  const middle = section("001", "LEC", "M", "10:15", "11:30");
  const { schedules } = generateSchedules([course("a", [lecture]), course("b", [middle])]);
  assert.deepEqual(schedules[0].stats, { days: 2, gapMinutes: 45, earliestStart: 540, latestEnd: 780 });
});

test("conflict examples use locked meetings and exact minutes inside a longer class", () => {
  const lab = course("lab", [section("001", "LAB", "F", "12:00", "13:00"), section("002", "LAB", "Th", "10:10", "10:48")]);
  const lecture = course("lecture", [section("003", "LEC", "TTh", "10:00", "11:00")]);
  const options = { explainConflicts: true, allowedSections: { lab: ["002"] } };
  const { example } = generateSchedules([lab, lecture], options);
  assert.equal(example?.kind, "overlap");
  assert.equal(example.from.ref.courseId, "lecture");
  assert.equal(example.from.day, "Th");
  assert.equal(example.to.ref.section.number, "002");
  assert.equal(example.to.end - example.to.start, 38);
  assert.equal(generateSchedules([lab, lecture], { explainConflicts: true }).example, undefined);
});

test("a tight commute explains the passing period without claiming class overlap", () => {
  const early = section("001", "LEC", "M", "09:00", "10:00");
  const late = section("002", "LEC", "M", "10:00", "11:00");
  early.meetings[0].location = "100 AH";
  late.meetings[0].location = "1670 BBB";
  const pair = [course("north", [late]), course("central", [early])];
  const { example } = generateSchedules(pair, { explainConflicts: true, preferences: { avoidTightTransfers: true } });
  assert.equal(example?.kind, "travel");
  assert.equal(example.minutes, 10);
  assert.equal(example.needed, 25);
  assert.equal(example.from.ref.courseId, "central");
  assert.equal(generateSchedules(pair, { explainConflicts: true }).example, undefined);
});

test("deferrals use the full planner's ranking, including late starts and compact weeks", () => {
  const clash = ["a", "b"].map(id => course(id, [section("001","LEC","M","12:00","13:00")]));
  const flexible = course("flex", [
    section("001","LEC","M","08:00","09:00"),
    section("002","LEC","T","11:00","12:00"),
    section("003","LEC","M","10:00","11:00"),
  ]);
  const courses = [flexible, ...clash];
  for (const [minimizeDays, expected] of [[true, "003"], [false, "002"]] as const) {
    const preferences = { minimizeDays, preferLateStart: true, minimizeGaps: true };
    const { previews } = generateSchedules(courses, { preferences, explainConflicts:true });
    assert.equal(previews?.length, 2);
    for (const preview of previews!) {
      const full = generateSchedules(courses.filter(c => !preview.deferred.includes(c.id)), { preferences });
      assert.equal(preview.truncated, false);
      assert.equal(preview.score, full.schedules[0].score);
      assert.deepEqual(preview.stats, full.schedules[0].stats);
      assert.equal(preview.bundles.find(b => b.courseId === "flex")?.alternatives[0][0].number, expected);
    }
  }
});

test("deferrals retain travel warnings when the user permits a tight transfer", () => {
  const courses = ["a","b"].map(id => course(id, [at(section("001","LEC","M","09:00","10:00"),"1670 BBB")]));
  courses.push(course("other", [at(section("001","LEC","M","10:00","11:00"),"1800 CHEM")]));
  const { previews } = generateSchedules(courses, { explainConflicts:true });
  assert.equal(previews?.length, 2);
  for (const preview of previews!) {
    assert.equal(preview.transfers.length, 1);
    assert.equal(preview.transfers[0].to.ref.courseId, "other");
  }
});

test("a large ranking search still preserves both verified alternatives and reports its limit", () => {
  const clash = ["a", "b"].map(id => course(id, [section("001", "LEC", "M", "12:00", "13:00")]));
  // Four independent days give 14^4 combinations per deferral.
  const flex = ["T", "W", "Th", "F"].map(day => course(day, Array.from({ length: 14 }, (_, i) => {
    const hour = String(i + 7).padStart(2, "0");
    return section(String(i + 1).padStart(3, "0"), "LEC", day, hour + ":00", hour + ":30");
  })));
  const { previews } = generateSchedules([...clash, ...flex], {
    preferences: { preferLateStart: true },
    explainConflicts: true,
  });
  assert.deepEqual(previews?.map(p => p.deferred[0]), ["a", "b"]);
  for (const preview of previews!) {
    assert.equal(preview.truncated, true);
    assert.equal(preview.bundles.length, 5);
    assert.equal(preview.stats.earliestStart, 600);
    assert.equal(preview.score, 0);
  }
});

test("Winter 2027 pair previews match exhaustive removal under campus travel limits", () => {
  const { courses } = JSON.parse(readFileSync(new URL("../data/schedule/WN2027.json", import.meta.url), "utf8")) as {
    courses: ScheduleCourse[];
  };
  const plan = ["aas-473", "eecs-398", "eecs-440", "eecs-542"].map(id => courses.find(c => c.id === id)!);
  const preferences = { avoidTightTransfers: true, preferLateStart: true, minimizeGaps: true };
  const result = generateSchedules(plan, { preferences, explainConflicts: true });
  const pairs: string[][] = [];
  for (const [i, first] of plan.entries()) {
    const rest = plan.filter(c => c !== first);
    assert.equal(generateSchedules(rest, { preferences }).explored, 0);
    for (const second of plan.slice(i + 1)) {
      if (generateSchedules(rest.filter(c => c !== second), { preferences }).explored) {
        pairs.push([first.id, second.id]);
      }
    }
  }
  assert.deepEqual(pairs, [["aas-473", "eecs-440"]]);
  assert.deepEqual(result.previews?.map(p => p.deferred), pairs);
  assert.deepEqual(result.previews?.[0].transfers, []);
  assert.equal(result.previews?.[0].stats.days, 2);
});

test("a budget stop never claims that two deferrals are necessary", () => {
  const flex = ["T", "W", "Th", "F"].map(day => course(day, Array.from({ length: 14 }, (_, i) => {
    const hour = String(i + 7).padStart(2, "0");
    return section(String(i + 1).padStart(3, "0"), "LEC", day, hour + ":00", hour + ":30");
  })));
  const clash = ["a", "b"].map(id => course(id, Array.from({ length: 14 }, (_, i) =>
    section(String(i + 1).padStart(3, "0"), "LEC", "M", "09:00", "11:" + String(i * 4).padStart(2, "0")))));
  const result = generateSchedules([...flex, ...clash], { explainConflicts: true });
  assert.equal(result.alternativesIncomplete, true);
  assert.deepEqual(result.previews, []);
});
