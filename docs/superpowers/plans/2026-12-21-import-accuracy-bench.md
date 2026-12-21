# Timetable Import Accuracy Benchmark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure how accurately the KMITL timetable-PDF import reads 100 unusual list tables, so the reader can be tuned against numbers.

**Architecture:** A seeded generator describes 100 fake timetables (`BenchCase`). Playwright renders each as a KMITL-style list page (JPEG, same look and size rules as the real PDF page 2). A runner feeds every JPEG through the *same* code the browser uses (`findCells` + a new shared `readList`), with tesseract.js in Node, and scores the result field by field against the truth.

**Tech Stack:** TypeScript run by `tsx`, `node:test`, Playwright Chromium (installed), `@napi-rs/canvas` (JPEG decode/crop), `tesseract.js` 7 + `@tesseract.js-data/{tha,eng}` `4.0.0_best_int`.

**Spec:** the user's request (2026-12-21): "write tests with ~100 abnormal tables, measure accuracy, then optimize so it reads as correctly as possible." Background: `src/lib/timetable/import.ts` now finds the table by its header band (`findTable`) because KMITL shrinks the whole table when one row is very tall.

## Global Constraints

- Work only in `D:\Project\Koonpinai\.claude\worktrees\import-squeeze`. Do **not** commit; leave changes in the working tree.
- Fake data only. Never copy names or student IDs from the real PDFs. Never add a `.pdf` or a real page image to the repo.
- Generated images and reports go to `tmp/import-bench/` (already gitignored).
- `npm test` must stay fast: the OCR benchmark is a separate script, not part of `tests/*.test.ts`.
- `npm run typecheck` and `npm run lint` must pass. No `any` (lint rule `no-explicit-any`).
- The benchmark must call the production functions (`findCells`, `readList`, `parseRow`); it must not keep its own copy of the reading logic.

## Review Focus

- Squeezed pages (a row with 10–45 instructors): every row must still be found. `layout-only` mode checks this for all 100 cases.
- Missing room shown as `-`: the expected room is `""`; reading `"-"` or `""` both count as correct.
- Two meetings in one row (two lines in the time cell): must give two classes in order.
- Low resolution (`dpr` 1.0, page 2295 px wide) plus strong JPEG compression (quality 55): the row borders fade.
- Course names that wrap to two lines inside the name column.

---

### Task 1: Shared OCR loop `readList`

**Files:**
- Modify: `src/lib/timetable/import.ts`
- Modify: `src/lib/timetable/read-pdf.ts`
- Test: `tests/timetable-import.test.ts`

**Interfaces:**
- Consumes: `findCells(pixels): Row[] & { scale?: number }`, `readCell`, `parseRow`, `CELL_NAMES`, `Box`, `OcrRead`, `Model` (all in `import.ts`).
- Produces (in `import.ts`):
  - `export function ocrZoom(scale: number | undefined): number` → `Math.min(4, 2 / (scale ?? 1))`.
  - `export async function readList<I>(rows: Row[] & { scale?: number }, crop: (box: Box, zoom: number) => I | Promise<I>, recognize: (model: Model, image: I) => Promise<OcrRead>, onRow?: () => void): Promise<ImportedClass[]>` — for each row, for each `CELL_NAMES` name: `image = await crop(row[name], ocrZoom(rows.scale))`, `cells[name] = await readCell(name, model => recognize(model, image))`; then push `...parseRow(cells)` and call `onRow`.

- [ ] **Step 1: Write the failing tests**

```ts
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
```

- [ ] **Step 2: Run** `npx tsx --test tests/timetable-import.test.ts` — Expected: FAIL, `ocrZoom`/`readList` not exported.
- [ ] **Step 3: Implement** `ocrZoom` and `readList` in `import.ts`. Then make `read-pdf.ts` use them: keep its canvas/worker setup; `lists.push({ canvas, rows })` (drop the local `zoom`), and replace the inner row/cell loops with one `readList(rows, crop, recognize, () => progress(...))` per list, where `crop` draws the box into the shared `cell` canvas at `zoom` (`Math.round(box.width * zoom)` etc.) and `recognize` is the existing worker call. The "twice its full-page size" comment moves next to `ocrZoom`.
- [ ] **Step 4: Run** `npx tsx --test tests/timetable-import.test.ts && npm run -s typecheck && npm run -s lint` — Expected: all pass.

