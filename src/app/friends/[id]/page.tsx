import { notFound } from "next/navigation";
import { FriendProfile } from "@/components/friend-profile";
import { getFriendsAccess } from "@/lib/friends-repository";
import { isUiPreviewEnabled } from "@/lib/preview";
import { AddClassesFirst } from "@/components/add-classes-first";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const access = await getFriendsAccess();
  const friend = access.locked ? undefined : access.friends.find((f) => f.id === id);
  return {
    title: friend ? `${friend.nickname}’s timetable` : "Friend not found",
  };
}
export default async function FriendPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const access = await getFriendsAccess();
  if (access.locked) return <AddClassesFirst />;
  const friend = access.friends.find((f) => f.id === id);
  if (!friend) notFound();
  return <FriendProfile friend={friend} sample={isUiPreviewEnabled()} />;
}
