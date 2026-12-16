import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import type { Friend } from "@/lib/types";
import { Avatar } from "./shared";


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
  sample = false,
  term,
}: {
  initialFriends: Friend[];
  sample?: boolean;
  term?: React.ReactNode;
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
      <nav className="admin-subnav" aria-label="Administration">
        <Link href="/admin" aria-current="page">
          Timetables
        </Link>
        <Link href="/admin/access">Access management</Link>
      </nav>
      {sample && (
        <p className="preview-notice">
          Preview only · Sample members
        </p>
      )}

      {term}
      <section aria-label="Approved member timetables">
        <div className="section-heading">
          <div>
            <h2>Approved members</h2>
          </div>
        </div>
        <div className="access-list">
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
        </div>
      </section>
    </main>
  );
}