### Task 2: Seeded case generator

**Files:**
- Create: `scripts/import-bench/cases.ts`
- Test: `tests/import-bench-cases.test.ts`

**Interfaces:**
- Consumes: `ImportedClass` from `src/lib/timetable/import.ts`.
- Produces:
  ```ts
  export interface BenchMeeting { day: number; start: string; end: string }   // day 0=Sunday … 6=Saturday, "HH:MM"
  export interface BenchRow { code: string; name: string; section: string; kind: "ทฤษฎี" | "ปฏิบัติ"; meetings: BenchMeeting[]; room: string; instructors: string[] }
  export interface BenchCase { id: string; layout: "new" | "old"; dpr: 1 | 1.383 | 2; jpegQuality: number; rows: BenchRow[] }
  export function makeCases(count?: number /* 100 */, seed?: number /* 2569 */): BenchCase[];
  export function expected(c: BenchCase): ImportedClass[];   // one entry per meeting, rows in order; room "-" becomes ""
  export const WEEKDAY_NAMES: readonly string[];             // ["อาทิตย์","จันทร์","อังคาร","พุธ","พฤหัสบดี","ศุกร์","เสาร์"]
  ```
- Rules: deterministic PRNG (mulberry32 on `seed`); ids `case-001` … `case-100`; `code` 8 digits; `section` 1–4 digits; times on 00/15/30/45 minutes between 08:00 and 21:00, `start < end`; 1–15 rows per case; instructors are fake Thai names built from small pools with titles (`รศ. ดร.`, `ผศ.`, `อ.`, `นาย`, `นางสาว`). Room pool must include: `ECC-610 ปฏิบัติการ-2`, `HM-301 HM`, `808 (ECC) ปฏิบัติการ-2`, `ประชุม-2 อาคาร 12 ชั้น`, `Lab Phys. พระเทพฯ`, `D-511 พระเทพฯ-D`, `-`. Name pool must include long names (`COMPUTER ARCHITECTURE AND ORGANIZATION`, `APPLICATION SOFTWARE FOR BUSINESS`, `GENERAL PHYSICS LABORATORY 2`, and ≥3 longer than 45 characters so they wrap). Use the coverage quotas below by assigning traits per case index, then randomizing the rest.

- [ ] **Step 1: Write the failing tests** (`tests/import-bench-cases.test.ts`)

```ts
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
```

