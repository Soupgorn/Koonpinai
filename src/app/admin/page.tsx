import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin-dashboard";
import { getFriendsAccess } from "@/lib/friends-repository";
import { isUiPreviewEnabled } from "@/lib/preview";
export const metadata: Metadata = { title: "Admin" };
export default async function AdminPage() {
  const access = await getFriendsAccess();
  return (
    <AdminDashboard
      initialFriends={access.locked ? [] : access.friends.map(
        ({ id, nickname, thaiName, department, avatar, initials, published, sessions }) => ({
          id, nickname, thaiName, department, avatar, initials,
          classCount: published ? sessions.length : null,
        }),
      )}
      locked={access.locked}
      sample={isUiPreviewEnabled()}
    />
  );
}
