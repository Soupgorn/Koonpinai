import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin-dashboard";
import { TermPanel } from "@/components/term-panel";
import { getTermRepository } from "@/db";
import { getFriends } from "@/lib/friends-repository";
import { requireAdmin } from "@/lib/auth/access";
import { isUiPreviewEnabled } from "@/lib/preview";
import { semester } from "@/lib/data";
import { bangkokDate } from "@/lib/term/model";
import { checkTermsNow, editActiveTerm, previewNewTerm, startNewTerm } from "@/lib/term/actions";
export const metadata: Metadata = { title: "Admin" };

async function termPanel() {
  const today = bangkokDate(new Date());
  if (isUiPreviewEnabled())
    return <TermPanel sample today={today} active={{ ...semester, key: "2569/1", revision: 1 }} impact={{ members: 0, classes: 0 }} source={{ terms: [], attemptedAt: null, succeededAt: null, error: null }} />;
  const admin = await requireAdmin();
  try {
    const terms = getTermRepository();
    const [active, source, impact] = await Promise.all([terms.getActive(), terms.getSource(), terms.rolloverImpact(admin.id)]);
    return <TermPanel today={today} active={active} source={source} impact={impact} actions={{ check: checkTermsNow, preview: previewNewTerm, start: startNewTerm, edit: editActiveTerm }} />;
  } catch {
    return <p className="form-error" role="status">Semester settings are unavailable. Check that the database migration has been applied.</p>;
  }
}

export default async function AdminPage() {
  return (
    <AdminDashboard
      initialFriends={await getFriends()}
      sample={isUiPreviewEnabled()}
      term={await termPanel()}
    />
  );
}