- [ ] **Step 2: Run** `npx tsx --test tests/import-bench-cases.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `scripts/import-bench/cases.ts`.
- [ ] **Step 4: Run** the same command plus `npm run -s typecheck && npm run -s lint` — Expected: PASS.

### Task 3: KMITL-style page renderer

**Files:**
- Create: `scripts/import-bench/render.ts`
- Create: `scripts/import-bench/render-all.ts` (CLI)
- Modify: `package.json` scripts: `"bench:import:render": "tsx scripts/import-bench/render-all.ts"`

**Interfaces:**
- Consumes: `BenchCase`, `makeCases`, `expected`, `WEEKDAY_NAMES` (Task 2); `findCells` (import.ts).
- Produces:
  - `export function pageHtml(c: BenchCase, fontDir: string): string` — the full HTML document.
  - `export async function renderCase(page: import("playwright").Page, c: BenchCase): Promise<Buffer>` — JPEG bytes. Sets viewport `2295×1624` with `deviceScaleFactor: c.dpr` (create the page via `browser.newPage({ viewport, deviceScaleFactor })` in the CLI; `renderCase` only does `setContent` + `screenshot({ type: "jpeg", quality: c.jpegQuality, fullPage: false })`), waits for `document.fonts.ready`.
  - CLI writes `tmp/import-bench/<id>.jpg` and `tmp/import-bench/<id>.json` (= `expected(c)`), accepts `--only=case-007,case-010`, and prints, for every case, `findCells` row count vs `c.rows.length` (decode with `@napi-rs/canvas` `loadImage`), ending with `layout: N/100 cases found every row`. Exit code 1 if any mismatch.

**Page look** (CSS px on a 2295×1624 page; measured from the real KMITL page 2):
- Font: `Noto Sans Thai Variable` loaded via `@font-face` from `node_modules/@fontsource-variable/noto-sans-thai/files/noto-sans-thai-{thai,latin}-wght-normal.woff2` (`file://` URLs). Body text 20px, line-height 1.5, color `rgb(32,32,32)`; white page background.
- Page header (fake): orange `KMITL` text (64px, bold, `#f26522`) at left 80/top 105, then at left 290: title `ตารางเรียนส่วนบุคคล` 26px bold `#5b3a2e` and four 20px lines (`รหัสนักศึกษา: 6xxxxxxx`, `ชื่อ-นามสกุล: นักศึกษา ทดสอบ`, `ภาคการศึกษา: 2 / 2569`, `ข้อมูล ณ: …`). A 2px rule `rgb(242,225,215)` from x 70 to 2225 at y 253.
- Table: top 296, left 70, width 2155, `border: 2px solid rgb(242,225,215)`, `border-radius: 18px`, `overflow: hidden`, `border-collapse: separate; border-spacing: 0`.
- Column widths (px), `new`: `185, 706, 156, 350, 341, 417`; `old`: `200, 632, 125, 379, 369, 450`.
- Header row: height 46, background `rgb(253,240,224)`, bold 17px `#5b3a2e`, centered labels `รหัสวิชา | ชื่อวิชา | กลุ่ม | วัน-เวลาเรียน | ห้องเรียน | อาจารย์ผู้สอน`.
- Body rows: `border-top: 2px solid rgb(242,225,215)`; cells separated by `border-left: 1px solid rgb(240,230,222)`; background alternates white / `rgb(255,250,246)`; cell padding `14px 16px`; `vertical-align: middle`.
- Cells: code; name in `rgb(25,118,211)` (wraps naturally); section = number line + pill (`kind`, 13px, background `rgb(225,225,225)`, `border-radius: 999px`, padding `0 18px`); time = one `<div style="margin:10px 0">` per meeting `"<WEEKDAY_NAMES[day]> HH:MM - HH:MM"`; room text; instructors one per line.
- Shrink to fit: wrap header + table in one container at top 60. After layout, measure its height `h`; if `60 + h > 1624 - 70`, set `transform: scale(s)` with `s = (1624 - 130) / h` and `transform-origin: top center` (container spans the page width), so the whole page content shrinks and stays horizontally centred, like the real squeezed file.

- [ ] **Step 1: Implement** `render.ts`, `render-all.ts`, and the npm script.
- [ ] **Step 2: Run** `npm run bench:import:render` — Expected: 100 JPEGs + 100 JSONs in `tmp/import-bench/`, final line `layout: 100/100 cases found every row`. If a case fails, report the case id and counts; do **not** change `src/lib/timetable/import.ts` to make it pass (the controller decides).
- [ ] **Step 3: Run** `npm run -s typecheck && npm run -s lint` — Expected: PASS.

### Task 4: Scorer and OCR benchmark runner

**Files:**
- Create: `scripts/import-bench/score.ts`
- Create: `scripts/import-bench/run.ts`
- Modify: `package.json` scripts: `"bench:import": "tsx scripts/import-bench/run.ts"`
- Test: `tests/import-bench-score.test.ts`

