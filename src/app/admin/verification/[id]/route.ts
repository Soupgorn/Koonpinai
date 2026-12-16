import { z } from "zod";
import { requireAdmin } from "@/lib/auth/access";
import { isUiPreviewEnabled } from "@/lib/preview";
import { getVerificationRepository } from "@/db";

export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (isUiPreviewEnabled() || !z.uuid().safeParse(id).success) return new Response(null, { status: 404 });
  const actor = await requireAdmin();
  const file = await getVerificationRepository().file(actor.id, id);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": 'inline; filename="timetable.pdf"',
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
