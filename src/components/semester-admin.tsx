"use client";
import { useActionState } from "react";
import Link from "next/link";
import { checkSemesterSource, editSemester, openSemester } from "@/lib/semester/actions";
import type { FormState } from "@/lib/auth/actions";
import { Button } from "./ui/button";

export function AdminNav({ current }: { current: string }) {
  return <nav className="admin-subnav" aria-label="Administration">
    {[["/admin", "Timetables"], ["/admin/access", "Access management"], ["/admin/semester", "Semester"]].map(([href, label]) =>
      <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>{label}</Link>)}
  </nav>;
}
type Semester = { name: string; start: string; end: string };
function SemesterFields({ value }: { value: Semester | null }) {
  return <>
    <label className="field"><span>Semester name</span><input name="name" required maxLength={100} defaultValue={value?.name} placeholder="Semester 2 / 2569" /></label>
    <div className="timetable-form-pair"><label className="field"><span>Start date</span><input name="start" type="date" required defaultValue={value?.start} /></label><label className="field"><span>End date</span><input name="end" type="date" required defaultValue={value?.end} /></label></div>
  </>;
}
function Result({ state }: { state: FormState }) {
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
    <label><input type="checkbox" name="confirmed" required /> Permanently delete {stored.students} timetable(s) with {stored.classes} class(es). Everyone, including approved students, must add their classes again.</label>
    <Result state={state} />
    <div className="editor-actions"><Button disabled={busy}>{busy ? "Opening…" : "Open semester"}</Button></div>
  </form>;
}
