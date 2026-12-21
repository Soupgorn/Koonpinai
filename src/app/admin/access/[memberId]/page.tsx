import Link from "next/link";
import { notFound } from "next/navigation";
import { getMemberRepository, getTimetableRepository } from "@/db";
import { projectStudent } from "@/db/timetable-repository";
import { AdminShell } from "@/components/semester-admin";
import { ManagedAccessForm, ManagedProfileForm } from "@/components/managed-member-forms";
import { MyTimetable } from "@/components/my-timetable";
import { requireAdmin } from "@/lib/auth/access";
import { POLICY_VERSION } from "@/lib/auth/domain";
import { adminTimetableAllowed, memberIdInput } from "@/lib/auth/managed-member";

export const metadata = { title: "Member details" };

export default async function Page({ params }: { params: Promise<{ memberId: string }> }) {
  const actor = await requireAdmin();
  const parsed = memberIdInput.safeParse((await params).memberId);
  if (!parsed.success) notFound();
  const member = await getMemberRepository().find(parsed.data);
  if (!member) notFound();
  const { id, displayName, nickname, thaiName, department, year, role, status } = member;
  const view = { id, displayName, nickname, thaiName, department, year, role, status,
    manual: member.issuer === null, policyCurrent: member.policyVersion === POLICY_VERSION };
  const allowed = adminTimetableAllowed(member);
  const timetable = allowed ? await getTimetableRepository().getManaged(actor.id, id) : null;

  return <AdminShell current="/admin/access" title="Member details" description={displayName}>
    <Link className="quiet-link" href="/admin/access">All members</Link>
    <ManagedProfileForm member={view} />
    <ManagedAccessForm key={id} member={view} self={actor.id === id} />
    <section aria-labelledby="managed-timetable-title">
      <h2 id="managed-timetable-title">Timetable</h2>
      {allowed ? <MyTimetable friend={projectStudent(member, timetable)} sample={false} managed />
        : <p>{status === "suspended" ? "Reactivate this member to manage their timetable." : "This member has not granted administrator timetable access."}</p>}
    </section>
  </AdminShell>;
}
