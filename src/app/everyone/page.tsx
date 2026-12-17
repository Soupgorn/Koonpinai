import type { Metadata } from "next";
import { AddClassesFirst } from "@/components/add-classes-first";
import { EveryoneBoard } from "@/components/everyone-board";
import { getFriendsAccess } from "@/lib/friends-repository";
import { isUiPreviewEnabled } from "@/lib/preview";
import "./everyone.css";

export const metadata: Metadata = { title: { absolute: "Everyone | Koonpinai" } };
export const dynamic = "force-dynamic";

export default async function EveryonePage() {
  const access = await getFriendsAccess();
  if (access.locked) return <AddClassesFirst />;
  return <EveryoneBoard friends={access.friends} sample={isUiPreviewEnabled()} />;
}
