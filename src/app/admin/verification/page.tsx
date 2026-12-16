import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminNav, EditSemesterForm, OpenSemesterForm, SemesterSource, SubmissionCard } from "@/components/verification-admin";
import { requireAdmin } from "@/lib/auth/access";
import { isUiPreviewEnabled } from "@/lib/preview";
import { getVerificationRepository } from "@/db";
import { bangkokDate, nextTerm } from "@/lib/term/model";
import { getTermSource } from "@/lib/term/source";

export const metadata: Metadata = { title: "Timetable review" };
export default async function Page() {
  if (isUiPreviewEnabled()) redirect("/admin");
  const actor = await requireAdmin();
  const { term, pending, stored } = await getVerificationRepository().review(actor.id);
  const source = await getTermSource().status();
  const today = bangkokDate(new Date());
  const suggestion = nextTerm(source.terms, term, today);
  return <main id="main" className="main-container">
    <div className="page-heading"><div><h1>Timetable review</h1><p>{term ? `${term.name} · ${term.start} to ${term.end}` : "No semester is open. Students are not asked to upload."}</p></div></div>
    <AdminNav current="/admin/verification" />
    {!pending.length && <p className="help">Nothing is waiting for review.</p>}
    {pending.map(s => <SubmissionCard key={s.memberId + s.submittedAt} submission={s} />)}
    <SemesterSource sourceError={source.error} checkedAt={source.succeededAt} />
    {term && <EditSemesterForm key={`${term.name}|${term.start}|${term.end}`} term={term} />}
    <OpenSemesterForm key={suggestion?.name ?? "manual"} suggestion={suggestion} stored={stored} running={!!term && term.end >= today} />
  </main>;
}
