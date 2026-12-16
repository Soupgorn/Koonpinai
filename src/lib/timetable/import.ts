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
  const rows: Record<(typeof CELL_NAMES)[number], Box>[] = [];
  for (let i = 0; i + 1 < borders.length; i++) {
    const top = borders[i].end + 2, bottom = borders[i + 1].start - 2;
    if (bottom - top < height * 0.025 || bottom - top > height * 0.2) continue;
    rows.push(Object.fromEntries(CELL_NAMES.map((name, column) => {
      const left = Math.round(EDGES[column] * width) + 8;
      return [name, { left, top, width: Math.round(EDGES[column + 1] * width) - 8 - left, height: bottom - top }];
    })) as Record<(typeof CELL_NAMES)[number], Box>);
  }
  return rows;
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
    code, name: flat(cells.name).slice(0, 240),
    section: /\d+/.exec(cells.section)?.[0].slice(0, 24) ?? "",
    room: flat(cells.room).slice(0, 160),
  };
  if (!code && !course.name) return [];
  return cells.time.split("\n").flatMap(line => {
    const time = /(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})/.exec(line);
    return time ? [{ ...course, day: matchDay(line.slice(0, time.index)), start: clock(time[1], time[2]), end: clock(time[3], time[4]) }] : [];
  });
}
