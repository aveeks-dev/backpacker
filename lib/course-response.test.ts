import { test } from "node:test";
import assert from "node:assert/strict";
import { readCourseResponse } from "./course-response.ts";

const known = { id: "eecs-281", code: "EECS 281", sections: [] };
const ids = [known.id, "retired"];
test("a missing course must be confirmed explicitly", () => {
  assert.deepEqual(readCourseResponse(ids, { courses: [known], missing: ["retired"] }), [known]);
  assert.deepEqual(readCourseResponse([known.id], { courses: [known] }), [known]);
  assert.throws(() => readCourseResponse(ids, { courses: [known] }));
});
test("partial, duplicate and unrelated results cannot trigger plan pruning", () => {
  for (const response of [
    null, {}, { courses: [] }, { courses: [known, known] },
    { courses: [known], missing: [known.id, "retired"] },
    { courses: [known], missing: ["unknown"] },
    { courses: [{ ...known, sections: null }], missing: ["retired"] },
  ]) assert.throws(() => readCourseResponse(ids, response));
});
