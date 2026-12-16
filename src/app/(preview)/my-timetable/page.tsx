import type { Metadata } from "next";
import { MyTimetable } from "@/components/my-timetable";
export const metadata: Metadata = { title: "My Timetable" };
import { getMyTimetable } from "@/lib/friends-repository";
import { isUiPreviewEnabled } from "@/lib/preview";
import { requireMember } from "@/lib/auth/access";
import { getVerificationRepository } from "@/db";
export default async function Page() {
  const friend = await getMyTimetable();
  const verification = isUiPreviewEnabled() ? "off" : (await getVerificationRepository().status((await requireMember()).id)).state;
  return (
    <MyTimetable
      verification={verification}
      friend={friend}
      sample={isUiPreviewEnabled()}
    />
  );
}
