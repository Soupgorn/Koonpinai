export { openTermInput } from "../timetable/model";

export class SemesterError extends Error {
  constructor(readonly code: "access" | "closed") { super(code); }
}
export function semesterMessage(error: unknown) {
  if (error instanceof SemesterError) return {
    access: "Your account cannot do this.",
    closed: "No semester is open yet.",
  }[error.code];
  return "Some details could not be saved. Check them and try again.";
}
