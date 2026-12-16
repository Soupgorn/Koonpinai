import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import type { Friend } from "@/lib/types";
import { Avatar } from "./shared";
import { AdminNav } from "./semester-admin";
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
    <main id="main" className="main-container admin-page">
      <Link className="back-link" href="/">
        <ArrowLeft size={15} />
        Friends dashboard
      </Link>
      <div className="admin-heading">
        <div>
          <h1>Admin dashboard</h1>
        </div>
        <Button asChild variant="outline">
          <Link href="/admin/access">
            <ShieldCheck size={16} />
            Manage account access
          </Link>
        </Button>
      </div>
      <AdminNav current="/admin" />
      {sample && (
        <p className="preview-notice">
          Preview only · Sample members
        </p>
      )}

      <section aria-label="Approved member timetables">
        <div className="section-heading">
          <div>
            <h2>Approved members</h2>
          </div>
        </div>
        {locked ? <AddClassesFirst /> : <div className="access-list">
          {initialFriends.map((friend) => (
            <Link
              key={friend.id}
              href={`/friends/${friend.id}`}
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
              <h3>No approved members yet.</h3>
            </div>
          )}
        </div>}
      </section>
    </main>
  );
}
