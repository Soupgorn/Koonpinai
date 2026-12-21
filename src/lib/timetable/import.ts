// Reads the KMITL personal-timetable PDF. Its pages are pictures: page 1 is a
// weekly grid, later pages list one course per row. Only the list is read, and
// never the header (student ID and name) or the instructor column.

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Box { left: number; top: number; width: number; height: number }
export interface ImportedClass {
  name: string; code: string; section: string; room: string;
  day: number | null; start: string; end: string;
}
export const CELL_NAMES = ["code", "name", "section", "time", "room"] as const;
export type Cells = Record<(typeof CELL_NAMES)[number], string>;

/** OCR models. "mixed" is Thai and English together. */
export type Model = "mixed" | "thai" | "latin";
export interface OcrWord { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }
export interface OcrRead { text: string; words: OcrWord[] }

/**
 * Measured on real KMITL files: the mixed model reads Thai well but sometimes
 * turns Latin letters into digits ("(ECC)" as "(560)"), and the Latin model
 * reads short Thai day names as letters ("พุธ" as "W5"). The day/time cell is
 * read mostly by the Thai model (see readTime); the room is fused word by word
 * from all three models (see fuseRoom); every other cell is read by both,
 * keeping a confident Latin-model word in place of the mixed model's word at
 * the same position.
 */
export async function readCell(name: (typeof CELL_NAMES)[number], read: (model: Model) => Promise<OcrRead>): Promise<string> {
  if (name === "time") return readTime(read);
  const mixed = await read("mixed"), latin = await read("latin");
  if (name === "room") return fuseRoom(mixed, await read("thai"), latin.words);
  return preferLatin(mixed, latin.words);
}

/**
 * The Thai model keeps the day name but sometimes garbles the digits ("86:00 - 10:00").
 * The Latin model reads those digits right but garbles the day name, so only the
 * time part is taken from it. The Latin model is read only when a Thai line is bad.
 */
async function readTime(read: (model: Model) => Promise<OcrRead>): Promise<string> {
  const thai = (await read("thai")).text;
  const thaiLines = lines(thai);
  if (thaiLines.every(line => !/[0-9]/.test(line) || validTime(line))) return thai;
  const latinLines = lines((await read("latin")).text);
  // With a different number of lines the two readings cannot be paired, so the Thai text stays.
  if (latinLines.length !== thaiLines.length) return thai;
  return thaiLines.map((line, i) => {
    const latinLine = latinLines[i];
    if (validTime(line) || !validTime(latinLine)) return line;
    return /^[^0-9]*/.exec(line)![0] + latinLine.slice(latinLine.search(/[0-9]/));
  }).join("\n");
}
const lines = (text: string) => text.split("\n").filter(line => line.trim() !== "");

// Hours and minutes may be split by stray marks or spaces ("17: 15", "14:.15").
const TIME = /(\d{1,2})\s*[:.;]+\s*(\d{2})\s*[-–—]+\s*(\d{1,2})\s*[:.;]+\s*(\d{2})/;
/** A line holds a start-end time that a KMITL class can have. */
export function validTime(line: string): boolean {
  const m = TIME.exec(line);
  if (!m) return false;
  const [h1, m1, h2, m2] = m.slice(1).map(Number);
  return h1 <= 23 && h2 <= 23 && m1 <= 59 && m2 <= 59 && h1 * 60 + m1 < h2 * 60 + m2;
}

