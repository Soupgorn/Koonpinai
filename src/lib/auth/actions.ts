"use server";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signIn, signOut } from "@/auth";
import { getMemberRepository } from "@/db";
import { requireMember } from "./access";
import { readAuthSettings } from "./settings";
import { POLICY_VERSION, profileInput, studyYear } from "./domain";
export async function signInWithKmitl() {
  if (!readAuthSettings()) redirect("/login?error=Configuration");
  try {
    await signIn("keycloak", { redirectTo: "/" });
  } catch (error) {
    if (error instanceof AuthError) redirect("/login?error=SignInFailed");
    throw error;
  }
}
export async function localSignOut() {
  revalidatePath("/", "layout");
  await signOut({ redirectTo: "/login?signedOut=local" });
}
export type FormState = { error: string; success?: string };
export async function saveMemberProfile(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const member = await requireMember();
  const parsed = profileInput.safeParse(
    Object.fromEntries(
      ["nickname", "thaiName", "department", "year"].map((k) => [k, form.get(k) ?? ""]),
    ),
  );
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await getMemberRepository().saveProfile(member.id, parsed.data);
  } catch {
    return { error: "Your profile could not be saved. Try again." };
  }
  revalidatePath("/", "layout");
  if (form.get("onboarding") === "true") redirect("/onboarding/policy");
  return { error: "", success: "Your profile has been saved." };
}
export async function saveStudyYear(year: number): Promise<FormState> {
  const member = await requireMember();
  const parsed = studyYear.safeParse(year);
  if (!parsed.success) return { error: "Choose your year." };
  try {
    await getMemberRepository().saveYear(member.id, parsed.data);
  } catch {
    return { error: "Your year could not be saved. Try again." };
  }
  revalidatePath("/", "layout");
  return { error: "", success: "Year saved." };
}
export async function acknowledgeSharingPolicy(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const member = await requireMember();
  if (!member.profileCompletedAt) redirect("/onboarding");
  if (
    form.get("acknowledged") !== "on" ||
    form.get("version") !== POLICY_VERSION
  )
    return {
      error:
        "Read and acknowledge the current sharing policy before continuing.",
    };
  try {
    await getMemberRepository().acknowledgePolicy(member.id, POLICY_VERSION);
  } catch {
    return { error: "Your acknowledgement could not be saved. Try again." };
  }
  revalidatePath("/", "layout");
  redirect("/");
}