**Interfaces:**
- Consumes: `ImportedClass`, `findCells`, `readList`, `Model`, `OcrRead` (import.ts); `makeCases`, `expected` (Task 2); JPEGs/JSONs from Task 3.
- Produces:
  ```ts
  export const FIELDS = ["code", "name", "section", "day", "start", "end", "room"] as const;
  export type Field = (typeof FIELDS)[number];
  export interface CaseScore { id: string; expectedCount: number; actualCount: number; fieldsRight: Record<Field, number>; exact: number; misses: { index: number; field: Field; expected: string; actual: string }[] }
  export function scoreCase(id: string, want: ImportedClass[], got: ImportedClass[]): CaseScore;
  export function summarize(scores: CaseScore[]): { cases: number; classes: number; countRight: number; field: Record<Field, number>; exact: number }; // field/exact as fractions 0–1 over all expected classes; countRight = cases with actualCount === expectedCount
  ```
- Scoring rules: compare by index (`want[i]` vs `got[i]`; a missing `got[i]` misses every field). Normalize before comparing: collapse whitespace and trim; `name` compared upper-case; `room`: `"-"` and `""` are equal; `day` compared as numbers (`null` never equals). `exact` = classes with all seven fields right.
- Runner: decodes each `tmp/import-bench/<id>.jpg` with `@napi-rs/canvas`, calls `findCells`, then `readList` with `crop` = draw box into a new `@napi-rs/canvas` canvas at `zoom` and return `toBuffer("image/png")`, `recognize` = tesseract worker for that model with `{ text: true, blocks: true }` and the same word flattening as `read-pdf.ts`. Workers: `createWorker(languages[model], 1, { langPath, cacheMethod: "none" })` where `langPath` is a folder under `tmp/import-bench/lang/` into which the runner copies `node_modules/@tesseract.js-data/{tha,eng}/4.0.0_best_int/*.traineddata.gz`; `PSM.SINGLE_BLOCK`; languages `{ mixed: ["tha","eng"], thai: ["tha"], latin: ["eng"] }`. Options: `--only=ids`, `--limit=N`, `--concurrency=N` (default 3; each lane owns its own three workers and takes cases from a shared queue). Writes `tmp/import-bench/report.json` (`{ summary, scores }`) and prints: summary percentages per field, exact-match rate, count-right cases, then the 15 worst cases with their misses.

- [ ] **Step 1: Write the failing tests** (`tests/import-bench-score.test.ts`)

```ts
const want = [{ code: "01006717", name: "DIFFERENTIAL EQUATIONS", section: "901", room: "", day: 3, start: "08:45", end: "10:15" },
              { code: "01276207", name: "WEB PROGRAMMING", section: "1901", room: "ECC-610 ปฏิบัติการ-2", day: 5, start: "13:00", end: "16:00" }];
test("a perfect read scores every field", () => {
  const s = scoreCase("a", want, [{ ...want[0], room: "-", name: "differential  equations" }, want[1]]);
  assert.equal(s.exact, 2); assert.equal(s.misses.length, 0);
});
test("wrong and missing classes are counted per field", () => {
  const s = scoreCase("b", want, [{ ...want[0], day: null, start: "08:15" }]);
  assert.equal(s.actualCount, 1); assert.equal(s.exact, 0);
  assert.equal(s.fieldsRight.code, 1); assert.equal(s.fieldsRight.day, 0); assert.equal(s.fieldsRight.start, 0);
  assert.equal(s.misses.filter(m => m.index === 1).length, 7);
  const sum = summarize([s]);
  assert.equal(sum.classes, 2); assert.equal(sum.countRight, 0); assert.equal(sum.field.code, 0.5); assert.equal(sum.exact, 0);
});
```

