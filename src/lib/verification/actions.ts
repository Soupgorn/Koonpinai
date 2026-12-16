"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireMember } from "../auth/access";
import { getVerificationRepository } from "@/db";
import type { FormState } from "../auth/actions";
import { getTermSource } from "../term/source";
import { MAX_PDF_BYTES, VerificationError, verificationMessage } from "./model";

/** Resolves to an error message, or an empty string once submitted. */
export async function submitTimetable(form: FormData): Promise<string> {
  const actor = await requireMember();
  try {
    const file = form.get("file"), classes = form.get("classes");
    if (!(file instanceof File) || !file.size || file.size > MAX_PDF_BYTES || typeof classes !== "string") throw new VerificationError("file");
    await getVerificationRepository().submit(actor.id, Buffer.from(await file.arrayBuffer()), JSON.parse(classes));
  } catch (error) { return verificationMessage(error); }
  revalidatePath("/", "layout");
  return "";
}
export async function openSemester(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  if (form.get("confirmed") !== "on") return { error: "Confirm that everyone must upload again." };
  try {
    await getVerificationRepository().openTerm(actor.id, { name: form.get("name"), start: form.get("start"), end: form.get("end") });
  } catch (error) { return { error: verificationMessage(error) }; }
  revalidatePath("/", "layout");
  return { error: "", success: "Semester opened." };
}
export async function editSemester(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  try {
    await getVerificationRepository().editTerm(actor.id, { name: form.get("name"), start: form.get("start"), end: form.get("end") });
  } catch (error) { return { error: verificationMessage(error) }; }
  revalidatePath("/", "layout");
  return { error: "", success: "Semester updated. Nothing was deleted." };
}
export async function checkSemesterSource(): Promise<FormState> {
  await requireAdmin();
  const { error } = await getTermSource().refresh();
  revalidatePath("/admin/verification");
  return error ? { error: "Couldn’t read the KMITL OIA page." } : { error: "", success: "Checked the KMITL OIA page." };
}
export async function decideSubmission(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  try {
    await getVerificationRepository().decide(actor.id, {
      memberId: form.get("memberId"), submittedAt: form.get("submittedAt"),
      approve: form.get("decision") === "approve", reason: form.get("reason") ?? "",
    });
  } catch (error) { return { error: verificationMessage(error) }; }
  revalidatePath("/", "layout");
  return { error: "", success: "Decision saved and the file deleted." };
}
