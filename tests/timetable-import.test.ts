import test from "node:test";
import assert from "node:assert/strict";
import { doubtful, extractJpegs, findCells, findColumns, matchDay, ocrZoom, parseRow, preferLatin, fuseRoom, readCell, readList, type Model } from "../src/lib/timetable/import";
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

test("a table KMITL shrank to fit one very tall row is still found, tall row included", () => {
  // A course with dozens of instructors makes KMITL scale the whole list down
  // and centre it, so the table no longer starts at the usual place.
  const width = 3174, height = 2246, left = 562, right = 2608;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const band = (from: number, to: number, x0: number, x1: number, rgb: number[]) => {
    for (let y = from; y < to; y++) for (let x = x0; x < x1; x++) data.set(rgb, (y * width + x) * 4);
  };
  band(347, 349, 562, 2608, [242, 225, 215]); // thin rule under the page title
  band(312, 356, left, right, [253, 240, 224]); // header band
  for (const y of [480, 550, 1570, 1640]) band(y, y + 2, left, right, [242, 225, 215]); // row borders
  const rows = findCells({ data, width, height });
  assert.equal(rows.length, 4);
  assert.ok(Math.abs(rows.scale! - (right - left) / ((2225 - 70) / 2295 * width)) < 0.01);
  assert.ok(rows[0].code.left > left && rows[0].code.left < left + 20);
  assert.ok(rows[2].code.height > 900, "the tall row is kept");
  assert.ok(rows.every(r => r.room.left + r.room.width < right));
});

