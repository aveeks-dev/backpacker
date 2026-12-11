import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PASSING_MINUTES,
  buildingCode,
  describeTransition,
  findTightTransitions,
  isTight,
  travelMinutes,
  zoneOf,
  type Stop,
  type Zone,
} from "./campus.ts";
import type { ScheduleCourse } from "./registrar.ts";

test("building codes come from the end of the location, or wherever a known code is", () => {
  assert.equal(buildingCode("1670 BBB"), "BBB");
  assert.equal(buildingCode("AUD 3 MLB"), "MLB");
  assert.equal(buildingCode("SPH2 G442A"), "SPH2");
  assert.equal(buildingCode("1033 KELL FI"), "KELL FI");
  assert.equal(buildingCode("DANCE STUDIO 1"), "DANCE");
  assert.equal(buildingCode("STAMPS"), "STAMPS");
  assert.equal(buildingCode("ARR"), null);
  assert.equal(buildingCode("REMOTE"), null);
  assert.equal(buildingCode(""), null);
  assert.equal(buildingCode("1261 NEAL LAB"), null);
});

test("buildings map to the right campus", () => {
  const cases: [string, Zone | null][] = [
    ["1670 BBB", "north"],
    ["1013 DOW", "north"],
    ["1571 GGBL", "north"],
    ["2150 A&AB", "north"],
    ["1324 EECS", "north"],
    ["2245 NQ", "central"], // North Quad is on Central Campus
    ["1028 DANA", "central"],
    ["140 LORCH", null],
    ["1800 CHEM", "central"],
    ["AUD A AH", "central"],
    ["3330 MSC1", "medical"],
    ["101 REVELLI", "south"],
    ["ARR", null],
    ["REMOTE", null],
  ];
  for (const [location, zone] of cases) assert.equal(zoneOf(location), zone, location);
});

test("most real meetings with a room land on a known campus", () => {
  const { courses } = JSON.parse(readFileSync(new URL("../data/schedule/WN2027.json", import.meta.url), "utf8")) as {
    courses: ScheduleCourse[];
  };
  let placed = 0;
  let total = 0;
  for (const c of courses)
    for (const s of c.sections)
      for (const m of s.meetings) {
        if (m.location === "ARR" || m.location === "REMOTE" || !m.location) continue;
        total++;
        if (zoneOf(m.location)) placed++;
      }
  assert.ok(placed / total > 0.97, `${placed} of ${total} placed`);
});

test("travel times are symmetric and conservative", () => {
  assert.equal(travelMinutes("central", "central"), PASSING_MINUTES);
  assert.equal(travelMinutes("central", "north"), 25);
  assert.equal(travelMinutes("north", "central"), 25);
  assert.equal(travelMinutes("central", "medical"), 12);
  assert.equal(travelMinutes("south", "central"), 15);
  assert.equal(travelMinutes("medical", "north"), 25);
  assert.equal(travelMinutes("north", "south"), 35);
});

test("isTight counts Michigan time and ignores unknown campuses", () => {
  // Back to back (10 minutes really) on one campus is fine.
  assert.equal(isTight(600, "central", 600, "central"), false);
  // Back to back from North to Central is not.
  assert.equal(isTight(600, "north", 600, "central"), true);
  // A 15-minute listed gap gives 25 minutes: just enough for the bus.
  assert.equal(isTight(600, "north", 615, "central"), false);
  assert.equal(isTight(600, "north", 610, "central"), true);
  assert.equal(isTight(600, null, 600, "central"), false);
  assert.equal(isTight(600, "north", 600, null), false);
});

const stop = (day: Stop<string>["day"], start: string, end: string, zone: Zone | null, ref: string): Stop<string> => {
  const m = (c: string) => Number(c.split(":")[0]) * 60 + Number(c.split(":")[1]);
  return { day, start: m(start), end: m(end), zone, ref };
};

test("findTightTransitions flags consecutive cross-campus classes only", () => {
  const stops = [
    stop("M", "09:00", "10:00", "north", "eecs"),
    stop("M", "10:00", "11:00", "central", "psych"), // 10 min to get from North: tight
    stop("M", "11:00", "12:00", "central", "econ"), // same campus: fine
    stop("M", "13:00", "14:00", "north", "math"), // an hour later: fine
    stop("T", "09:00", "10:00", "north", "eecs"),
    stop("T", "10:00", "11:00", null, "remote"), // unknown campus: no warning
    stop("W", "10:30", "12:00", "central", "psych"),
    stop("W", "09:00", "10:30", "medical", "nurs"), // out of order on purpose
  ];
  const found = findTightTransitions(stops);
  assert.deepEqual(
    found.map((t) => `${t.day} ${t.from.ref}->${t.to.ref} ${t.minutes}/${t.needed}`),
    ["M eecs->psych 10/25", "W nurs->psych 10/12"],
  );
  assert.equal(describeTransition(found[0]), "10 min to get from North to Central, the bus takes ~25");
  assert.equal(describeTransition(found[1]), "10 min to get from Medical to Central, the walk takes ~12");
});

test("overlapping meetings are a conflict, not a transfer", () => {
  const found = findTightTransitions([stop("M", "09:00", "10:30", "north", "a"), stop("M", "10:00", "11:00", "central", "b")]);
  assert.equal(found.length, 0);
});
