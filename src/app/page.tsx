import type { Metadata } from "next";
import { FriendsDirectory } from "@/components/friends-directory";
import { getFriendsAccess, getMyTimetable } from "@/lib/friends-repository";
import { isUiPreviewEnabled } from "@/lib/preview";
import { AddClassesFirst } from "@/components/add-classes-first";
export const metadata: Metadata = { title: { absolute: "Friends | Koonpinai" } };
export const dynamic = "force-dynamic";
export default async function HomePage() {
  const access = await getFriendsAccess();
  if (access.locked) return <AddClassesFirst />;
  return (
    <FriendsDirectory
      friends={access.friends}
      personalFriend={await getMyTimetable()}
      sample={isUiPreviewEnabled()}
    />
  );
}
