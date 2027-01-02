import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_NAME,
  availabilityGaps,
  busyFromBlocks,
  busyIntervals,
  cleanName,
  codeFromText,
  decodeWeek,
  encodeWeek,
  freeTogether,
  sharedClasses,
  weeksFromText,
  type Week,
} from "./friends.ts";

const sam: Week = {
  name: "Sam",
  picks: { "eecs-281": ["001", "011"], "math-215": ["002"] },
  busy: [
    { days: ["M", "W"], start: 9 * 60, end: 10 * 60 + 30 },
    { days: ["Th"], start: 17 * 60, end: 19 * 60 },
  ],
};

const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64url");

test("a week round-trips through its code", () => {
  assert.deepEqual(decodeWeek(encodeWeek(sam)), sam);
});

test("an empty week and an empty name round-trip", () => {
  const empty: Week = { name: "", picks: {}, busy: [] };
  assert.deepEqual(decodeWeek(encodeWeek(empty)), empty);
});

test("names with emoji and accents round-trip, and are trimmed", () => {
  const week: Week = { name: "  José   🦊 ", picks: {}, busy: [] };
  assert.equal(decodeWeek(encodeWeek(week))?.name, "José 🦊");
  assert.equal(cleanName("x".repeat(60)).length, MAX_NAME);
  assert.equal(cleanName("a~b\nc"), "abc");
});

test("codes are URL-safe and short", () => {
  const code = encodeWeek(sam);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  assert.ok(code.length < 100, `code is ${code.length} chars`);
  const full: Week = {
    name: "Alexandria",
    picks: Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`eecs-${280 + i}`, ["001", "011", "021"]])),
    busy: [{ days: ["M", "T", "W", "Th", "F"], start: 720, end: 780 }],
  };
  assert.ok(encodeWeek(full).length < 200);
});

test("encoding sorts and drops invalid entries", () => {
  const messy: Week = {
    name: "Kim",
    picks: { "math-215": ["002"], "eecs-281": ["011", "001", "001"], "BAD ID": ["001"], "stats-250": [], "chem-130": ["x"] },
    busy: [
      { days: ["W", "M"], start: 600, end: 660 },
      { days: ["M"], start: 700, end: 600 },
    ],
  };
  assert.deepEqual(decodeWeek(encodeWeek(messy)), {
    name: "Kim",
    picks: { "eecs-281": ["001", "011"], "math-215": ["002"] },
    busy: [{ days: ["M", "W"], start: 600, end: 660 }],
  });
});

test("bad input decodes to null instead of throwing", () => {
  const bad: unknown[] = [
    undefined,
    null,
    42,
    {},
    "",
    "!!!",
    "a",
    "not base64 at all ~",
    "x".repeat(5000),
    b64("2~Sam~~"), // unknown version
    b64("1~Sam~"), // too few fields
    b64("1~Sam~~~"), // too many fields
    b64("1~Sam~EECS-281:001~"),
    b64("1~Sam~eecs-281:1~"),
    b64("1~Sam~eecs-281:~"),
    b64("1~Sam~eecs-281:001:002~"),
    b64("1~Sam~eecs-281:001,eecs-281:002~"),
    b64("1~Sam~~MX10-20"),
    b64("1~Sam~~M20-10"),
    b64("1~Sam~~Mzz-zzz"),
    b64("1~Sam~~M10"),
    Buffer.from([0x31, 0x7e, 0xff, 0xfe, 0x7e, 0x7e]).toString("base64url"), // not UTF-8
  ];
  for (const input of bad) assert.equal(decodeWeek(input), null, JSON.stringify(input));
});

test("codes come out of links, hashes, and bare codes", () => {
  const code = encodeWeek(sam);
  assert.equal(codeFromText(`https://termtrail.app/friends#w=${code}`), code);
  assert.equal(codeFromText(`#w=${code}`), code);
  assert.equal(codeFromText(`  ${code}\n`), code);
  assert.equal(codeFromText("https://example.com/friends"), null);
  const kim = encodeWeek({ name: "Kim", picks: {}, busy: [] });
  const found = weeksFromText(`/friends#w=${code}\n\nhello /friends#w=${kim} /friends#w=${code}`);
  assert.deepEqual(found.map((f) => f.week.name), ["Sam", "Kim"]);
});

test("time blocks lose their labels when shared", () => {
  const busy = busyFromBlocks([{ id: "b1", label: "Therapy", days: ["F", "M"], start: "13:00", end: "14:15" }]);
  assert.deepEqual(busy, [{ days: ["M", "F"], start: 780, end: 855 }]);
  assert.ok(!decodeURIComponent(Buffer.from(encodeWeek({ name: "", picks: {}, busy }), "base64url").toString()).includes("Therapy"));
});

test("free together finds the gaps everyone shares", () => {
  const busy = [
    ...busyIntervals(sam.busy),
    { day: "M" as const, start: 10 * 60, end: 12 * 60 }, // overlaps Sam's 9-10:30
    { day: "M" as const, start: 12 * 60 + 15, end: 13 * 60 }, // a 15-minute gap is too short
    { day: "M" as const, start: 7 * 60, end: 8 * 60 + 45 }, // starts before 8am, leaves 15 min before Sam
  ];
  const monday = freeTogether(busy, { days: ["M"] });
  assert.deepEqual(monday, [{ day: "M", start: 13 * 60, end: 20 * 60 }]);
  const all = freeTogether([]);
  assert.equal(all.length, 5);
  assert.deepEqual(all[0], { day: "M", start: 480, end: 1200 });
  assert.deepEqual(freeTogether([{ day: "T", start: 0, end: 24 * 60 }], { days: ["T"] }), []);
});

test("shared classes list same sections, or none when they differ", () => {
  const mine = { "eecs-281": ["001", "012"], "math-215": ["001"], "phil-101": ["001"] };
  assert.deepEqual(sharedClasses(mine, sam.picks), [
    { courseId: "eecs-281", sameSections: ["001"] },
    { courseId: "math-215", sameSections: [] },
  ]);
  assert.deepEqual(sharedClasses({}, sam.picks), []);
});

test("unknown and arranged sections make gaps tentative without hiding valid picks", () => {
  const courses = new Map([["demo-100", { code: "DEMO 100", sections: [
    { number: "001", meetings: [{ days: ["M" as const] }] },
    { number: "002", meetings: [] },
    { number: "003", meetings: [{ days: [] }] },
  ] }]]);
  assert.deepEqual(availabilityGaps({ "demo-100": ["001"] }, [], courses), []);
  assert.deepEqual(availabilityGaps({ "demo-100": ["001","002","003","999","999"], "old-100": ["010"] }, sam.busy, courses), [
    "DEMO 100 002 (time not listed)", "DEMO 100 003 (time not listed)",
    "DEMO 100 999 (unavailable)", "OLD 100 010 (unavailable)",
  ]);
});

test("busy-only weeks are usable while empty weeks have no evidence of availability", () => {
  assert.deepEqual(availabilityGaps({}, sam.busy, new Map()), []);
  assert.deepEqual(availabilityGaps({ "demo-100": [] }, [], new Map()), ["no schedule entered"]);
});
