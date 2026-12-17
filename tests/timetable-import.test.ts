import test from "node:test";
import assert from "node:assert/strict";
import { doubtful, extractJpegs, findCells, findColumns, matchDay, parseRow, preferLatin } from "../src/lib/timetable/import";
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

test("columns are measured from the borders, so a changed layout still lines up", () => {
  const width = 3174, height = 2246;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const tint = (from: number, to: number) => data.fill(230, from * width * 4, to * width * 4);
  tint(409, 474); tint(634, 637); tint(735, 738);
  const borders = [97, 373, 1248, 1420, 1944, 2455, 3077]; // the older KMITL layout
  for (let y = 0; y < height; y++) for (const x of borders) data.fill(200, (y * width + x) * 4, (y * width + x) * 4 + 3);
  assert.deepEqual(findColumns({ data, width, height }, 480, 730), borders.slice(0, 6));
  const rows = findCells({ data, width, height });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].section.left, 1248 + 8);
  assert.equal(rows[0].time.left + rows[0].time.width, 1944 - 8);
  // No borders at all: the usual layout is used.
  assert.equal(findColumns({ data: new Uint8ClampedArray(width * height * 4).fill(255), width, height }, 480, 730), null);
});

test("a confident Latin reading replaces a mixed-model misreading at the same place", () => {
  const box = (x0: number) => ({ x0, y0: 0, x1: x0 + 50, y1: 20 });
  const mixed = { text: "706 (560) ปฏิบัติการ-2\n", words: [{ text: "706", confidence: 95, bbox: box(0) }, { text: "(560)", confidence: 87, bbox: box(60) }, { text: "ป", confidence: 97, bbox: box(120) }] };
  const latin = [{ text: "706", confidence: 96, bbox: box(0) }, { text: "(ECC)", confidence: 93, bbox: box(61) }, { text: "UfUsn1s-2", confidence: 0, bbox: box(120) }];
  assert.equal(preferLatin(mixed, latin), "706 (ECC) ปฏิบัติการ-2\n");
  // An unsure Latin word, or a Thai word, is never swapped in.
  assert.equal(preferLatin(mixed, [{ ...latin[1], confidence: 40 }]), mixed.text);
});

test("a course whose time cannot be read is kept with empty times and flagged", () => {
  const [row] = parseRow({ code: "01276241", name: "‘DATABASE SYSTEMS.", section: "902", time: "อังคาร ~~", room: "ECC-609" });
  assert.equal(row.name, "DATABASE SYSTEMS");
  assert.deepEqual([row.day, row.start, row.end], [2, "", ""]);
  assert.deepEqual(doubtful(row), ["time"]);
  assert.deepEqual(doubtful({ ...row, code: "0127624", section: "", start: "09:00", end: "12:00" }), ["course code", "section"]);
  assert.deepEqual(doubtful({ ...row, start: "09:00", end: "12:00" }), []);
});
