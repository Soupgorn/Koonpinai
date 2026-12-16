"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "../auth/access";
import { getSemesterRepository } from "@/db";
import type { FormState } from "../auth/actions";
import { getTermSource } from "../term/source";
import { semesterMessage } from "./model";

export async function openSemester(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  if (form.get("confirmed") !== "on") return { error: "Confirm that every timetable and class will be deleted." };
  try {
    await getSemesterRepository().openTerm(actor.id, { name: form.get("name"), start: form.get("start"), end: form.get("end") });
  } catch (error) { return { error: semesterMessage(error) }; }
  revalidatePath("/", "layout");
  return { error: "", success: "Semester opened. Everyone adds classes again." };
}
export async function editSemester(_previous: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  try {
    await getSemesterRepository().editTerm(actor.id, { name: form.get("name"), start: form.get("start"), end: form.get("end") });
  } catch (error) { return { error: semesterMessage(error) }; }
  revalidatePath("/", "layout");
  return { error: "", success: "Semester updated. Nothing was deleted." };
}
export async function checkSemesterSource(): Promise<FormState> {
  await requireAdmin();
  const { error } = await getTermSource().refresh();
  revalidatePath("/admin/semester");
  return error ? { error: "Couldn’t read the KMITL OIA page." } : { error: "", success: "Checked the KMITL OIA page." };
}
