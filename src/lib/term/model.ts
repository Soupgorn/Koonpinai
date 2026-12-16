import { z } from "zod";

export interface DetectedTerm { key: string; name: string; start: string; end: string }
export interface ActiveTerm extends DetectedTerm { revision: number }
export type TermNumber = 1 | 2 | 3;

export const termKey = (yearBE: number, number: TermNumber) => `${yearBE}/${number}`;
export const termName = (yearBE: number, number: TermNumber) => `Semester ${number} / ${yearBE}`;

export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const date = z.string().refine(isDate, "Choose a valid date.");
const ordered = (v: { start: string; end: string }) => v.start <= v.end;
const orderError = { path: ["end"], message: "End date must be on or after start date." };
const revision = z.number().int().min(0);

export const termInput = z.object({
  year: z.number().int().min(2500).max(2700),
  number: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  start: date, end: date, expectedRevision: revision,
}).strict().refine(ordered, orderError);
export const editInput = z.object({
  name: z.string().trim().min(1, "Enter a semester name.").max(100),
  start: date, end: date, expectedRevision: revision,
  year: z.number().int().min(2500).max(2700).optional(),
  number: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
}).strict().refine(ordered, orderError)
  .refine(v => (v.year === undefined) === (v.number === undefined), { path: ["number"], message: "Choose both year and term." });

/** Terms the admin could start next. With no active term: any not yet ended. */
export function pendingTerms(detected: DetectedTerm[], active: ActiveTerm | null, today: string) {
  return detected.filter(t => t.end >= today && (!active || (t.key !== active.key && t.start > active.start)));
}

export const bangkokDate = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(now);
export const termStillRunning = (active: ActiveTerm, now: Date) => bangkokDate(now) <= active.end;

/** Prefill for manual entry. A new academic year starts around June. */
export function suggestedTerm(active: ActiveTerm | null, today: string): { year: number; number: TermNumber } {
  if (active) {
    const [year, number] = active.key.split("/").map(Number);
    return number === 3 ? { year: year + 1, number: 1 } : { year, number: (number + 1) as TermNumber };
  }
  const year = Number(today.slice(0, 4)) + 543, month = Number(today.slice(5, 7));
  if (month >= 6) return { year, number: 1 };
  return { year: year - 1, number: month >= 4 ? 3 : 2 };
}
