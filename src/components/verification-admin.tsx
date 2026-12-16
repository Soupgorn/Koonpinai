"use client";
import { useActionState } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import type { PendingSubmission } from "@/db/verification-repository";
import { decideSubmission, openSemester } from "@/lib/verification/actions";
import { DAYS } from "@/lib/schedule";
import type { Day } from "@/lib/types";
import type { DetectedTerm } from "@/lib/term/model";
import { Button } from "./ui/button";

export function AdminNav({ current }: { current: string }) {
  return <nav className="admin-subnav" aria-label="Administration">
    {[["/admin", "Timetables"], ["/admin/access", "Access management"], ["/admin/verification", "Timetable review"]].map(([href, label]) =>
      <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>{label}</Link>)}
  </nav>;
}
export function SubmissionCard({ submission: s }: { submission: PendingSubmission }) {
  const [state, action, busy] = useActionState(decideSubmission, { error: "" });
  return <section className="review-card" aria-label={`Submission from ${s.nickname}`}>
    <h2>{s.nickname} <small>{s.displayName} · {s.department}</small></h2>
    <p><a href={`/admin/verification/${s.memberId}`} target="_blank" rel="noreferrer"><FileText size={16} />View timetable PDF</a></p>
    <ul>{s.classes.entries.map((c, i) => <li key={i}>
      <strong>{c.code} {c.name}</strong> · {DAYS[c.day as Day]} {c.start}–{c.end} · sec {c.section || "-"} · {c.room || "-"}
      {c.edited && <em className="review-edited">Changed by student</em>}
    </li>)}</ul>
    {!!s.classes.removed && <p className="review-edited">{s.classes.removed} class(es) from the file were left out.</p>}
    <form action={action} className="review-actions">
      <input type="hidden" name="memberId" value={s.memberId} />
      <input type="hidden" name="submittedAt" value={s.submittedAt} />
      <label className="field"><span>Reason, if asking to upload again</span><input name="reason" maxLength={300} /></label>
      <Button name="decision" value="approve" disabled={busy}>Approve</Button>
      <Button name="decision" value="reject" variant="outline" disabled={busy}>Ask to re-upload</Button>
    </form>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
  </section>;
}
export function OpenSemesterForm({ suggestion, sourceError, checkedAt }: { suggestion: DetectedTerm | null; sourceError: boolean; checkedAt: string | null }) {
  const [state, action, busy] = useActionState(openSemester, { error: "" });
  return <form action={action} className="review-card timetable-editor-form">
    <h2>Open a new semester</h2>
    {suggestion && <p className="form-notice">The KMITL OIA page lists {suggestion.name}. Check the dates before opening it.</p>}
    {sourceError && <p className="form-error" role="status">Couldn’t read the KMITL OIA page{checkedAt ? `. Showing what it said on ${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", dateStyle: "medium" }).format(new Date(checkedAt))}` : ""}.</p>}
    <label className="field"><span>Semester name</span><input name="name" required maxLength={100} defaultValue={suggestion?.name} placeholder="Semester 2 / 2569" /></label>
    <div className="timetable-form-pair"><label className="field"><span>Start date</span><input name="start" type="date" required defaultValue={suggestion?.start} /></label><label className="field"><span>End date</span><input name="end" type="date" required defaultValue={suggestion?.end} /></label></div>
    <label><input type="checkbox" name="confirmed" required /> Permanently delete all current timetables and uploads. Everyone, including approved students, must upload again.</label>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {state.success && <p className="form-notice" role="status">{state.success}</p>}
    <div className="editor-actions"><Button disabled={busy}>{busy ? "Opening…" : "Open semester"}</Button></div>
  </form>;
}