- [ ] **Step 2: Run** `npx tsx --test tests/import-bench-score.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `score.ts`, then `run.ts` and the npm script.
- [ ] **Step 4: Run** `npx tsx --test tests/import-bench-score.test.ts && npm run -s typecheck && npm run -s lint` — Expected: PASS.
- [ ] **Step 5: Smoke run** `npm run bench:import -- --limit=3` — Expected: prints a summary for 3 cases and writes `tmp/import-bench/report.json`. Do not run all 100 (the controller runs the baseline).

### Phase 2: Optimization (from the baseline report)

Baseline (100 cases, 793 classes): code 94.3%, name 94.8%, section 93.9%, day 95.1%, start 92.4%, end 92.6%, **room 70.7%**, **exact 66.5%**; rows counted right in 95/100 (`bench:import:render` layout 95/100). Causes found:

1. **Tall rows split in two** (case-002, -010, -028, -032): the border strip (`from = left+4`, width `0.004·width·scale`) reaches the JPEG ringing around the vertically-centred course code, so the code's glyphs read as a "border" in the middle of a tall row.
2. **Time cell misread** (≈20 classes, incl. case-006 losing a 2nd meeting): Thai-model text like `อังหาร 14:15 - 17: 15`, `ศุกร์ 12130 - 14:.15`, `86:00 - 10:00`. The Latin model reads these digits right (`ws 18:30 - 21:00`).
3. **Room misread** (190 misses): per-model room accuracy on 174 cells — `Lab Phys. พระเทพฯ` mixed 9/33, thai 0, latin 0; `D-511 พระเทพฯ-D` 0/21 for every model; `ประชุม-2 อาคาร 12 ชั้น` mixed 23/25, thai 25/25. Thai-model words are right for Thai (`ชั้น`, `พระเทพฯ-0`), Latin-model words are right for Latin (`D-511`, the `-D` tail: latin reads `ws:zinw4-D`). The abbreviation mark ฯ comes out as `ๆ`, `ห`, `ต`, `4`, `ร`, `«`, `จ` or is dropped.

Changes land in `src/lib/timetable/import.ts` (and `read-pdf.ts` only if a signature changes). Every task keeps all existing tests passing.

### Task 5: Row borders are thin; text never splits a row

**Files:** Modify `src/lib/timetable/import.ts` (`findCells`); Test `tests/timetable-import.test.ts`.

- Let `k = (table.right - table.left) / 2155` (image px per CSS px of the table). Strip: `from = table.left + Math.round(2 * k)`, `to = table.left + Math.max(from - table.left + 2, Math.round(9 * k))`.
- After the first tinted run (the header band), a tinted run longer than `Math.max(3, 6 * k)` px is **not** a border: drop it (the gap before and after it stays one row).

- [ ] **Step 1: Failing test** `"text beside the border strip never splits a tall row"`: copy the setup of the existing `"a table KMITL shrank…"` test (same page, header band, borders at 480, 550, 1570, 1640), then also paint a blob `rgb(120,120,120)` at y 1000–1030, x `left+3`…`left+40` (glyph ringing reaching the strip). Assert `findCells` still gives 4 rows and `rows[2].code.height > 900`.
- [ ] **Step 2:** run it, see it fail (5 rows).
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npx tsx --test tests/timetable-import.test.ts` passes; `npm run bench:import:render` ends with `layout: 100/100`.

### Task 6: Time cell falls back to the Latin model

**Files:** Modify `src/lib/timetable/import.ts` (`readCell`, `parseRow`); Test `tests/timetable-import.test.ts`.

- `parseRow` time regex becomes tolerant of stray separators and spaces: `/(\d{1,2})\s*[:.;]+\s*(\d{2})\s*[-–—]+\s*(\d{1,2})\s*[:.;]+\s*(\d{2})/`.
- New exported `validTime(line: string): boolean` — the regex matches, both hours ≤ 23, both minutes ≤ 59, start < end.
- `readCell("time", read)`: read `"thai"`; split into non-empty lines; if every line that contains a digit is `validTime`, return the Thai text. Otherwise also read `"latin"` (non-empty lines). If both have the same number of non-empty lines, rebuild each line as *Thai line up to its first digit* + *Latin line from its first digit* whenever the Thai line is not `validTime` and the Latin line is; keep the Thai line otherwise. If the line counts differ, keep the Thai line where valid, else nothing changes. Return the lines joined with `"\n"`.

- [ ] **Step 1: Failing tests**
```ts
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
```
- [ ] **Step 2:** see them fail. **Step 3:** implement. **Step 4:** tests pass.

### Task 7: Room words fused from the Thai and Latin models

**Files:** Modify `src/lib/timetable/import.ts` (`readCell`, new `fuseRoom`); Test `tests/timetable-import.test.ts`.

