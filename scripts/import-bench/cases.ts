// Seeded fake timetables for the OCR benchmark. Every name, code and room is
// invented; the trait quotas are assigned by case index so each unusual table
// is always covered, and everything else is random but reproducible.

import type { ImportedClass } from "../../src/lib/timetable/import";

export interface BenchMeeting { day: number; start: string; end: string } // day 0=Sunday … 6=Saturday, "HH:MM"
export interface BenchRow {
  code: string; name: string; section: string; kind: "ทฤษฎี" | "ปฏิบัติ";
  meetings: BenchMeeting[]; room: string; instructors: string[];
}
export interface BenchCase { id: string; layout: "new" | "old"; dpr: 1 | 1.383 | 2; jpegQuality: number; rows: BenchRow[] }

export const WEEKDAY_NAMES: readonly string[] = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

const NAMES = [
  "DIFFERENTIAL EQUATIONS", "WEB PROGRAMMING", "DATABASE SYSTEMS", "COMPUTER ARCHITECTURE AND ORGANIZATION",
  "APPLICATION SOFTWARE FOR BUSINESS", "GENERAL PHYSICS LABORATORY 2", "DATA STRUCTURES", "LINEAR ALGEBRA",
  "PROBABILITY AND STATISTICS", "ENGLISH FOR COMMUNICATION", "OPERATING SYSTEMS", "CALCULUS II",
];
// Names long enough to wrap onto two lines inside the name column.
const LONG_NAMES = [
  "INTRODUCTION TO OBJECT ORIENTED PROGRAMMING AND SOFTWARE ENGINEERING",
  "NUMERICAL METHODS FOR ENGINEERING AND SCIENTIFIC COMPUTATION WITH PYTHON",
  "PRINCIPLES OF COMPUTER NETWORKS AND DATA COMMUNICATION LABORATORY",
  "ADVANCED TOPICS IN ARTIFICIAL INTELLIGENCE AND MACHINE LEARNING SYSTEMS",
];
const ROOMS = [
  "ECC-610 ปฏิบัติการ-2", "HM-301 HM", "808 (ECC) ปฏิบัติการ-2", "ประชุม-2 อาคาร 12 ชั้น",
  "Lab Phys. พระเทพฯ", "D-511 พระเทพฯ-D", "ECC-609", "-",
];
const TITLES = ["รศ. ดร.", "ผศ.", "อ.", "นาย", "นางสาว"];
const FIRST = ["ปิยะพงษ์", "กานต์ธิดา", "วรัญญา", "ธนพล", "ศิริพร", "ณัฐวุฒิ", "สุพัตรา", "อัครเดช"];
const LAST = ["ใจดีมาก", "ทดสอบดี", "รักเรียน", "สมมุติ", "ตัวอย่างศรี", "ปลอมไทย"];
const DPRS = [1, 1.383, 2] as const;

/** Small seeded PRNG (mulberry32): the same seed always gives the same cases. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function makeCases(count = 100, seed = 2569): BenchCase[] {
  const rand = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
  const meeting = (): BenchMeeting => {
    // Starts on a quarter hour between 08:00 and 19:00, lasting 1–3 hours, ending by 21:00.
    const start = 480 + 15 * int(0, 44);
    const end = Math.min(start + 15 * int(4, 12), 21 * 60);
    return { day: int(0, 6), start: clock(start), end: clock(end) };
  };
  const instructor = () => `${pick(TITLES)} ${pick(FIRST)} ${pick(LAST)}`;

  return Array.from({ length: count }, (_, i) => {
    // Quotas by index: squeezed (i < 35), old layout (i % 4 = 3), two meetings (i % 4 = 1),
    // dash room (i % 4 = 2), long names (i % 3 = 0), dpr cycled, low JPEG quality (i % 7 = 0).
    const layout = i % 4 === 3 ? "old" : "new";
    const rowCount = int(1, 15);
    const squeezedRow = i < 35 ? int(0, rowCount - 1) : -1;
    const rows: BenchRow[] = Array.from({ length: rowCount }, (_r, r) => {
      const trait0 = r === 0;
      const dash = (trait0 && i % 4 === 2) || rand() < 0.08;
      const meetings = trait0 && i % 4 === 1 ? [meeting(), meeting()] : [meeting()];
      if (trait0 && i % 4 === 1) meetings[1].day = meetings[0].day; // two meetings on one day, as on real timetables
      return {
        code: String(10_000_000 + int(0, 89_999_999)),
        name: trait0 && i % 3 === 0 ? pick(LONG_NAMES) : pick(NAMES),
        section: String(int(1, 9999)),
        kind: rand() < 0.5 ? "ทฤษฎี" : "ปฏิบัติ",
        meetings,
        room: dash ? "-" : pick(ROOMS.filter(room => room !== "-")),
        instructors: Array.from({ length: r === squeezedRow ? int(10, 45) : int(1, 3) }, instructor),
      };
    });
    return {
      id: `case-${String(i + 1).padStart(3, "0")}`,
      layout,
      dpr: DPRS[i % 3],
      jpegQuality: i % 7 === 0 ? int(55, 60) : int(61, 95),
      rows,
    };
  });
}

/** The classes a perfect reader would return: one per meeting, rows in order, dash rooms empty. */
export function expected(c: BenchCase): ImportedClass[] {
  return c.rows.flatMap(row => row.meetings.map(m => ({
    code: row.code, name: row.name, section: row.section, room: row.room === "-" ? "" : row.room,
    day: m.day, start: m.start, end: m.end,
  })));
}
