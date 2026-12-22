"use client";
import { useMemo, useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { addAdministrator } from "@/lib/auth/admin-actions";
import { yearBadge } from "@/lib/year";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";
import { SearchInput } from "./ui/search-input";

type Candidate = { id: string; name: string; nickname: string; year: number | null };
export function AddAdminDialog({ candidates }: { candidates: Candidate[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [state, setState] = useState<{ error: string; success?: string }>({ error: "" });
  const [busy, setBusy] = useState(false);
  async function submit(form: FormData) {
    setBusy(true);
    const result = await addAdministrator({ error: "" }, form);
    setState(result);
    setBusy(false);
    if (result.success) { setOpen(false); setSelected(""); setQuery(""); }
  }
  const results = useMemo(() => candidates.filter(person => `${person.name} ${person.nickname}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [candidates, query]);
  return <div className="add-admin-control">{state.success && <span role="status" className="form-notice">{state.success}</span>}<Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
    <DialogTrigger asChild><Button onClick={() => setState({ error: "" })}><Plus size={16} /> Add Admin</Button></DialogTrigger>
    <DialogContent className="add-admin-dialog">
      <DialogTitle>Add Administrator</DialogTitle>
      <DialogDescription>Choose one active member to grant administrator access.</DialogDescription>
      <form action={submit}>
        <label className="sr-only" htmlFor="add-admin-search">Search eligible members</label><SearchInput id="add-admin-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search members…" onClear={() => setQuery("")} />
        <fieldset className="add-admin-options" aria-label="Eligible members">
          {results.map(person => <label key={person.id} className={`add-admin-option${selected === person.id ? " is-selected" : ""}`}>
            <input type="radio" name="memberId" value={person.id} checked={selected === person.id} onChange={() => setSelected(person.id)} />
            <span className="avatar" aria-hidden="true">{yearBadge(person.year)}</span><span>{person.nickname || person.name}</span>
          </label>)}
          {!results.length && <p className="add-admin-empty">No eligible members found.</p>}
        </fieldset>
        {state.error && <p role="alert" className="form-error">{state.error}</p>}
        <div className="editor-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!selected || !results.some(person => person.id === selected) || busy}>{busy ? "Adding…" : <><ShieldCheck size={16} /> Add Admin</>}</Button></div>
      </form>
    </DialogContent>
  </Dialog></div>;
}
