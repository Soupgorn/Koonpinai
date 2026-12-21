import test from "node:test";
import assert from "node:assert/strict";
import { scoreCase, summarize } from "../scripts/import-bench/score";
import type { ImportedClass } from "../src/lib/timetable/import";

const want: ImportedClass[] = [
  { code: "01006717", name: "DIFFERENTIAL EQUATIONS", section: "901", room: "", day: 3, start: "08:45", end: "10:15" },
  { code: "01276207", name: "WEB PROGRAMMING", section: "1901", room: "ECC-610 ปฏิบัติการ-2", day: 5, start: "13:00", end: "16:00" },
];

test("a perfect read scores every field", () => {
  const s = scoreCase("a", want, [{ ...want[0], room: "-", name: "differential  equations" }, want[1]]);
  assert.equal(s.exact, 2);
  assert.equal(s.misses.length, 0);
});

test("wrong and missing classes are counted per field", () => {
  const s = scoreCase("b", want, [{ ...want[0], day: null, start: "08:15" }]);
  assert.equal(s.actualCount, 1);
  assert.equal(s.exact, 0);
  assert.equal(s.fieldsRight.code, 1);
  assert.equal(s.fieldsRight.day, 0);
  assert.equal(s.fieldsRight.start, 0);
  assert.equal(s.misses.filter(m => m.index === 1).length, 7);
  const sum = summarize([s]);
  assert.equal(sum.classes, 2);
  assert.equal(sum.countRight, 0);
  assert.equal(sum.field.code, 0.5);
  assert.equal(sum.exact, 0);
});
