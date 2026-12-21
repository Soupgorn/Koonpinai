import { requireAdmin } from "@/lib/auth/access";
import { isUiPreviewEnabled } from "@/lib/preview";
import "./admin-v4.css";
export const dynamic = "force-dynamic";
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isUiPreviewEnabled()) await requireAdmin();
  return children;
}
