import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarChanges } from "./calendar-changes.ts";

test("show removed courses, changed discussions and new sections together", () => {
  assert.deepEqual(calendarChanges({ old: ["999"], math: ["010","011"] }, { math: ["010","012"], new: ["001"] }), [
    { id: "old", before: ["999"], after: [] },
    { id: "math", before: ["010","011"], after: ["010","012"] },
    { id: "new", before: [], after: ["001"] },
  ]);
});

test("ignore empty picks and section order without mutating the calendar", () => {
  const picks = { old: [], math: ["011","010"] };
  assert.deepEqual(calendarChanges(picks, { math: ["010","011"] }), []);
  assert.deepEqual(picks.math, ["011","010"]);
});

test("adding to an empty calendar requires no removal", () => {
  assert.deepEqual(calendarChanges({}, { math: ["001"] }), [{ id: "math", before: [], after: ["001"] }]);
});
