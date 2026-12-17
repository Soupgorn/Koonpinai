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
 * Thai and digits only, so it is read by the Thai model alone; every other cell
 * is read by both, keeping a confident Latin-model word in place of the mixed
 * model's word at the same position.
 */
export async function readCell(name: (typeof CELL_NAMES)[number], read: (model: Model) => Promise<OcrRead>): Promise<string> {
  if (name === "time") return (await read("thai")).text;
  const mixed = await read("mixed"), latin = await read("latin");
  return preferLatin(mixed, latin.words);
}

const LATIN = /^[\x21-\x7e]+$/;
export function preferLatin(mixed: OcrRead, latin: OcrWord[]): string {
  let text = mixed.text;
  for (const word of mixed.words) {
    const area = (b: OcrWord["bbox"]) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
    const overlap = (a: OcrWord["bbox"], b: OcrWord["bbox"]) =>
      area({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
    const match = latin.find(l => overlap(l.bbox, word.bbox) > 0.6 * Math.max(area(l.bbox), area(word.bbox)));
    if (match && match.confidence >= 80 && LATIN.test(match.text) && LATIN.test(word.text) && match.text !== word.text)
      text = text.replace(word.text, match.text);
  }
  return text;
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

// Column edges of the list table, as fractions of the page width.
const EDGES = [70, 255, 961, 1117, 1467, 1808].map(x => x / 2295);
const HEADER_TOP = 296 / 1624;

/** Cell rectangles for every course row; empty when the page is not the list table. */
export function findCells({ data, width, height }: Pixels): Record<(typeof CELL_NAMES)[number], Box>[] {
  // The strip left of the course code holds no text, so only row borders tint it.
  const from = Math.round(EDGES[0] * width) + 4, to = from + Math.round(width * 0.004);
  const borders: { start: number; end: number }[] = [];
  let start = -1;
  for (let y = Math.round(HEADER_TOP * height) - 6; y < height; y++) {
    let blue = 0;
    for (let x = from; x < to; x++) blue += data[(y * width + x) * 4 + 2];
    const tinted = blue / (to - from) < 244;
    if (tinted && start < 0) start = y;
    if (!tinted && start >= 0) { borders.push({ start, end: y }); start = -1; }
  }
  // Rows are the gaps between tinted runs; the first run is the whole header band.
  let spans: { top: number; bottom: number }[] = [];
  for (let i = 0; i + 1 < borders.length; i++) {
    const top = borders[i].end + 2, bottom = borders[i + 1].start - 2;
    if (bottom - top < height * 0.025 || bottom - top > height * 0.2) continue;
    spans.push({ top, bottom });
  }
  if (!spans.length) return [];
  // In a small or heavily compressed picture the thin row borders fade in
  // that narrow strip, merging two courses into one row. Lines across the
  // whole table survive, so prefer them when they give at least as many rows.
  const lined = rowsBetweenLines({ data, width, height }, borders[0].end);
  if (lined.length >= spans.length) spans = lined;
  // KMITL has changed the column widths between semesters, so measure them.
  const edges = findColumns({ data, width, height }, spans[0].top, spans.at(-1)!.bottom)
    ?? EDGES.map(x => Math.round(x * width));
  return spans.map(({ top, bottom }) => Object.fromEntries(CELL_NAMES.map((name, column) => {
    const left = edges[column] + 8;
    return [name, { left, top, width: edges[column + 1] - 8 - left, height: bottom - top }];
  })) as Record<(typeof CELL_NAMES)[number], Box>);
}

/** Row spans between horizontal lines that cross the whole table, below the header band. */
function rowsBetweenLines({ data, width, height }: Pixels, headerEnd: number): { top: number; bottom: number }[] {
  const light = (x: number, y: number) => { const i = (y * width + x) * 4; return data[i] + data[i + 1] + data[i + 2]; };
  const reach = Math.max(2, Math.round(height * 0.0018)), from = Math.round(width * 0.04), to = Math.round(width * 0.95);
  const lines: number[] = [];
  for (let y = headerEnd + Math.round(height * 0.01); y < height - reach; y++) {
    let hits = 0, seen = 0;
    for (let x = from; x < to; x += 2, seen++) {
      const v = light(x, y);
      if (v < light(x, y - reach) - 6 && v < light(x, y + reach) - 6) hits++;
    }
    if (hits / seen < 0.9) continue;
    // One border can show as a few adjacent lines; keep the first.
    if (!lines.length || y - lines.at(-1)! > height * 0.01) lines.push(y);
  }
  const spans: { top: number; bottom: number }[] = [];
  let top = headerEnd + 2;
  for (const line of lines) {
    const bottom = line - reach;
    if (bottom - top >= height * 0.025 && bottom - top <= height * 0.2) spans.push({ top, bottom });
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
    const time = /(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})/.exec(line);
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
