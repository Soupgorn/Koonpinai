import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminShell, EditSemesterForm, OpenSemesterForm, SemesterSource } from "@/components/semester-admin";
import { requireAdmin } from "@/lib/auth/access";
import { isUiPreviewEnabled } from "@/lib/preview";
import { getSemesterRepository } from "@/db";
import { bangkokDate, nextTerm } from "@/lib/term/model";
import { getTermSource } from "@/lib/term/source";

export const metadata: Metadata = { title: "Semester" };
export default async function Page() {
  if (isUiPreviewEnabled()) redirect("/admin");
  const actor = await requireAdmin();
  const { term, stored } = await getSemesterRepository().overview(actor.id);
  const source = await getTermSource().status();
  const today = bangkokDate(new Date());
  const suggestion = nextTerm(source.terms, term, today);
  return (
    <AdminShell
      current="/admin/semester"
      title="Semester"
      description={term ? `${term.name} · ${term.start} to ${term.end}` : "No semester is open yet. Students can add classes once one is opened."}
    >
      <div className="admin-stack">
        <SemesterSource sourceError={source.error} checkedAt={source.succeededAt} />
        {term && <EditSemesterForm key={`${term.name}|${term.start}|${term.end}`} term={term} />}
        <OpenSemesterForm key={suggestion?.name ?? "manual"} suggestion={suggestion} stored={stored} running={!!term && term.end >= today} />
      </div>
    </AdminShell>
  );
}
