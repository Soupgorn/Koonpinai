"use client";
import { useState } from "react";
import { AlertTriangle, FileUp } from "lucide-react";
import { doubtful, type ImportedClass } from "@/lib/timetable/import";
import { readTimetablePdf } from "@/lib/timetable/read-pdf";
import { conflicts } from "@/lib/timetable/model";
import type { ClassSession, Day } from "@/lib/types";
import { DAYS, WEEK_DAYS } from "@/lib/schedule";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

export type ReviewedClass = Omit<ImportedClass, "day"> & { day: Day };
type Row = ImportedClass & { keep: boolean };

export function ClassFields({ row, onChange }: { row: ImportedClass; onChange: (change: Partial<ImportedClass>) => void }) {
  return <>
      <label className="field"><span>Course name</span><input required maxLength={240} value={row.name} onChange={e => onChange({ name: e.target.value })} /></label>
      <div className="timetable-form-pair"><label className="field"><span>Course code</span><input maxLength={64} value={row.code} onChange={e => onChange({ code: e.target.value })} /></label><label className="field"><span>Section</span><input maxLength={24} value={row.section} onChange={e => onChange({ section: e.target.value })} /></label></div>
      <div className="timetable-form-pair"><label className="field"><span>Weekday</span><select required value={row.day ?? ""} onChange={e => onChange({ day: Number(e.target.value) })}><option value="" disabled>Choose a day</option>{WEEK_DAYS.map(d => <option key={d} value={d}>{DAYS[d]}</option>)}</select></label><label className="field"><span>Classroom</span><input maxLength={160} value={row.room} onChange={e => onChange({ room: e.target.value })} /></label></div>
      <div className="timetable-form-pair"><label className="field"><span>Start time</span><input required type="time" value={row.start} onChange={e => onChange({ start: e.target.value })} /></label><label className="field"><span>End time</span><input required type="time" value={row.end} onChange={e => onChange({ end: e.target.value })} /></label></div>
  </>;
}

export function TimetableImport({ disabled, existing, onSave }: {
  disabled: boolean;
  existing: ClassSession[];
  /** Resolves to an error message, or an empty string once saved. */
  onSave: (entries: ReviewedClass[], allowOverlap: boolean) => Promise<string>;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [allowOverlap, setAllowOverlap] = useState(false);
  const [error, setError] = useState("");
  const busy = progress !== null || saving;
  const kept = rows.filter(r => r.keep);
  const unsure = kept.filter(r => doubtful(r).length).length;
  const overlapping = kept.filter((a, i) => a.day !== null && [...existing, ...kept.slice(0, i)].some(b =>
    b.day !== null && conflicts({ ...a, day: a.day! }, { ...b, day: b.day })
    && !(a.name === b.name && a.start === b.start && a.end === b.end)));
  const update = (index: number, change: Partial<Row>) => { setRows(list => list.map((r, i) => i === index ? { ...r, ...change } : r)); setAllowOverlap(false); setError(""); };

  async function read(file: File | undefined) {
    if (!file) return;
    setError(""); setRows([]); setProgress(0);
    try { setRows((await readTimetablePdf(file, setProgress)).map(r => ({ ...r, keep: true }))); }
    catch (e) { setError(e instanceof Error && e.message ? e.message : "This file could not be read. Try again or add classes by hand."); }
    finally { setProgress(null); }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (kept.some(r => r.day === null)) { setError("Choose a weekday for every selected class."); return; }
    setSaving(true);
    const message = await onSave(kept.map(({ name, code, section, room, day, start, end }) => ({ name, code, section, room, day: day as Day, start, end })), allowOverlap);
    setSaving(false); setError(message);
    if (!message) { setOpen(false); setRows([]); }
  }
  return <>
    <Button disabled={disabled} onClick={() => { setRows([]); setError(""); setOpen(true); }}><FileUp size={16} />Import PDF</Button>
    <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
      <DialogContent className="timetable-editor timetable-import" onPointerDownOutside={e => e.preventDefault()} onEscapeKeyDown={e => { if (busy) e.preventDefault(); }}>
        <DialogTitle className="dialog-title">Import from KMITL PDF</DialogTitle>
        <DialogDescription className="dialog-description">The file is read on this device and is not uploaded. Only the classes you save are stored.</DialogDescription>
        <form onSubmit={save} className="timetable-editor-form">
          <section className="import-source" aria-labelledby="import-source-title">
            <h3 id="import-source-title">Where to get your PDF</h3>
            <ol>
              <li>Open <a href="https://regis.reg.kmitl.ac.th" target="_blank" rel="noopener noreferrer">regis.reg.kmitl.ac.th</a> and log in.</li>
              <li>Go to <strong lang="th">การลงทะเบียน</strong> (Registration), then <strong lang="th">ตารางเรียนส่วนบุคคล</strong> (Personal timetable).</li>
              <li>Choose the semester shown on this page, then download the <strong>PDF</strong>.</li>
              <li>Come back here and pick the file below.</li>
            </ol>
            <p className="help">On a phone, the PDF is saved to your device. Return to this tab and choose it from your files.</p>
          </section>
          <label className="field"><span>Timetable PDF</span><input type="file" accept="application/pdf" disabled={busy} onChange={e => void read(e.target.files?.[0])} /></label>
          {progress !== null && (
            <div className="import-progress">
              <span id="import-progress-label" role="status">Reading timetable…</span>
              <div className="import-progress-track" role="progressbar" aria-labelledby="import-progress-label" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
                <div className="import-progress-fill" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
          {!!rows.length && <p className="help">Check each class against your PDF before saving.{unsure > 0 && ` ${unsure} ${unsure === 1 ? "class has" : "classes have"} details that could not be read with certainty.`}</p>}
          {rows.map((r, i) => <fieldset key={i} className="import-row" disabled={saving}>
            <label className="import-keep"><input type="checkbox" checked={r.keep} onChange={e => update(i, { keep: e.target.checked })} />Class {i + 1}</label>
            {r.keep && !!doubtful(r).length && <p className="form-error"><AlertTriangle size={14} /> Check {doubtful(r).join(", ")}.</p>}
            {r.keep && <ClassFields row={r} onChange={change => update(i, change)} />}
          </fieldset>)}
          {!!overlapping.length && <div className="overlap-review"><p><AlertTriangle size={16} />{overlapping.length} selected {overlapping.length === 1 ? "class overlaps" : "classes overlap"} another class.</p><label><input type="checkbox" checked={allowOverlap} onChange={e => { setAllowOverlap(e.target.checked); setError(""); }} />Keep overlaps in my timetable</label></div>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="editor-actions"><Button variant="outline" type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button><Button disabled={busy || !kept.length}>{saving ? "Saving…" : `Add ${kept.length} ${kept.length === 1 ? "class" : "classes"}`}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
