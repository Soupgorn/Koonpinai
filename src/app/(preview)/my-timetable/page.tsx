import type { Metadata } from "next";
import { MyTimetable } from "@/components/my-timetable";
export const metadata: Metadata = { title: "My Timetable" };
import { getMyTimetable } from "@/lib/friends-repository";
import { isUiPreviewEnabled } from "@/lib/preview";
export default async function Page() {
  const friend = await getMyTimetable();
  return (
    <MyTimetable
      friend={friend}
      sample={isUiPreviewEnabled()}
    />
  );
}
