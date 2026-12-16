"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { ImportedClass } from "@/lib/timetable/import";
import { readTimetablePdf } from "@/lib/timetable/read-pdf";
import { submitTimetable } from "@/lib/verification/actions";
import { MAX_PDF_BYTES, submissionInput } from "@/lib/verification/model";
import { ClassFields } from "./timetable-import";
import { Button } from "./ui/button";

type Row = ImportedClass & { keep: boolean; read: string | null };
const fingerprint = ({ name, code, section, room, day, start, end }: ImportedClass) => JSON.stringify([name, code, section, room, day, start, end]);
const empty: Row = { name: "", code: "", section: "", room: "", day: null, start: "", end: "", keep: true, read: null };

export function TimetableVerify() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const busy = progress !== null || sending;
  const kept = rows.filter(r => r.keep);
  const update = (index: number, change: Partial<Row>) => { setRows(list => list.map((r, i) => i === index ? { ...r, ...change } : r)); setError(""); };

  async function read(next: File | undefined) {
    setFile(null); setRows([]); setError("");
    if (!next) return;
    if (next.size > MAX_PDF_BYTES) { setError("Choose a PDF file up to 5 MB."); return; }
    setProgress(0);
    try {
      const found = await readTimetablePdf(next, setProgress);
      setRows(found.map(r => ({ ...r, keep: true, read: fingerprint(r) })));
      setFile(next);
    } catch (e) { setError(e instanceof Error && e.message ? e.message : "This file could not be read. Try the PDF downloaded from KMITL."); }
    finally { setProgress(null); }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    const parsed = submissionInput.safeParse({
      entries: kept.map(r => ({ name: r.name, code: r.code, section: r.section, room: r.room, day: r.day, start: r.start, end: r.end, edited: fingerprint(r) !== r.read })),
      removed: rows.filter(r => !r.keep && r.read !== null).length,
    });
    if (!parsed.success) { setError(kept.some(r => r.day === null) ? "Choose a weekday for every selected class." : parsed.error.issues[0].message); return; }
    const form = new FormData();
    form.set("file", file); form.set("classes", JSON.stringify(parsed.data));
    setSending(true);
    try {
      const message = await submitTimetable(form);
      if (message) { setError(message); setSending(false); }
      else router.push("/pending-approval");
    } catch { setError("The request did not complete. Check your connection and try again."); setSending(false); }
  }
  return <form onSubmit={send} className="timetable-editor-form">
    <label className="field"><span>Timetable PDF from KMITL</span><input type="file" accept="application/pdf" disabled={busy} onChange={e => void read(e.target.files?.[0])} /></label>
    {progress !== null && <p role="status">Reading timetable… {progress}%</p>}
    {!!rows.length && <p className="help">Check each class. Your reviewer sees which ones you changed.</p>}
    {rows.map((r, i) => <fieldset key={i} className="import-row" disabled={sending}>
      <label className="import-keep"><input type="checkbox" checked={r.keep} onChange={e => update(i, { keep: e.target.checked })} />Class {i + 1}</label>
      {r.keep && <ClassFields row={r} onChange={change => update(i, change)} />}
    </fieldset>)}
    {!!file && <Button type="button" variant="outline" disabled={busy} onClick={() => setRows(list => [...list, { ...empty }])}><Plus size={16} />Add a class the file reader missed</Button>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="editor-actions"><Button disabled={busy || !file || !kept.length}>{sending ? "Uploading…" : "Submit for review"}</Button></div>
  </form>;
}
