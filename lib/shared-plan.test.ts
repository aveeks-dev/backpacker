import { test } from "node:test";
import assert from "node:assert/strict";
import { comparePlans, parseSharedPlan, withCourses } from "./shared-plan.ts";

test("distinguish an empty link from the saved plan and count each course once", () => {
  assert.equal(parseSharedPlan(null), null);
  assert.deepEqual(parseSharedPlan(" , "), []);
  assert.deepEqual(parseSharedPlan("a,b, a ,c,,b"), ["a", "b", "c"]);
});

test("preview precisely which courses replacement would drop and preserve local order on merge", () => {
  const saved = ["b", "a"];
  assert.deepEqual(comparePlans(saved, ["c", "a"]), {
    added: ["c"], removed: ["b"], merged: ["b", "a", "c"], same: false,
  });
  assert.equal(comparePlans(saved, ["a", "b"]).same, true);
  assert.deepEqual(saved, ["b", "a"]);
});

test("never truncate a merged plan to make it fit", () => {
  const saved = ["a","b","c","d","e","f","g"];
  assert.equal(comparePlans(saved, ["g","h"]).merged?.length, 8);
  assert.equal(comparePlans(saved, ["g","h","i"]).merged, null);
});

test("linked courses fit together or leave the original seven untouched", () => {
  const saved = ["a", "b", "c", "d", "e", "f", "g"];
  assert.equal(withCourses(saved, ["h", "i"]), null);
  assert.deepEqual(withCourses(saved, ["g", "h", "h"]), [...saved, "h"]);
  assert.equal(saved.length, 7);
});

test("no ninth course and no silent trimming of overfull legacy plans", () => {
  const full = ["a", "b", "c", "d", "e", "f", "g", "h"];
  assert.equal(withCourses(full, ["i"]), null);
  assert.deepEqual(withCourses(full, ["a"]), full);
  const legacy = [...full, "i"];
  assert.equal(withCourses(legacy, ["j"]), null);
  assert.equal(legacy.length, 9);
});
