"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { yearBadge } from "@/lib/year";
import { SearchInput } from "./ui/search-input";

type Person = { id: string; name: string; year: number | null; manual: boolean; role: string; status: string };
export function AdminMemberList({ members }: { members: Person[] }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => members.filter(member => `${member.name} ${member.role} ${member.status} ${member.manual ? "manual" : "kmitl"}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [members, query]);
  return <>
    <div className="admin-member-search"><SearchInput aria-label="Search members" value={query} onChange={event => setQuery(event.target.value)} onClear={() => setQuery("")} placeholder="Search members…" /></div>
    <section aria-label="Members" className="access-list">
      {shown.map(m => <Link href={`/admin/access/${m.id}`} key={m.id} className="access-row">
        <span className="avatar" aria-hidden="true">{yearBadge(m.year)}</span>
        <div><strong>{m.name}</strong><p>{m.manual ? "Manual" : "KMITL"} · {m.role}</p></div>
        <span>{m.status === "suspended" ? "Deactivated" : m.status === "approved" ? "Active" : "Pending"}</span>
      </Link>)}
      {!shown.length && <div className="empty-state"><h3>{members.length ? "No matching members." : "No member accounts yet."}</h3></div>}
    </section>
  </>;
}
