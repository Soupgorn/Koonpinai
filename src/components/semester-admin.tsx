"use client";
import { useActionState } from "react";
import Link from "next/link";
import { ArrowLeft, Info } from "lucide-react";
import { checkSemesterSource, editSemester, openSemester } from "@/lib/semester/actions";
import type { FormState } from "@/lib/auth/actions";
import { Button } from "./ui/button";

export function AdminNav({ current }: { current: string }) {
  return <nav className="admin-subnav" aria-label="Administration">
    {[["/admin", "Timetables"], ["/admin/access", "Access management"], ["/admin/semester", "Semester"]].map(([href, label]) =>
      <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>{label}</Link>)}
  </nav>;
}

export function AdminShell({
  current,
  title,
  description,
  actions,
  sample = false,
  sampleNotice = "Preview only · Sample accounts",
  children,
}: {
  current: "/admin" | "/admin/access" | "/admin/semester";
  title: string;
  description?: string;
  actions?: React.ReactNode;
  sample?: boolean;
  sampleNotice?: string;
  children: React.ReactNode;
}) {
  return (
    <main id="main" className="main-container admin-page">
      <Link className="back-link" href="/">
        <ArrowLeft size={16} />
        Friends dashboard
      </Link>
      <div className="admin-heading">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions}
      </div>
      <AdminNav current={current} />
      {sample && (
        <p className="preview-notice">
          <Info size={16} />
          <span>{sampleNotice}</span>
        </p>
      )}
      {children}
    </main>
  );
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
  return <form action={action} className="review-card admin-form-card">
    <div className="admin-card-head">
      <h2>KMITL OIA dates</h2>
      <p>{checkedAt ? `Last read ${checkedTime(checkedAt)}.` : "Not read yet."}</p>
    </div>
    {sourceError && <p className="form-error" role="status">The last check failed ({sourceError}).</p>}
    <Result state={state} />
    <div className="editor-actions"><Button variant="outline" disabled={busy}>{busy ? "Checking…" : "Check now"}</Button></div>
  </form>;
}
export function EditSemesterForm({ term }: { term: Semester }) {
  const [state, action, busy] = useActionState(editSemester, { error: "" });
  return <form action={action} className="review-card admin-form-card">
    <div className="admin-card-head">
      <h2>Edit this semester</h2>
      <p className="help">Changes the name or dates only. Nothing is deleted.</p>
    </div>
    <SemesterFields value={term} />
    <Result state={state} />
    <div className="editor-actions"><Button disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button></div>
  </form>;
}
export function OpenSemesterForm({ suggestion, stored, running }: { suggestion: Semester | null; stored: { students: number; classes: number }; running: boolean }) {
  const [state, action, busy] = useActionState(openSemester, { error: "" });
  return <form action={action} className="review-card admin-form-card">
    <div className="admin-card-head">
      <h2>Open a new semester</h2>
      {suggestion && <p className="form-notice">The KMITL OIA page lists {suggestion.name}. Check the dates before opening it.</p>}
      {running && <p className="form-error">The current semester has not ended yet.</p>}
    </div>
    <SemesterFields value={suggestion} />
    <label className="semester-confirm"><input type="checkbox" name="confirmed" required /><span>Permanently delete {stored.students} timetable(s) with {stored.classes} class(es). Everyone, including students, must add their classes again.</span></label>
    <Result state={state} />
    <div className="editor-actions"><Button disabled={busy}>{busy ? "Opening…" : "Open semester"}</Button></div>
  </form>;
}
