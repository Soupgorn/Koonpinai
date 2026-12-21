import test from "node:test";
import assert from "node:assert/strict";
import { expected, makeCases, type BenchCase } from "../scripts/import-bench/cases";

const cases = makeCases();
test("100 deterministic cases with unique ids", () => {
  assert.equal(cases.length, 100);
  assert.equal(new Set(cases.map(c => c.id)).size, 100);
  assert.deepEqual(makeCases(), cases);
});
test("the cases cover the unusual tables", () => {
  const squeezed = cases.filter(c => c.rows.some(r => r.instructors.length >= 10));
  assert.ok(squeezed.length >= 30);
  assert.ok(cases.filter(c => c.rows.some(r => r.meetings.length === 2)).length >= 20);
  assert.ok(cases.filter(c => c.rows.some(r => r.room === "-")).length >= 20);
  assert.ok(cases.filter(c => c.layout === "old").length >= 15);
  assert.ok(cases.filter(c => c.rows.some(r => r.name.length > 45)).length >= 10);
  for (const dpr of [1, 1.383, 2]) assert.ok(cases.filter(c => c.dpr === dpr).length >= 10);
  assert.ok(cases.some(c => c.jpegQuality <= 60) && cases.every(c => c.jpegQuality >= 55 && c.jpegQuality <= 95));
  assert.ok(cases.every(c => c.rows.length >= 1 && c.rows.length <= 15));
});
test("expected classes are one per meeting, with dash rooms empty", () => {
  const c: BenchCase = { id: "x", layout: "new", dpr: 1.383, jpegQuality: 90, rows: [
    { code: "01006717", name: "DIFFERENTIAL EQUATIONS", section: "901", kind: "ทฤษฎี", room: "-", instructors: ["อ. ทดสอบ"],
      meetings: [{ day: 3, start: "08:45", end: "10:15" }, { day: 3, start: "10:30", end: "12:00" }] }] };
  assert.deepEqual(expected(c).map(e => [e.room, e.day, e.start]), [["", 3, "08:45"], ["", 3, "10:30"]]);
});
