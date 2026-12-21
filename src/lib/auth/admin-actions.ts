"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { getManagedMemberRepository, getTimetableRepository } from "@/db";
import { ManagedMemberError } from "@/db/managed-member-repository";
import { requireAdmin, requireMember } from "./access";
import { memberGate } from "./domain";
import type { FormState } from "./actions";
import { timetableMessage, TimetableError, type TimetableResult } from "../timetable/model";

const profileFields = (form: FormData) => Object.fromEntries(
  ["displayName", "nickname", "thaiName", "department", "year"].map(key => [key, form.get(key)]),
);
function formError(error: unknown): FormState {
  if (error instanceof ZodError) return { error: error.issues[0]?.message ?? "Check the member details." };
  if (error instanceof ManagedMemberError) return { error: error.message };
  if (error instanceof Error && (error.cause as { constraint?: string })?.constraint === "members_manual_name")
    return { error: "A manual member with this display name and nickname already exists." };
  return { error: "Could not save the member. Try again." };
}
export async function createManualMember(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  let id: string;
  try {
    id = await getManagedMemberRepository().create(actor.id, {
      ...profileFields(form),
      status: form.get("status"),
      sharingConfirmed: form.get("sharingConfirmed") === "on",
    });
  } catch (error) { return formError(error); }
  revalidatePath("/", "layout");
  redirect(`/admin/access/${id}`);
}
export async function saveManagedProfile(id: string, _: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  try {
    await getManagedMemberRepository().saveProfile(actor.id, id, profileFields(form));
  } catch (error) { return formError(error); }
  revalidatePath("/", "layout");
  return { error: "", success: "Profile saved." };
}
export async function saveManagedAccess(id: string, _: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  try {
    await getManagedMemberRepository().saveAccess(actor.id, id, {
      status: form.get("status"),
      role: form.get("role"),
      deactivateConfirmed: form.get("deactivateConfirmed") === "on",
      sharingConfirmed: form.get("sharingConfirmed") === "on",
    });
  } catch (error) { return formError(error); }
  revalidatePath("/", "layout");
  return { error: "", success: "Account access saved." };
}
export async function addAdministrator(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  const id = form.get("memberId");
  if (typeof id !== "string" || !id) return { error: "Choose a member." };
  try {
    await getManagedMemberRepository().grantAdmin(actor.id, id);
  } catch (error) { return formError(error); }
  revalidatePath("/", "layout");
  return { error: "", success: "Administrator access added." };
}
export async function setAdminScheduleConsent(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireMember();
  const enabled = form.get("consent");
  if (actor.issuer === null || memberGate(actor) !== "allowed" || (enabled !== "yes" && enabled !== "no"))
    return { error: "This preference is unavailable." };
  try { await getManagedMemberRepository().setScheduleConsent(actor.id, enabled === "yes"); }
  catch { return { error: "Could not save the preference. Try again." }; }
  revalidatePath("/", "layout");
  return { error: "", success: enabled === "yes" ? "Administrator access enabled." : "Administrator access removed." };
}
async function changeManagedClass(id: string, input: unknown, remove: boolean): Promise<TimetableResult> {
  const actor = await requireAdmin();
  if (typeof id !== "string") return { error: "Choose a valid member." };
  try {
    const repo = getTimetableRepository();
    const snapshot = remove ? await repo.deleteEntry(actor.id, input, id) : await repo.saveEntry(actor.id, input, id);
    revalidatePath("/", "layout");
    return { error: "", snapshot };
  } catch (error) {
    if (error instanceof TimetableError && error.code === "access")
      return { error: "This member’s timetable is not available for administrator editing." };
    return { error: timetableMessage(error) };
  }
}
export async function saveManagedClass(id: string, input: unknown): Promise<TimetableResult> {
  return changeManagedClass(id, input, false);
}
export async function deleteManagedClass(id: string, input: unknown): Promise<TimetableResult> {
  return changeManagedClass(id, input, true);
}
