"use client";
import { useActionState } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import type { PendingSubmission } from "@/db/verification-repository";
import { checkSemesterSource, decideSubmission, editSemester, openSemester } from "@/lib/verification/actions";
import { DAYS } from "@/lib/schedule";
import type { Day } from "@/lib/types";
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
type Semester = { name: string; start: string; end: string };
function SemesterFields({ value }: { value: Semester | null }) {
  return <>
    <label className="field"><span>Semester name</span><input name="name" required maxLength={100} defaultValue={value?.name} placeholder="Semester 2 / 2569" /></label>
    <div className="timetable-form-pair"><label className="field"><span>Start date</span><input name="start" type="date" required defaultValue={value?.start} /></label><label className="field"><span>End date</span><input name="end" type="date" required defaultValue={value?.end} /></label></div>
  </>;
}
function Result({ state }: { state: { error: string; success?: string } }) {
  return <>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {state.success && <p className="form-notice" role="status">{state.success}</p>}
  </>;
}
const checkedTime = (at: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" }).format(new Date(at));

export function SemesterSource({ sourceError, checkedAt }: { sourceError: string | null; checkedAt: string | null }) {
  const [state, action, busy] = useActionState(checkSemesterSource, { error: "" });
  return <form action={action} className="review-card">
    <h2>KMITL OIA dates</h2>
    <p>{checkedAt ? `Last read ${checkedTime(checkedAt)}.` : "Not read yet."}</p>
    {sourceError && <p className="form-error" role="status">The last check failed ({sourceError}).</p>}
    <Button variant="outline" disabled={busy}>{busy ? "Checking…" : "Check now"}</Button>
    <Result state={state} />
  </form>;
}
export function EditSemesterForm({ term }: { term: Semester }) {
  const [state, action, busy] = useActionState(editSemester, { error: "" });
  return <form action={action} className="review-card timetable-editor-form">
    <h2>Edit this semester</h2>
    <p className="help">Changes the name or dates only. Nothing is deleted.</p>
    <SemesterFields value={term} />
    <Result state={state} />
    <div className="editor-actions"><Button disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button></div>
  </form>;
}
export function OpenSemesterForm({ suggestion, stored, running }: { suggestion: Semester | null; stored: { students: number; classes: number }; running: boolean }) {
  const [state, action, busy] = useActionState(openSemester, { error: "" });
  return <form action={action} className="review-card timetable-editor-form">
    <h2>Open a new semester</h2>
    {suggestion && <p className="form-notice">The KMITL OIA page lists {suggestion.name}. Check the dates before opening it.</p>}
    {running && <p className="form-error">The current semester has not ended yet.</p>}
    <SemesterFields value={suggestion} />
    <label><input type="checkbox" name="confirmed" required /> Permanently delete {stored.students} timetable(s) with {stored.classes} class(es), and all uploads. Everyone, including approved students, must upload again.</label>
    <Result state={state} />
    <div className="editor-actions"><Button disabled={busy}>{busy ? "Opening…" : "Open semester"}</Button></div>
  </form>;
}
