"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "../auth/access";
import { getTermRepository } from "@/db";
import { TimetableError } from "../timetable/model";
import { syncTerms } from "./sync";

export type TermActionResult = { error: string };

function message(error: unknown) {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Check the semester details.";
  if (error instanceof TimetableError && error.code === "conflict") return "The semester changed, or this one isn’t newer than the current one. Reload and check again.";
  return "The semester could not be saved. Try again.";
}
async function write(work: (actorId: string) => Promise<unknown>): Promise<TermActionResult> {
  const actor = await requireAdmin();
  try {
    await work(actor.id);
    revalidatePath("/", "layout");
    return { error: "" };
  } catch (e) { return { error: message(e) }; }
}
export async function startNewTerm(input: unknown) {
  return write(id => getTermRepository().startTerm(id, input));
}
export async function editActiveTerm(input: unknown) {
  return write(id => getTermRepository().editTerm(id, input));
}
export async function previewNewTerm() {
  const actor = await requireAdmin();
  return getTermRepository().rolloverImpact(actor.id);
}
export async function checkTermsNow(): Promise<TermActionResult> {
  await requireAdmin();
  try {
    const result = await syncTerms({ fetch, repo: getTermRepository() });
    revalidatePath("/admin");
    return { error: result.ok ? "" : "Couldn’t read the OIA page." };
  } catch { return { error: "Couldn’t save the result. Try again." }; }
}
