import test from "node:test";
import assert from "node:assert/strict";
import { extractJpegs, findCells, matchDay, parseRow } from "../src/lib/timetable/import";
import { importInput } from "../src/lib/timetable/model";

test("page pictures are cut out of a jsPDF-style file", () => {
  const jpeg = "\xff\xd8fake\xff\xd9";
  const pdf = Buffer.from(`1 0 obj\n<< /Type /XObject /Subtype /Image /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream\nendobj\n`, "latin1");
  assert.deepEqual(extractJpegs(pdf).map(b => Buffer.from(b).toString("latin1")), [jpeg]);
});

test("list rows are found between borders, skipping the tinted header", () => {
  const width = 2295, height = 1624;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const tint = (from: number, to: number) => data.fill(230, from * width * 4, to * width * 4);
  tint(296, 342); tint(458, 460); tint(532, 534);
  const rows = findCells({ data, width, height });
  assert.equal(rows.length, 2);
  assert.ok(rows[0].code.top >= 342 && rows[0].code.top + rows[0].code.height <= 458);
  assert.equal(findCells({ data: new Uint8ClampedArray(width * height * 4).fill(255), width, height }).length, 0);
});

test("a row becomes one class per meeting; unreadable days are left for the student", () => {
  const rows = parseRow({ code: "01006717\n", name: "DIFFERENTIAL\nEQUATIONS", section: "901\nทฤษฎี", time: "พุธ 08:45 - 10:15\n\nW5 10:30-12:00\n", room: "HM-301 HM\n" });
  assert.deepEqual(rows.map(r => [r.day, r.start, r.end]), [[3, "08:45", "10:15"], [null, "10:30", "12:00"]]);
  assert.equal(rows[0].name, "DIFFERENTIAL EQUATIONS");
  assert.equal(rows[0].section, "901");
});

test("weekday names survive dropped marks", () => {
  assert.deepEqual(["อาทิตย์", "จันทร", "อังคาร", "พุธ", "พฤหัสบด", "ศุกร", "เสาร"].map(matchDay), [0, 1, 2, 3, 4, 5, 6]);
});

test("bulk input rejects owner fields, empty lists and reversed times", () => {
  const entry = { name: "A", day: 1, start: "09:00", end: "10:00" };
  assert.ok(importInput.safeParse({ entries: [entry], revision: 1 }).success);
  for (const bad of [{ entries: [], revision: 1 }, { entries: [{ ...entry, memberId: "x" }], revision: 1 }, { entries: [{ ...entry, end: "08:00" }], revision: 1 }])
    assert.equal(importInput.safeParse(bad).success, false);
});
