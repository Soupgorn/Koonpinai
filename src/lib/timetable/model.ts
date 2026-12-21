import { z } from "zod";
import type { ClassSession, Semester } from "../types";

const date = z.string().refine(v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, "Choose a valid date.");
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use a valid time.");
const optional = (max: number) => z.string().trim().max(max).default("");
const termFields = {
  name: z.string().trim().min(1, "Enter a semester name.").max(100),
  start: date, end: date,
};
const orderedDates = { path: ["end"], message: "End date must be on or after start date." };
export const termInput = z.object({ ...termFields, revision: z.number().int().min(0) }).strict().refine(v => v.start <= v.end, orderedDates);
export const openTermInput = z.object(termFields).strict().refine(v => v.start <= v.end, orderedDates);
const entryFields = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Enter a course name.").max(240),
  code: optional(64), section: optional(24), room: optional(160),
  day: z.number().int().min(0).max(6), start: clock, end: clock,
  /** Set for a one-off class on this date only; omitted for a weekly class. */
  date: date.optional(),
  revision: z.number().int().min(0),
  allowOverlap: z.boolean().default(false),
}).strict();
const weekdayOf = (v: string) => new Date(`${v}T12:00:00Z`).getUTCDay();
export const entryInput = entryFields
  .refine(v => v.start < v.end, { path: ["end"], message: "End time must be after start time. Split overnight classes into separate days." })
  .refine(v => !v.date || weekdayOf(v.date) === v.day, { path: ["date"], message: "Choose a date that falls on the selected weekday." });
export const deleteInput = z.object({ id: z.uuid(), revision: z.number().int().min(0) }).strict();
export const importInput = z.object({
  entries: z.array(entryFields.omit({ id: true, revision: true, allowOverlap: true, date: true }).refine(v => v.start < v.end, { path: ["end"], message: "End time must be after start time." })).min(1, "Choose at least one class.").max(60),
  revision: z.number().int().min(0),
  allowOverlap: z.boolean().default(false),
}).strict();
export type EntryInput = z.infer<typeof entryInput>;
export interface TimetableSnapshot {
  semester: Semester;
  sessions: ClassSession[];
  revision: number;
  /** Null until the student saves their first change. */
  updatedAt: string | null;
  /** True once an administrator has opened the semester; students cannot change its dates. */
  semesterFixed: boolean;
}
export type TimetableResult = { error: string; snapshot?: TimetableSnapshot };
export class TimetableError extends Error {
  constructor(readonly code: "access" | "conflict" | "overlap" | "duplicate" | "missing" | "limit" | "semester" | "termlocked" | "date") { super(code); }
}
type Timed = { day: number; start: string; end: string; date?: string | null };
/** A weekly class repeats every week; a one-off class only collides with the same date. */
export function conflicts(a: Timed, b: Timed) {
  return a.day === b.day && a.start < b.end && b.start < a.end && (!a.date || !b.date || a.date === b.date);
}
type Meeting = Timed & { name: string; code: string; section: string; room: string };
export function sameClass(a: Meeting, b: Meeting) {
  return (["name", "code", "section", "room", "day", "start", "end"] as const).every(k => a[k] === b[k]) && (a.date ?? null) === (b.date ?? null);
}
export function courseColor(code: string, name: string) {
  return Array.from(code || name).reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 0) % 6;
}
export function timetableMessage(error: unknown) {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Check the class details.";
  if (error instanceof TimetableError) return {
    access: "You can only manage your own timetable with current sharing acknowledgement. Suspended accounts cannot make changes.",
    conflict: "Your timetable changed in another tab. Reload before saving again.",
    overlap: "This class overlaps another class. Review the times and explicitly allow the overlap to save.",
    duplicate: "This exact class is already in your timetable.",
    missing: "The class or semester was not found. Reload your timetable.",
    limit: "A timetable can contain up to 200 classes.",
    semester: "Set your semester before adding classes.",
    termlocked: "Semester dates are set by an administrator.",
    date: "Choose a date inside the semester that has not passed.",
  }[error.code];
  return "Your timetable could not be saved. Check your connection and try again. If storage is not enabled yet, contact the administrator.";
}
