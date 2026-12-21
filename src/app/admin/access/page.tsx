import type { Metadata } from "next";
import Link from "next/link";
import { AccessManagement } from "@/components/access-management";
import { CreateManualMemberForm } from "@/components/managed-member-forms";
import { isUiPreviewEnabled } from "@/lib/preview";
import { requireAdmin } from "@/lib/auth/access";
import { getMemberRepository } from "@/db";
import { AdminShell } from "@/components/semester-admin";
export const metadata: Metadata = { title: "Account access" };
export default async function Page() {
  if (isUiPreviewEnabled()) return <AccessManagement />;
  await requireAdmin();
  const members = await getMemberRepository().list();
  return (
    <AdminShell current="/admin/access" title="Access management">
      <section aria-label="Members" className="access-list">
        {members.map(m => (
          <Link href={`/admin/access/${m.id}`} key={m.id} className="access-row">
            <span className="avatar" aria-hidden="true">{(m.nickname || m.displayName)[0]}</span>
            <div><strong>{m.nickname || m.displayName}</strong><p>{m.issuer === null ? "Manual" : "KMITL"} · {m.role}</p></div>
            <span>{m.status === "suspended" ? "Deactivated" : m.status === "approved" ? "Active" : "Pending"}</span>
          </Link>
        ))}
        {!members.length && <div className="empty-state"><h3>No member accounts yet.</h3></div>}
      </section>
      <CreateManualMemberForm />
    </AdminShell>
  );
}