const LATIN = /^[\x21-\x7e]+$/;
const area = (b: OcrWord["bbox"]) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const overlap = (a: OcrWord["bbox"], b: OcrWord["bbox"]) =>
  area({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
/** The word of another model that sits in the same place as `word`. */
const sameSpot = (words: OcrWord[], word: OcrWord) =>
  words.find(l => overlap(l.bbox, word.bbox) > 0.6 * Math.max(area(l.bbox), area(word.bbox)));

export function preferLatin(mixed: OcrRead, latin: OcrWord[]): string {
  let text = mixed.text;
  for (const word of mixed.words) {
    const match = sameSpot(latin, word);
    if (match && match.confidence >= 80 && LATIN.test(match.text) && LATIN.test(word.text) && match.text !== word.text)
      text = text.replace(word.text, match.text);
  }
  return text;
}

// KMITL's Phra Thep building: OCR turns its abbreviation mark into these characters or drops it.
const ROOM_FIXES: [RegExp, string][] = [[/พระเทพ[ๆหตร«จ4ฯ]*(?=$|[-\s])/g, "พระเทพฯ"]];

/**
 * Room text is the Thai model's text, since it keeps Thai words whole. A Latin
 * word that is confident and covers a Thai word replaces it (Latin letters and
 * numbers come out right there), and a Thai word that reads as a dash tail
 * ("-0") takes the Latin tail ("-D") when the Latin word ends at the same place.
 */
export function fuseRoom(mixed: OcrRead, thai: OcrRead, latin: OcrWord[]): string {
  // Where each Thai-model word sits in its text, in order.
  const spans: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const word of thai.words) {
    const start = thai.text.indexOf(word.text, cursor);
    if (start < 0) return preferLatin(mixed, latin);
    spans.push({ start, end: start + word.text.length });
    cursor = start + word.text.length;
  }
  const hasThai = (s: string) => /[ก-ฮ]/.test(s);
  const covers = (a: OcrWord["bbox"], b: OcrWord["bbox"]) => overlap(a, b) >= 0.5 * area(b);
  // A Latin word is trusted if it reads better than the Thai words it covers, or if
  // both models read the same Latin word in the same place (junk Thai glyphs then do not block it).
  const trusted = (l: OcrWord) => LATIN.test(l.text) && l.confidence >= 80 && (
    thai.words.every(t => !covers(l.bbox, t.bbox) || !hasThai(t.text) || l.confidence > t.confidence) ||
    mixed.words.some(m => m.text === l.text && m.confidence >= 80 && covers(m.bbox, l.bbox) && covers(l.bbox, m.bbox)));
  // A dash tail ("-0") takes the Latin tail ("-D") from a Latin word that ends at the same place.
  const dashTail = (t: OcrWord): string | undefined => {
    if (!/^-[A-Za-z0-9()]*$/.test(t.text)) return undefined;
    for (const l of latin) {
      const tail = /-([A-Za-z0-9]+)$/.exec(l.text);
      if (tail && covers(l.bbox, t.bbox) && Math.abs(t.bbox.x1 - l.bbox.x1) <= 0.1 * (l.bbox.x1 - l.bbox.x0)) return "-" + tail[1];
    }
    return undefined;
  };
  let out = "", pos = 0;
  const emitted = new Set<OcrWord>();
  // A word is emitted once, at the first Thai word it covers; the rest it covers are dropped with their gaps.
  const once = (word: OcrWord, gap: string) => {
    if (!emitted.has(word)) { out += gap + word.text; emitted.add(word); }
  };
  thai.words.forEach((t, i) => {
    const gap = thai.text.slice(pos, spans[i].start);
    pos = spans[i].end;
    const lead = latin.find(l => trusted(l) && covers(l.bbox, t.bbox));
    if (lead) return once(lead, gap);
    const tail = dashTail(t);
    if (tail !== undefined) { out += gap + tail; return; }
    // Thai vowels and marks never qualify, so only a Latin Thai-model word is swapped for a mixed Latin word.
    const mixedLead = LATIN.test(t.text) ? mixed.words.find(w => LATIN.test(w.text) && covers(w.bbox, t.bbox)) : undefined;
    if (mixedLead) return once(mixedLead, gap);
    out += gap + t.text;
  });
  out += thai.text.slice(pos);
  for (const [pattern, to] of ROOM_FIXES) out = out.replace(pattern, to);
  return out;
}

/**
 * Text at twice its full-page size reads best on real files (1x and 3x both
 * misread more), so a shrunken table is enlarged further.
 */
export function ocrZoom(scale: number | undefined): number {
  return Math.min(4, 2 / (scale ?? 1));
}

/** Reads every cell of every row; shared by the browser import and the benchmark. */
export async function readList<I>(
  rows: Row[] & { scale?: number },
  crop: (box: Box, zoom: number) => I | Promise<I>,
  recognize: (model: Model, image: I) => Promise<OcrRead>,
  onRow?: () => void,
): Promise<ImportedClass[]> {
  const classes: ImportedClass[] = [];
  for (const row of rows) {
    const cells = {} as Cells;
    for (const name of CELL_NAMES) {
      const image = await crop(row[name], ocrZoom(rows.scale));
      cells[name] = await readCell(name, model => recognize(model, image));
    }
    classes.push(...parseRow(cells));
    onRow?.();
  }
  return classes;
}

/** jsPDF stores every page picture as a raw JPEG stream. */
export function extractJpegs(bytes: Uint8Array): Uint8Array<ArrayBuffer>[] {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const found: Uint8Array<ArrayBuffer>[] = [];
  const dictionary = /\/Subtype\s*\/Image\b((?:(?!endobj)[\s\S])*?)stream\r?\n/g;
  for (let match; (match = dictionary.exec(text)); ) {
    const length = Number(/\/Length (\d+)/.exec(match[1])?.[1]);
    if (!/DCTDecode/.test(match[1]) || !length) continue;
    found.push(new Uint8Array(bytes.subarray(dictionary.lastIndex, dictionary.lastIndex + length)));
    dictionary.lastIndex += length;
  }
  return found;
}

// Column edges of the list table at its usual full-page size, as fractions of
// the page width; the last value is the table's right edge.
const EDGES = [70, 255, 961, 1117, 1467, 1808].map(x => x / 2295);
const TABLE_RIGHT = 2225 / 2295;

export interface Table { left: number; right: number; top: number; headerEnd: number; scale: number }
export type Row = Record<(typeof CELL_NAMES)[number], Box>;

/**
 * Finds the list table by its tinted header band. KMITL shrinks the whole
 * table to fit one page when a row is very tall (a course with dozens of
 * instructors), so its place and size differ between files. `scale` is the
 * table width over its usual full-page width.
 */
export function findTable({ data, width, height }: Pixels): Table | null {
  // Light but not white: the header band, never its dark text.
  const warm = (i: number) => data[i + 2] < 236 && data[i] > 220;
  let first = -1, last = -1;
  for (let y = 0; y < height; y++) {
    let tinted = 0;
    for (let x = 0; x < width; x += 2) if (warm((y * width + x) * 4)) tinted++;
    const band = tinted * 2 > width * 0.35;
    if (band && first < 0) first = y;
    if (!band && first >= 0) {
      // A thin rule under the page title is tinted too; the header band is thick.
      if (y - first >= height * 0.012) { last = y; break; }
      first = -1;
    }
  }
  if (first < 0 || last < 0) return null;
  const middle = ((first + last) >> 1) * width * 4;
  let left = 0, right = width - 1;
  while (left < width && !warm(middle + left * 4)) left++;
  while (right > left && !warm(middle + right * 4)) right--;
  const scale = (right - left) / ((TABLE_RIGHT - EDGES[0]) * width);
  return scale > 0.2 ? { left, right, top: first, headerEnd: last, scale } : null;
}

/** Cell rectangles for every course row, with the table found; empty when the page is not the list table. */
export function findCells(pixels: Pixels): Row[] & { scale?: number } {
  const { data, width, height } = pixels;
  const table = findTable(pixels);
  if (!table) return [];
  const { left: tableLeft, right: tableRight, scale } = table;
  // The strip left of the course code holds no text, so only row borders tint it.
  // It is kept to the first couple of pixels: glyph ringing a little further in
  // tints the strip too, and a run that long is text, not a border.
  const k = (tableRight - tableLeft) / 2155;
  const from = tableLeft + Math.round(2 * k), to = tableLeft + Math.max(from - tableLeft + 2, Math.round(9 * k));
  const borders: { start: number; end: number }[] = [];
  let start = -1;
  for (let y = table.top - 2; y < height; y++) {
    let blue = 0;
    for (let x = from; x < to; x++) blue += data[(y * width + x) * 4 + 2];
    const tinted = blue / (to - from) < 244;
    if (tinted && start < 0) start = y;
    if (!tinted && start >= 0) { borders.push({ start, end: y }); start = -1; }
  }
  // The header band is the first run and the table's bottom edge is the last one
  // (its rounded corner can make it thick), so both are always kept. A run in between
  // that is thicker than a border is text: it is dropped and its two gaps merge into one row.
  const longest = Math.max(3, 6 * k);
  const kept = borders.filter((b, i) => i === 0 || i === borders.length - 1 || b.end - b.start <= longest);
  // Rows are the gaps between tinted runs; the first run is the whole header band.
  // A row has no upper height limit: a long instructor list makes it very tall.
  const shortest = height * 0.025 * scale;
  let spans: { top: number; bottom: number }[] = [];
  for (let i = 0; i + 1 < kept.length; i++) {
    const top = kept[i].end + 2, bottom = kept[i + 1].start - 2;
    if (bottom - top >= shortest) spans.push({ top, bottom });
  }
  // In a small or heavily compressed picture the thin row borders fade in
  // that narrow strip, merging two courses into one row. Lines across the
  // whole table survive, so prefer them when they give at least as many rows.
  // This runs even when the strip gave no rows, since the lines may still find some.
  const lined = rowsBetweenLines(pixels, table);
  if (lined.length >= spans.length) spans = lined;
  if (!spans.length) return [];
  // KMITL has changed the column widths between semesters, so measure them.
  const usual = EDGES.map(x => Math.round(tableLeft + ((x - EDGES[0]) / (TABLE_RIGHT - EDGES[0])) * (tableRight - tableLeft)));
  const edges = findColumns(pixels, spans[0].top, spans.at(-1)!.bottom) ?? usual;
  const inset = Math.max(3, Math.round(8 * Math.min(1, scale)));
  const rows: Row[] & { scale?: number } = spans.map(({ top, bottom }) => Object.fromEntries(CELL_NAMES.map((name, column) => {
    const left = edges[column] + inset;
    return [name, { left, top, width: edges[column + 1] - inset - left, height: bottom - top }];
  })) as Row);
  rows.scale = scale;
  return rows;
}

/** Row spans between horizontal lines that cross the whole table, below the header band. */
function rowsBetweenLines({ data, width, height }: Pixels, table: Table): { top: number; bottom: number }[] {
  const light = (x: number, y: number) => { const i = (y * width + x) * 4; return data[i] + data[i + 1] + data[i + 2]; };
  const span = table.right - table.left, headerEnd = table.headerEnd;
  const reach = Math.max(2, Math.round(height * 0.0018 * table.scale));
  const from = table.left + Math.round(span * 0.01), to = table.right - Math.round(span * 0.02);
  const shortest = height * 0.025 * table.scale;
  const lines: number[] = [];
  for (let y = headerEnd + Math.round(height * 0.01 * table.scale); y < height - reach; y++) {
    let hits = 0, seen = 0;
    for (let x = from; x < to; x += 2, seen++) {
      const v = light(x, y);
      if (v < light(x, y - reach) - 6 && v < light(x, y + reach) - 6) hits++;
    }
    if (hits / seen < 0.9) continue;
    // One border can show as a few adjacent lines; keep the first.
    if (!lines.length || y - lines.at(-1)! > height * 0.01 * table.scale) lines.push(y);
  }
  const spans: { top: number; bottom: number }[] = [];
  let top = headerEnd + 2;
  for (const line of lines) {
    const bottom = line - reach;
    if (bottom - top >= shortest) spans.push({ top, bottom });
    top = line + reach;
  }
  return spans;
}

/**
 * Column borders are thin lines that run through every row, unlike text.
 * Returns the left table edge and the next five borders in pixels, or null
 * when the lines cannot be found (the caller then uses the usual layout).
 */
export function findColumns({ data, width }: Pixels, top: number, bottom: number): number[] | null {
  const light = (x: number, y: number) => { const i = (y * width + x) * 4; return data[i] + data[i + 1] + data[i + 2]; };
  const reach = Math.max(2, Math.round(width * 0.0013)), step = Math.max(1, Math.floor((bottom - top) / 400));
  const lines: number[] = [];
  let run: number[] = [];
  for (let x = reach; x < width - reach; x++) {
    let hits = 0, seen = 0;
    for (let y = top; y < bottom; y += step, seen++) {
      const v = light(x, y);
      if (v < light(x - reach, y) - 6 && v < light(x + reach, y) - 6) hits++;
    }
    if (hits / seen > 0.85) run.push(x);
    else if (run.length) {
      // A blurred border can show as two lines a few pixels apart.
      const x0 = run[run.length >> 1];
      if (!lines.length || x0 - lines.at(-1)! > width * 0.005) lines.push(x0);
      run = [];
    }
  }
  if (lines.length < 6) return null;
  const edges = lines.slice(0, 6);
  // Each column must be wider than the gap a stray line could leave.
  return edges.every((x, i) => !i || x - edges[i - 1] > width * 0.03) ? edges : null;
}

const WEEKDAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
// Tone and vowel marks are what OCR drops most often.
const skeleton = (s: string) => s.replace(/[^ก-ฮเ-ไ]/g, "");
function distance(a: string, b: string) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
export function matchDay(text: string): number | null {
  const read = skeleton(text);
  if (!read) return null;
  const scores = WEEKDAYS.map(day => distance(read, skeleton(day)) / skeleton(day).length);
  const best = Math.min(...scores);
  return best <= 0.4 && scores.filter(s => s === best).length === 1 ? scores.indexOf(best) : null;
}

const clock = (h: string, m: string) => `${h.padStart(2, "0")}:${m}`;
const flat = (s: string) => s.replace(/\s+/g, " ").trim();

/** One row may hold several meetings, one per line of the day/time cell. */
export function parseRow(cells: Cells): ImportedClass[] {
  const code = cells.code.replace(/\D/g, "");
  const course = {
    // Specks at the cell edge are read as stray quotes or dots.
    code, name: flat(cells.name).replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N})]+$/gu, "").slice(0, 240),
    section: /\d+/.exec(cells.section)?.[0].slice(0, 24) ?? "",
    room: flat(cells.room).slice(0, 160),
  };
  if (!code && !course.name) return [];
  const meetings = cells.time.split("\n").flatMap(line => {
    const time = TIME.exec(line);
    return time ? [{ ...course, day: matchDay(line.slice(0, time.index)), start: clock(time[1], time[2]), end: clock(time[3], time[4]) }] : [];
  });
  // Never drop a course silently: without a readable time it is still listed,
  // with empty times, so the student fills them in or unticks it.
  return meetings.length ? meetings : [{ ...course, day: matchDay(cells.time), start: "", end: "" }];
}

/** Fields of an imported class that do not look like a KMITL timetable entry. */
export function doubtful(c: ImportedClass): string[] {
  const minutes = (t: string) => /^([01]\d|2[0-3]):(00|15|30|45)$/.test(t);
  return [
    !c.name && "course name",
    !/^\d{8}$/.test(c.code) && "course code",
    !/^\d{1,4}$/.test(c.section) && "section",
    c.day === null && "weekday",
    !(minutes(c.start) && minutes(c.end) && c.start < c.end) && "time",
    !c.room && "classroom",
  ].filter((f): f is string => !!f);
}
