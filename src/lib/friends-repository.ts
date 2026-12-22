import "server-only";
import { cache } from "react";
import { friends } from "./data";
import type { Friend } from "./types";
import { requireSharedMember, requireTimetableMember } from "./auth/access";
import { isUiPreviewEnabled } from "./preview";
import { getMemberRepository, getTimetableRepository } from "@/db";
import { projectStudent } from "@/db/timetable-repository";
import { memberGate } from "./auth/domain";
import { byYear } from "./year";

function missingStorage(error: unknown): boolean {
  for (let e = error, n = 0; e && typeof e === "object" && n < 5; n++) {
    const value = e as { code?: string; cause?: unknown };
    if (value.code === "42P01") return true;
    e = value.cause;
  }
  return false;
}

export type FriendsAccess = { locked: true } | { locked: false; friends: Friend[] };
// Authenticated database reads stay on this server boundary. Viewers without a
// class this semester get `locked` instead of a list that would look empty.
export const getFriendsAccess = cache(async (): Promise<FriendsAccess> => {
  if (isUiPreviewEnabled()) return { locked: false, friends: friends.toSorted(byYear) };
  const viewer = await requireSharedMember();
  try {
    const access = await getTimetableRepository().listShared(viewer.id);
    return access.locked ? access : { ...access, friends: access.friends.toSorted(byYear) };
  } catch (error) {
    if (missingStorage(error)) return { locked: false, friends: (await getMemberRepository().list())
      .filter(m => memberGate(m) === "allowed").map(m => projectStudent(m, null, false)).sort(byYear) };
    throw new Error("The friends directory is temporarily unavailable.");
  }
});
export async function getMyTimetable(): Promise<Friend> {
  if (isUiPreviewEnabled())
    return {
      ...friends[0],
      id: "my-preview",
      nickname: "June",
      thaiName: "จูน",
      semester: null,
      sessions: [],
      published: false,
      timetable: { revision: 0, updatedAt: null, storageReady: true },
    };
  const member = await requireTimetableMember();
  try { return projectStudent(member, await getTimetableRepository().getOwn(member.id)); }
  catch (error) {
    if (missingStorage(error)) return projectStudent(member, null, false);
    throw new Error("Your timetable is temporarily unavailable. Try again.");
  }
}
