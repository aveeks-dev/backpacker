import assert from "node:assert/strict";
import { test } from "node:test";
import { readSearchResponse } from "./search-response.ts";

const course = { id: "math-215", code: "MATH 215", title: "Calculus III", offered: true, credits: "4" };

test("an empty successful search is different from an invalid response", () => {
  assert.deepEqual(readSearchResponse({ courses: [] }), []);
  for (const data of [null, {}, { courses: {} }, { error: "offline" }]) {
    assert.throws(() => readSearchResponse(data));
  }
});

test("catalog-only courses with no credit data remain selectable", () => {
  const courses = [course, { ...course, id: "other", credits: null, offered: false }];
  assert.deepEqual(readSearchResponse({ courses }), courses);
});

test("reject malformed or duplicate suggestions before allowing a pick", () => {
  for (const entry of [course, null, { ...course, id: "" }, { ...course, id: "other", title: {} },
    { ...course, id: "other", offered: "yes" }]) {
    assert.throws(() => readSearchResponse({ courses: [course, entry] }));
  }
});
