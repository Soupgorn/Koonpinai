"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import type { Friend } from "@/lib/types";
import { Avatar } from "./shared";
import { AdminShell } from "./semester-admin";
import { AddClassesFirst } from "./add-classes-first";
import { Button } from "./ui/button";
import { SearchInput } from "./ui/search-input";

export function DemoNotice() {
  return (
    <div className="demo-notice">
      <ShieldCheck size={17} />
      <p>
        <strong>Interface preview</strong>
        <span>
          Changes don’t affect real accounts.
        </span>
      </p>
    </div>
  );
}
export function AdminDashboard({
  initialFriends,
  locked = false,
  sample = false,
}: {
  initialFriends: (Pick<Friend, "id" | "nickname" | "thaiName" | "department" | "avatar" | "initials"> & { classCount: number | null })[];
  /** Admins follow the same rule as students: add a class before seeing anyone else. */
  locked?: boolean;
  sample?: boolean;
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase();
  const matching = initialFriends.filter(({ nickname, thaiName }) =>
    `${nickname} ${thaiName}`.toLocaleLowerCase().includes(search),
  );
  return (
    <AdminShell
      current="/admin"
      title="Admin dashboard"
      sample={sample}
      sampleNotice="Preview only · Sample members"
      actions={
        <Button asChild variant="outline">
          <Link href="/admin/access">
            <ShieldCheck size={16} />
            Manage account access
          </Link>
        </Button>
      }
    >
      <section aria-label="Active member timetables">
        <div className="section-heading">
          <h2>Active members</h2>
          {!locked && (
            <SearchInput
              aria-label="Search active members"
              placeholder="Search members"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onClear={query ? () => setQuery("") : undefined}
            />
          )}
        </div>
        {locked ? <AddClassesFirst embedded /> : <div className="access-list">
          {matching.map((friend) => (
            <Link
              key={friend.id}
              href={sample ? `/friends/${friend.id}` : `/admin/access/${friend.id}`}
              className="access-row"
            >
              <Avatar friend={friend} />
              <div>
                <strong>
                  {friend.nickname} <span lang="th">{friend.thaiName}</span>
                </strong>
                <p>{friend.department}</p>
              </div>
              <span>{friend.classCount === null ? "No timetable yet" : `${friend.classCount} classes`}</span>
            </Link>
          ))}
          {!matching.length && (
            <div className="empty-state">
              <h3>{search ? "No matching members" : "No active members yet"}</h3>
            </div>
          )}
        </div>}
      </section>
    </AdminShell>
  );
}
