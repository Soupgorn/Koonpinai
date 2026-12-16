import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTerms } from "../src/lib/term/parse";
import { editInput, pendingTerms, termInput, termKey, termName } from "../src/lib/term/model";

const fixture = readFileSync("tests/fixtures/oia-incoming.html", "utf8");
const a = { key: "2569/1", name: "Semester 1 / 2569", start: "2026-06-29", end: "2026-11-07" };
const b = { key: "2569/2", name: "Semester 2 / 2569", start: "2026-11-30", end: "2027-04-03" };
const line = (dates: string) => `<h4><span>Semester 1/2026: ${dates} </span></h4>`;

test("reads both terms from the OIA markup", () => assert.deepEqual(parseTerms(fixture), [a, b]));

test("accepts dash entities, a literal dash and &nbsp;", () => {
  for (const dates of ["June 29, 2026 &#8211; November 7, 2026", "June 29, 2026 &ndash; November 7, 2026", "June 29, 2026 - November 7, 2026", "June&nbsp;29, 2026&nbsp;– November 7, 2026"])
    assert.deepEqual(parseTerms(line(dates)), [a], dates);
});

test("drops impossible, reversed, too short and too long terms", () => {
  for (const dates of [
    "February 30, 2026 – June 30, 2026",
    "November 7, 2026 – June 29, 2026",
    "June 29, 2026 – August 23, 2026", // 55 days
    "June 29, 2026 – January 26, 2027", // 211 days
  ]) assert.deepEqual(parseTerms(line(dates)), [], dates);
});

test("unrelated page yields nothing", () => assert.deepEqual(parseTerms("<h1>Maintenance</h1>"), []));

test("only terms newer than the active one are pending", () => {
  assert.deepEqual(pendingTerms([a, b], { ...b, revision: 1 }, "2026-12-16"), []);
  assert.deepEqual(pendingTerms([a, b], { ...a, revision: 1 }, "2026-12-16"), [b]);
  assert.deepEqual(pendingTerms([a, b], null, "2026-12-16"), [b]);
});

test("term keys, names and admin input are strict", () => {
  assert.equal(termKey(2569, 3), "2569/3");
  assert.equal(termName(2569, 2), "Semester 2 / 2569");
  const input = { year: 2569, number: 3, start: "2027-04-19", end: "2027-05-28", expectedRevision: 0 };
  assert.ok(termInput.safeParse(input).success);
  for (const change of [{ year: 2026 }, { number: 4 }, { end: "2027-04-01" }, { start: "2027-02-30" }, { expectedRevision: -1 }, { key: "x" }])
    assert.equal(termInput.safeParse({ ...input, ...change }).success, false);
  assert.ok(editInput.safeParse({ name: "Summer", start: input.start, end: input.end, expectedRevision: 1 }).success);
  assert.equal(editInput.safeParse({ name: " ", start: input.start, end: input.end, expectedRevision: 1 }).success, false);
});
