import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import type { Friend } from "@/lib/types";
import { Avatar } from "./shared";
import { AdminShell } from "./semester-admin";
import { AddClassesFirst } from "./add-classes-first";
import { Button } from "./ui/button";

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
  initialFriends: Friend[];
  /** Admins follow the same rule as students: add a class before seeing anyone else. */
  locked?: boolean;
  sample?: boolean;
}) {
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
          <div>
            <h2>Active members</h2>
          </div>
        </div>
        {locked ? <AddClassesFirst embedded /> : <div className="access-list">
          {initialFriends.map((friend) => (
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
              <span>{friend.published ? `${friend.sessions.length} classes` : "No timetable yet"}</span>
            </Link>
          ))}
          {!initialFriends.length && (
            <div className="empty-state">
              <h3>No active members yet.</h3>
            </div>
          )}
        </div>}
      </section>
    </AdminShell>
  );
}
