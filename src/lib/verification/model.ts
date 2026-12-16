import { z } from "zod";
import { openTermInput } from "../timetable/model";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use a valid time.");
const submittedClass = z.object({
  name: z.string().trim().min(1, "Enter a course name.").max(240),
  code: z.string().trim().max(64), section: z.string().trim().max(24), room: z.string().trim().max(160),
  day: z.number().int().min(0).max(6), start: clock, end: clock,
  /** Reported by the browser: differs from what was read. The reviewer still checks the file. */
  edited: z.boolean(),
}).strict().refine(v => v.start < v.end, { path: ["end"], message: "End time must be after start time." });
export const submissionInput = z.object({
  entries: z.array(submittedClass).min(1, "Choose at least one class.").max(60),
  removed: z.number().int().min(0).max(200),
}).strict();
export type SubmittedClasses = z.infer<typeof submissionInput>;
export { openTermInput };
export const decisionInput = z.object({
  memberId: z.uuid(),
  submittedAt: z.iso.datetime(),
  approve: z.boolean(),
  reason: z.string().trim().max(300).default(""),
}).strict().refine(v => v.approve || v.reason, { path: ["reason"], message: "Say why the student needs to upload again." });
export class VerificationError extends Error {
  constructor(readonly code: "access" | "closed" | "waiting" | "done" | "file" | "stale") { super(code); }
}
export function verificationMessage(error: unknown) {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Check the details.";
  if (error instanceof VerificationError) return {
    access: "Your account cannot do this.",
    closed: "No semester is open for review yet.",
    waiting: "Your timetable is already waiting for review.",
    done: "Your timetable for this semester is already approved.",
    file: "Choose a PDF file up to 5 MB.",
    stale: "This submission changed. Reload the page and review it again.",
  }[error.code];
  return "The request could not be completed. Please try again.";
}
