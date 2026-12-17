import type { Metadata } from "next";
import { AccessManagement } from "@/components/access-management";
import { MemberAccessForm } from "@/components/member-account";
import { isUiPreviewEnabled } from "@/lib/preview";
import { requireAdmin } from "@/lib/auth/access";
import { getMemberRepository } from "@/db";
import { AdminShell } from "@/components/semester-admin";
export const metadata: Metadata = { title: "Account access" };
export default async function Page() {
  if (isUiPreviewEnabled()) return <AccessManagement />;
  const actor = await requireAdmin(),
    members = await getMemberRepository().list();
  return (
    <AdminShell current="/admin/access" title="Access management">
      <section aria-label="Account access" className="access-list">
        {members.map((m) => (
          <MemberAccessForm
            key={m.id}
            member={{
              id: m.id,
              nickname: m.nickname,
              displayName: m.displayName,
              status: m.status,
              role: m.role,
            }}
            self={m.id === actor.id}
          />
        ))}
        {!members.length && (
          <div className="empty-state">
            <h3>No member accounts yet.</h3>
          </div>
        )}
      </section>
    </AdminShell>
  );
}