test("text beside the border strip never splits a tall row", () => {
  // Same page as the test above, plus glyph ringing that reaches the border strip.
  const width = 3174, height = 2246, left = 562, right = 2608;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const band = (from: number, to: number, x0: number, x1: number, rgb: number[]) => {
    for (let y = from; y < to; y++) for (let x = x0; x < x1; x++) data.set(rgb, (y * width + x) * 4);
  };
  band(347, 349, 562, 2608, [242, 225, 215]); // thin rule under the page title
  band(312, 356, left, right, [253, 240, 224]); // header band
  for (const y of [480, 550, 1570, 1640]) band(y, y + 2, left, right, [242, 225, 215]); // row borders
  band(1000, 1030, left + 3, left + 40, [120, 120, 120]); // text ringing inside the tall row
  const rows = findCells({ data, width, height });
  assert.equal(rows.length, 4);
  assert.ok(rows[2].code.height > 900, "the tall row is kept");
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

test("ocr zoom keeps text at twice its full-page size", () => {
  assert.equal(ocrZoom(undefined), 2);
  assert.equal(ocrZoom(1), 2);
  assert.equal(ocrZoom(0.5), 4);
  assert.equal(ocrZoom(0.1), 4);
});

test("readList crops every cell at the table zoom and parses each row", async () => {
  const box = (left: number) => ({ left, top: 0, width: 10, height: 10 });
  const row = { code: box(0), name: box(1), section: box(2), time: box(3), room: box(4) };
  const rows = Object.assign([row], { scale: 0.5 });
  const text: Record<number, string> = { 0: "01006717", 1: "DIFFERENTIAL EQUATIONS", 2: "901", 3: "พุธ 08:45 - 10:15", 4: "HM-301 HM" };
  const zooms: number[] = []; let rowsDone = 0;
  const classes = await readList(rows, (b, zoom) => { zooms.push(zoom); return b.left; },
    async (_model, left) => ({ text: text[left], words: [] }), () => rowsDone++);
  assert.deepEqual(zooms, [4, 4, 4, 4, 4]);
  assert.equal(rowsDone, 1);
  assert.deepEqual(classes, [{ code: "01006717", name: "DIFFERENTIAL EQUATIONS", section: "901", room: "HM-301 HM", day: 3, start: "08:45", end: "10:15" }]);
});

test("times survive stray separators", () => {
  const [a] = parseRow({ code: "1", name: "A", section: "1", room: "R", time: "อังหาร 14:15 - 17: 15" });
  const [b] = parseRow({ code: "1", name: "A", section: "1", room: "R", time: "ศุกร์ 09:00 - 14:.15" });
  assert.deepEqual([a.start, a.end, b.start, b.end], ["14:15", "17:15", "09:00", "14:15"]);
});
test("a time the Thai model misreads is taken from the Latin model, keeping the Thai day", async () => {
  const reads = (thai: string, latin: string) => async (m: Model) => ({ text: m === "thai" ? thai : latin, words: [] });
  const one = await readCell("time", reads("ศุกร์ 12130 - 14:.15\n", "ans 12:30 - 14:15\n"));
  assert.deepEqual(parseRow({ code: "1", name: "A", section: "1", room: "R", time: one }).map(r => [r.day, r.start, r.end]), [[5, "12:30", "14:15"]]);
  const two = await readCell("time", reads("พุธ 86:00 - 10:00\n\nพุธ 10:30 - 12:00\n", "ws 08:00 - 10:00\n\nws 10:30 - 12:00\n"));
  assert.deepEqual(parseRow({ code: "1", name: "A", section: "1", room: "R", time: two }).map(r => [r.day, r.start, r.end]), [[3, "08:00", "10:00"], [3, "10:30", "12:00"]]);
  let latinRead = false;
  await readCell("time", async m => { if (m === "latin") latinRead = true; return { text: "จันทร์ 09:00 - 12:00\n", words: [] }; });
  assert.equal(latinRead, false); // a good Thai reading costs no extra OCR
});

test("room fusion keeps Thai from the Thai model and Latin from confident Latin words", () => {
  const w = (text: string, confidence: number, x0: number, x1: number) => ({ text, confidence, bbox: { x0, y0: 0, x1, y1: 30 } });
  const read = (text: string, words: ReturnType<typeof w>[]) => ({ text, words });
  const phraThep = (end: ReturnType<typeof w>[]) => [w("0-511", 90, 37, 173), w("พ", 96, 208, 235), w("ร", 93, 240, 260), w("ะ", 93, 266, 282), w("เท", 92, 288, 329), w("พ", 91, 342, 370), ...end];
  const t1 = read("0-511 พระเทพฯ-0\n", phraThep([w("ฯ", 89, 372, 394), w("-0", 72, 401, 455)]));
  assert.equal(fuseRoom(t1, t1, [w("D-511", 88, 37, 173), w("ws:zinw4-D", 14, 202, 455)]), "D-511 พระเทพฯ-D\n");
  const t2 = read("0-511 พระเทพๆฯ-\n", phraThep([w("ๆ", 60, 372, 390), w("ฯ", 38, 390, 400), w("-", 19, 410, 455)]));
  assert.equal(fuseRoom(read("0-511 ws:=tnwy-D\n", [w("0-511", 90, 37, 173), w("ws:=tnwy-D", 47, 202, 455)]), t2,
    [w("D-511", 90, 37, 173), w("ws:=tnwy-D", 47, 202, 455)]), "D-511 พระเทพฯ-D\n");
  const t3 = read("ประชุม-2 อาคาร 12 ชั้น\n", [w("ป", 97, 25, 43), w("ร", 93, 47, 57), w("ะ", 93, 67, 75), w("ชุ", 96, 74, 98), w("ม", 93, 106, 123), w("-2", 93, 127, 157),
    w("อ", 93, 174, 192), w("า", 93, 195, 208), w("ค", 93, 213, 228), w("า", 93, 236, 246), w("ร", 96, 253, 264), w("12", 78, 285, 326), w("ชั", 78, 327, 356), w("้", 93, 355, 367), w("น", 96, 366, 381)]);
  assert.equal(fuseRoom(read("ประชุม-2 อาคาร 12 du\n", []), t3, [w("Ussyu-2", 0, 25, 160), w("21s", 50, 174, 270), w("12", 92, 285, 326), w("du", 77, 339, 381)]), "ประชุม-2 อาคาร 12 ชั้น\n");
  const t4 = read("เลว ทูทร. พระเทพห\n", [w("เลว", 40, 0, 50), w("ทูทร.", 30, 60, 130), w("พระเทพห", 80, 140, 300)]);
  assert.equal(fuseRoom(t4, t4, [w("Lab", 96, 0, 50), w("Phys.", 95, 60, 130), w("ws:tnwy", 30, 140, 300)]), "Lab Phys. พระเทพฯ\n");
  const t5 = read("566-609\n", [w("566-609", 60, 0, 100)]);
  assert.equal(fuseRoom(read("ECC-609\n", [w("ECC-609", 93, 0, 100)]), t5, [w("ECC-609", 70, 0, 100)]), "ECC-609\n");
});

test("a one-row table with a rounded bottom corner is still found", () => {
  const width = 2295, height = 1624;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const band = (from: number, to: number, x0: number, x1: number, rgb: number[]) => {
    for (let y = from; y < to; y++) for (let x = x0; x < x1; x++) data.set(rgb, (y * width + x) * 4);
  };
  band(296, 342, 70, 2225, [253, 240, 224]); // header band
  band(458, 460, 90, 2225, [242, 225, 215]); // table bottom border
  band(440, 460, 70, 90, [242, 225, 215]); // the rounded corner, tinted in the strip
  const rows = findCells({ data, width, height });
  assert.equal(rows.length, 1);
  assert.ok(rows[0].code.top >= 342 && rows[0].code.top + rows[0].code.height <= 458);
});

test("a Latin word both models agree on beats Thai junk glyphs", () => {
  const w = (text: string, confidence: number, x0: number, x1: number, y0: number, y1: number) => ({ text, confidence, bbox: { x0, y0, x1, y1 } });
  const hmMixed = { text: "HM-301 HM\n", words: [w("HM-301", 90, 55, 326, 140, 199), w("HM", 96, 370, 487, 141, 199)] };
  const hmThai = { text: "หทแห-301 หพท\n", words: [w("ห", 80, 55, 84, 141, 199), w("ท", 93, 83, 111, 136, 223), w("แห", 46, 110, 166, 136, 223), w("-301", 86, 183, 326, 140, 199),
    w("ห", 81, 382, 416, 141, 199), w("พ", 34, 426, 454, 136, 223), w("ท", 59, 453, 487, 141, 199)] };
  assert.equal(fuseRoom(hmMixed, hmThai, hmMixed.words), "HM-301 HM\n");
  const labMixed = { text: "Lab Phys. พระเทพฯ\n", words: [w("Lab", 94, 20, 82, 1297, 1328), w("Phys.", 92, 97, 191, 1297, 1338), w("พระ", 95, 205, 347, 1305, 1328), w("เท", 96, 273, 307, 1293, 1342), w("พ", 92, 306, 326, 1293, 1342), w("ฯ", 70, 325, 350, 1293, 1342)] };
  const labThai = { text: "เลด 7ททร. พระเทพฯ\n", words: [w("เล", 88, 20, 82, 1297, 1328), w("ด", 60, 65, 81, 1293, 1342), w("7", 47, 101, 118, 1299, 1328), w("ท", 95, 121, 141, 1297, 1328), w("ทร.", 37, 143, 191, 1306, 1338),
    w("พระ", 95, 205, 347, 1305, 1328), w("เท", 96, 273, 307, 1293, 1342), w("พ", 92, 306, 326, 1293, 1342), w("ฯ", 70, 325, 350, 1293, 1342)] };
  assert.equal(fuseRoom(labMixed, labThai, [w("Lab", 94, 20, 82, 1297, 1328), w("Phys.", 92, 97, 191, 1297, 1338), w("wszinwg", 35, 205, 347, 1305, 1328)]), "Lab Phys. พระเทพฯ\n");
});