- `readCell("room", read)` reads `"mixed"`, `"thai"` and `"latin"` and returns `fuseRoom(mixed, thai.words, latin.words)`. Other cells (code, name, section) keep `preferLatin` unchanged.
- `export function fuseRoom(mixed: OcrRead, thai: OcrWord[], latin: OcrWord[]): string` — word by word over `mixed.words`, using the same bbox-overlap match as `preferLatin` (move `overlap`/`area` to module level and share them):
  - mixed word is ASCII-only (`LATIN`): use the Latin match if its confidence ≥ 80 and it is ASCII; else, if the Thai match contains Thai letters (`/[ก-๙]/`), contains no ASCII letters, and has higher confidence than the Latin match (0 when none), use the Thai match; else keep the mixed word.
  - mixed word contains Thai: start from the Thai match's text if that contains Thai, else the mixed word. Then if that text ends in `-` + ASCII characters (or just `-`) and the Latin match ends in `-[A-Za-z0-9]+`, replace everything after the last `-` with the Latin match's tail.
  - Finally apply `ROOM_FIXES` to the result: `[[/พระเทพ[ๆหตร«จ4ฯ]*(?=$|[-\s])/g, "พระเทพฯ"]]` (KMITL's Phra Thep building; OCR turns its abbreviation mark into these characters or drops it).
  - Build the text by replacing each changed word in `mixed.text`, as `preferLatin` does.

- [ ] **Step 1: Failing tests**
```ts
test("room words take Thai from the Thai model and Latin from the Latin model", () => {
  const box = (x0: number) => ({ x0, y0: 0, x1: x0 + 50, y1: 20 });
  const w = (text: string, confidence: number, x: number) => ({ text, confidence, bbox: box(x) });
  // D-511 พระเทพฯ-D
  assert.equal(fuseRoom({ text: "0-511 พระเทพๆฯ-0\n", words: [w("0-511", 70, 0), w("พระเทพๆฯ-0", 60, 60)] },
    [w("0-511", 60, 0), w("พระเทพฯ-0", 75, 60)], [w("D-511", 92, 0), w("ws:zinw4-D", 40, 60)]), "D-511 พระเทพฯ-D\n");
  // Lab Phys. พระเทพฯ
  assert.equal(fuseRoom({ text: "Lab Phys. พระเทพห\n", words: [w("Lab", 95, 0), w("Phys.", 95, 60), w("พระเทพห", 70, 120)] },
    [w("เลว", 40, 0), w("ทูทร.", 30, 60), w("พระเทพห", 80, 120)], [w("Lab", 96, 0), w("Phys.", 95, 60), w("ws:tnwy", 30, 120)]), "Lab Phys. พระเทพฯ\n");
  // ประชุม-2 อาคาร 12 ชั้น, where the mixed model read ชั้น as "du"
  assert.equal(fuseRoom({ text: "ประชุม-2 อาคาร 12 du\n", words: [w("ประชุม-2", 90, 0), w("อาคาร", 90, 60), w("12", 95, 120), w("du", 50, 180)] },
    [w("ประชุม-2", 90, 0), w("อาคาร", 92, 60), w("12", 90, 120), w("ชั้น", 85, 180)], [w("Ussyu-2", 40, 0), w("21s", 30, 60), w("12", 95, 120), w("du", 45, 180)]), "ประชุม-2 อาคาร 12 ชั้น\n");
  // A clean Latin room stays as read.
  assert.equal(fuseRoom({ text: "ECC-609\n", words: [w("ECC-609", 93, 0)] }, [w("566-609", 60, 0)], [w("ECC-609", 95, 0)]), "ECC-609\n");
});
```
- [ ] **Step 2:** see it fail. **Step 3:** implement (update `read-pdf.ts` only if needed — it already passes every model through `recognize`). **Step 4:** all tests in `tests/timetable-import.test.ts` pass; `npm run -s typecheck && npm run -s lint` pass.

After Tasks 5–7 the controller reruns the full bench and the two real PDFs; target: room ≥ 90%, start/end ≥ 98%, rows 100/100, no field lower than baseline.

**Result after Tasks 5–7:** rows 100/100, code 99.5%, name 99.5%, section 98.6%, day 99.7%, start 100%, end 99.7%, room 84.5%, exact 82.2%. Room still misses because Tesseract returns Thai as one-glyph "words" (`พ ร ะ เท พ ฯ -0`) while the Latin model returns one long word (`ws:zinw4-D`), so whole-word bbox matching rarely pairs them.

### Task 8: Room fusion built on the Thai model's text

**Files:** Modify `src/lib/timetable/import.ts` (`fuseRoom`, `readCell`); Test `tests/timetable-import.test.ts` (replace the Task 7 test).

- New signature: `export function fuseRoom(mixed: OcrRead, thai: OcrRead, latin: OcrWord[]): string`; `readCell("room")` passes the whole Thai read.
- `covers(a, b)` = `overlap(a.bbox, b.bbox) >= 0.5 * area(b.bbox)` (a covers b). `hasThai = /[ก-ฮ]/`.
- Algorithm:
  1. Locate every Thai-model word in `thai.text` in order (`indexOf(word.text, cursor)`), giving `[start, end)` offsets. If any word is not found, return `preferLatin(mixed, latin)`.
  2. A Latin word `L` is *trusted* when `LATIN.test(L.text)`, `L.confidence >= 80`, and `L.confidence` is greater than the confidence of every Thai word it covers that `hasThai`.
  3. Walk the Thai words in order and build the output from `thai.text`, keeping the text between words as it is; for each Thai word `t`:
     - if a trusted `L` covers `t`: emit `L.text` for the first Thai word it covers and nothing for the rest it covers (the text between those covered words is dropped too);
     - else if `t.text` matches `/^-[A-Za-z0-9()]*$/` and some Latin word `l` covers `t`, `l.text` matches `/-([A-Za-z0-9]+)$/`, and `|t.bbox.x1 - l.bbox.x1| <= 0.1 * (l.bbox.x1 - l.bbox.x0)`: emit `-` + that captured tail;
     - else if `t.text` is itself `LATIN` (ASCII only — Thai vowels and marks such as `ะ ๆ ฯ` never qualify) and a mixed word `m` that is `LATIN` covers `t`: emit `m.text` for the first Thai word it covers and nothing for the rest it covers (like a trusted word);
     - else emit `t.text`.
  4. Apply `ROOM_FIXES` to the result and return it.

- [ ] **Step 1: Replace the Task 7 test** with this one (real word boxes from the bench):
```ts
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
```
- [ ] **Step 2:** see it fail. **Step 3:** implement. **Step 4:** all `tests/timetable-import.test.ts` pass; typecheck and lint pass.

**Result after Task 8:** room 93.1%, exact 90.5% (rows 100/100, start 100%). Real file 69010274 now reads `D-511 พระเทพฯ-D`, but real file 68011528 regressed to `หพพ-301 HM`. Cause: a single high-confidence junk Thai glyph under a Latin word (e.g. `ท(95)` under `Phys.(92)`, `ห(95)` under `HM(95)`) blocks trust. Remaining: Lab 14/46 wrong, HM 9/34 wrong.

### Task 9: A Latin word both models agree on is trusted

**Files:** Modify `src/lib/timetable/import.ts` (`fuseRoom`); Test `tests/timetable-import.test.ts`.

- Rule 2 of Task 8 becomes: Latin word `L` is *trusted* when `LATIN.test(L.text)`, `L.confidence >= 80`, and **either** `L.confidence` is greater than every covered `hasThai` Thai word's confidence (as before) **or** some mixed word `m` has `m.text === L.text`, `m.confidence >= 80`, and `covers(m, L) && covers(L, m)` (both models read the same Latin word at the same place).

- [ ] **Step 1: Failing test** (live word boxes from the bench, cases 006 and 007):
```ts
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
```
- [ ] **Step 2:** see it fail. **Step 3:** implement. **Step 4:** all `tests/timetable-import.test.ts` pass (the Task 8 test included); typecheck and lint pass.
