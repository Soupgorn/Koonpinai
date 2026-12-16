"use client";
import { useState, useTransition } from "react";
import { pendingTerms, type ActiveTerm, type DetectedTerm } from "@/lib/term/model";
import type { TermSource } from "@/db/term-repository";
import type { TermActionResult } from "@/lib/term/actions";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

type Impact = { members: number; classes: number };
export type TermActions = {
  check: () => Promise<TermActionResult>;
  preview: () => Promise<Impact>;
  start: (input: unknown) => Promise<TermActionResult>;
  edit: (input: unknown) => Promise<TermActionResult>;
};
type Draft = { year: number; number: number; name: string; start: string; end: string };
const when = (iso: string | null) => iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "never";
const draftOf = (t: DetectedTerm | undefined, today: string): Draft => {
  const [year, number] = t ? t.key.split("/").map(Number) : [Number(today.slice(0, 4)) + 543, 1];
  return { year, number, name: t?.name ?? "", start: t?.start ?? "", end: t?.end ?? "" };
};

export function TermPanel({ active, source, impact, today, sample = false, actions }: {
  active: ActiveTerm | null; source: TermSource; impact: Impact; today: string; sample?: boolean; actions?: TermActions;
}) {
  const [mode, setMode] = useState<"start" | "edit" | null>(null);
  const [draft, setDraft] = useState<Draft>(() => draftOf(undefined, today));
  const [counts, setCounts] = useState(impact);
  const [error, setError] = useState("");
  const [pending, transition] = useTransition();
  const waiting = pendingTerms(source.terms, active, today);
  const changed = source.terms.find(t => t.key === active?.key && (t.start !== active.start || t.end !== active.end));
  const disabled = pending || sample || !actions;
  const running = !!active && today <= active.end;

  function run(task: () => Promise<TermActionResult>) {
    setError("");
    transition(async () => {
      try {
        const result = await task();
        if (result.error) setError(result.error);
        else setMode(null);
      } catch { setError("The request did not complete. Check your connection and try again."); }
    });
  }
  function open(next: "start" | "edit") {
    setError("");
    setDraft(next === "edit" && active ? draftOf(active, today) : draftOf(waiting[0], today));
    setMode(next);
    if (next === "start" && active) transition(async () => { try { setCounts(await actions!.preview()); } catch { setError("Couldn’t count the classes. Reload and try again."); } });
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const expectedRevision = active?.revision ?? 0;
    const { start, end } = draft;
    run(() => mode === "edit"
      ? actions!.edit({ name: draft.name, start, end, expectedRevision })
      : actions!.start({ year: draft.year, number: draft.number, start, end, expectedRevision }));
  }

  return <section aria-label="Semester">
    <div className="section-heading">
      <div>
        <h2>Semester</h2>
        <p>{active ? `${active.name} · ${active.start} to ${active.end}` : "Not set yet. Students can’t add classes."}</p>
      </div>
    </div>
    {!!waiting.length && <p className="form-notice" role="status">New semester waiting for confirmation: {waiting.map(t => `${t.name} (${t.start} to ${t.end})`).join(", ")}</p>}
    {changed && <p className="form-notice">The OIA page now lists {changed.start} to {changed.end}. You use {active!.start} to {active!.end}.</p>}
    {source.error && <p className="form-error" role="status">Couldn’t read the OIA page. Last successful check: {when(source.succeededAt)}.</p>}
    {!active && <p className="help">No classes will be deleted when you set the first semester.</p>}
    <div className="timetable-tools">
      <Button disabled={disabled} onClick={() => open("start")}>{active ? "Start new semester" : "Set first semester"}</Button>
      {active && <Button variant="outline" disabled={disabled} onClick={() => open("edit")}>Edit current semester</Button>}
      <Button variant="outline" disabled={disabled} onClick={() => run(actions!.check)}>Check OIA now</Button>
    </div>
    <p className="help">Last successful check: {when(source.succeededAt)}</p>
    {error && !mode && <p className="form-error" role="alert">{error}</p>}
    <Dialog open={mode !== null} onOpenChange={o => { if (!o && !pending) setMode(null); }}>
      <DialogContent className="timetable-editor">
        <DialogTitle className="dialog-title">{mode === "edit" ? "Edit current semester" : active ? "Start new semester" : "Set first semester"}</DialogTitle>
        <DialogDescription className="dialog-description">{mode === "edit" ? "Changing dates keeps all classes." : active ? `This deletes ${counts.classes} classes for ${counts.members} members and can't be undone.` : "No classes will be deleted."}</DialogDescription>
        {mode === "start" && running && <p className="form-error" role="status">The current semester hasn’t ended yet.</p>}
        <form onSubmit={submit} className="timetable-editor-form">
          <fieldset disabled={pending}>
            {mode === "edit"
              ? <label className="field"><span>Semester name</span><input required maxLength={100} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
              : <>
                {waiting.length > 1 && <label className="field"><span>From the OIA page</span><select onChange={e => setDraft(draftOf(waiting.find(t => t.key === e.target.value), today))}>{waiting.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}</select></label>}
                <div className="timetable-form-pair">
                  <label className="field"><span>Academic year (B.E.)</span><input type="number" required min={2500} max={2700} value={draft.year} onChange={e => setDraft({ ...draft, year: Number(e.target.value) })} /></label>
                  <label className="field"><span>Term</span><select value={draft.number} onChange={e => setDraft({ ...draft, number: Number(e.target.value) })}><option value={1}>1</option><option value={2}>2</option><option value={3}>Summer</option></select></label>
                </div>
              </>}
            <div className="timetable-form-pair">
              <label className="field"><span>Start date</span><input type="date" required value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} /></label>
              <label className="field"><span>End date</span><input type="date" required min={draft.start} value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} /></label>
            </div>
          </fieldset>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="editor-actions">
            <Button variant="outline" type="button" disabled={pending} onClick={() => setMode(null)}>Cancel</Button>
            <Button variant={mode === "start" && active ? "destructive" : "default"} disabled={pending}>{pending ? "Saving…" : mode === "edit" ? "Save changes" : active ? "Delete classes and start" : "Set semester"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}
