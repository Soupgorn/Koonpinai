import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TimetableVerify } from "@/components/timetable-verify";
import { isUiPreviewEnabled } from "@/lib/preview";
import { requireTimetableMember } from "@/lib/auth/access";
import { getVerificationRepository } from "@/db";

export const metadata: Metadata = { title: "Verify timetable" };
export const dynamic = "force-dynamic";
export default async function Page() {
  if (isUiPreviewEnabled()) redirect("/my-timetable");
  const member = await requireTimetableMember();
  const { term, state, reason } = await getVerificationRepository().status(member.id);
  if (state === "off" || state === "approved") redirect(member.status === "approved" ? "/my-timetable" : "/pending-approval");
  if (state === "pending" && member.status !== "approved") redirect("/pending-approval");
  return <main id="main" className="onboard-single">
    <h1>Verify your timetable</h1>
    <p>{term!.name}</p>
    {state === "pending" ? <>
      <p role="status">Your timetable is waiting for review. It stays hidden from others until approved.</p>
      <Link className="quiet-link" href="/">Back to friends</Link>
    </> : <>
      {state === "rejected" && <p className="form-error" role="alert">Upload again: {reason}</p>}
      <p className="help">The PDF, including your name and student ID, is uploaded for an administrator to check and deleted once they decide. Submitting replaces your current classes.</p>
      <TimetableVerify />
    </>}
  </main>;
}
