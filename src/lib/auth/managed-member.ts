import { z } from "zod";
import { memberGate, profileInput, type Member } from "./domain";

export const memberIdInput = z.uuid();
export const managedProfileInput = profileInput.extend({
  displayName: z.string().trim().min(1, "Enter a display name.").max(160),
}).strict();
export const manualMemberInput = managedProfileInput.extend({
  status: z.enum(["pending", "approved"]),
  sharingConfirmed: z.boolean(),
}).refine(input => input.status !== "approved" || input.sharingConfirmed, {
  message: "Confirm sharing consent before activating a manual member.",
});
export const managedAccessInput = z.object({
  status: z.enum(["approved", "pending", "suspended"]),
  role: z.enum(["member", "admin"]),
  deactivateConfirmed: z.boolean(),
  sharingConfirmed: z.boolean(),
}).strict().refine(input => input.status !== "suspended" || input.deactivateConfirmed, {
  message: "Confirm deactivation before saving.",
});
export const adminAllowed = (member: Member) =>
  member.issuer !== null && member.role === "admin" && memberGate(member) === "allowed";
export const adminTimetableAllowed = (target: Pick<Member, "status" | "issuer" | "adminScheduleOptInAt">) =>
  target.status !== "suspended" && (target.issuer === null || Boolean(target.adminScheduleOptInAt));
