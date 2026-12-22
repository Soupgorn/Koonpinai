import type { Metadata } from "next";
import { AccessManagement } from "@/components/access-management";
import { CreateManualMemberForm } from "@/components/managed-member-forms";
import { isUiPreviewEnabled } from "@/lib/preview";
import { requireAdmin } from "@/lib/auth/access";
import { getMemberRepository } from "@/db";
import { AdminShell } from "@/components/semester-admin";
import { AddAdminDialog } from "@/components/add-admin-dialog";
import { byYear } from "@/lib/year";
import { memberGate } from "@/lib/auth/domain";
import { AdminMemberList } from "@/components/admin-member-list";
export const metadata: Metadata = { title: "Account access" };
export default async function Page() {
  if (isUiPreviewEnabled()) return <AccessManagement />;
  await requireAdmin();
  const members = (await getMemberRepository().list()).sort(byYear);
  return (
    <AdminShell current="/admin/access" title="Access management" actions={<AddAdminDialog candidates={members.filter(m => m.issuer !== null && m.role === "member" && memberGate(m) === "allowed").map(m => ({ id: m.id, name: m.displayName, nickname: m.nickname, year: m.year }))} />}>
      <AdminMemberList members={members.map(m => ({ id: m.id, name: m.nickname || m.displayName, year: m.year, manual: m.issuer === null, role: m.role, status: m.status }))} />
      <section className="admin-section" aria-labelledby="manual-member-heading">
        <div className="section-heading"><h2 id="manual-member-heading">Manual member</h2><p>Profiles created here do not receive sign-in access.</p></div>
        <CreateManualMemberForm />
      </section>
    </AdminShell>
  );
}
