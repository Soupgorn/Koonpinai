"use client";

import { useActionState, useState } from "react";
import { createManualMember, saveManagedAccess, saveManagedProfile } from "@/lib/auth/admin-actions";
import type { FormState } from "@/lib/auth/actions";
import type { AccessStatus } from "@/lib/auth/domain";
import { isProgramme, PROGRAMMES } from "@/lib/programme";
import { yearLabel, YEARS } from "@/lib/year";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export type ManagedMemberView = {
  id: string;
  displayName: string;
  nickname: string;
  thaiName: string;
  department: string;
  year: number | null;
  status: AccessStatus;
  role: "admin" | "member";
  manual: boolean;
  policyCurrent: boolean;
};

function Result({ state }: { state: FormState }) {
  return state.error ? <p className="form-error" role="alert">{state.error}</p>
    : state.success ? <p className="form-notice" role="status">{state.success}</p> : null;
}
function ProfileFields({ member }: { member?: ManagedMemberView }) {
  return <>
    <div className="field-pair">
      <label className="field"><span>Display name</span><Input name="displayName" required maxLength={160} defaultValue={member?.displayName} /></label>
      <label className="field"><span>Nickname</span><Input name="nickname" required maxLength={40} defaultValue={member?.nickname} /></label>
    </div>
    <label className="field"><span>Thai name <small>(optional)</small></span><Input name="thaiName" lang="th" maxLength={60} defaultValue={member?.thaiName} /></label>
    <div className="field-pair">
      <label className="field"><span>Programme</span><select name="department" required defaultValue={member && isProgramme(member.department) ? member.department : ""}>
        <option value="" disabled>Choose programme</option>
        {PROGRAMMES.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label className="field"><span>Year</span><select name="year" required defaultValue={member?.year ?? ""}>
        <option value="" disabled>Choose year</option>
        {YEARS.map(year => <option key={year} value={year}>{yearLabel(year)}</option>)}
      </select></label>
    </div>
  </>;
}
export function CreateManualMemberForm() {
  const [state, action, busy] = useActionState(createManualMember, { error: "" });
  const [status, setStatus] = useState("pending");
  return <form action={action} className="review-card admin-form-card">
    <div className="admin-card-head"><h2>Add manual member</h2><p>No sign-in access.</p></div>
    <ProfileFields />
    <label className="field"><span>Status</span><select name="status" value={status} onChange={event => setStatus(event.target.value)}>
      <option value="pending">Private</option><option value="approved">Active</option>
    </select></label>
    {status === "approved" && <label className="policy-confirm"><input type="checkbox" name="sharingConfirmed" required /><span>I have this member’s consent to share their profile and timetable.</span></label>}
    <Result state={state} />
    <div className="editor-actions"><Button disabled={busy}>{busy ? "Adding…" : "Add member"}</Button></div>
  </form>;
}
export function ManagedProfileForm({ member }: { member: ManagedMemberView }) {
  const [state, action, busy] = useActionState(saveManagedProfile.bind(null, member.id), { error: "" });
  return <form action={action} className="review-card admin-form-card">
    <h2>Profile</h2>
    <ProfileFields member={member} />
    <Result state={state} />
    <div className="editor-actions"><Button disabled={busy}>{busy ? "Saving…" : "Save profile"}</Button></div>
  </form>;
}
export function ManagedAccessForm({ member, self }: { member: ManagedMemberView; self: boolean }) {
  const [state, action, busy] = useActionState(saveManagedAccess.bind(null, member.id), { error: "" });
  const [status, setStatus] = useState(member.status);
  return <form action={action} className="review-card admin-form-card">
    <div className="admin-card-head"><h2>Account</h2><p>{member.manual ? "Manual member · No sign-in access" : "KMITL account"}</p></div>
    <div className="field-pair">
      <label className="field"><span>Status</span><select name="status" value={status} disabled={self || busy} onChange={event => setStatus(event.target.value as AccessStatus)}>
        <option value="pending">{member.manual ? "Private" : "Pending"}</option><option value="approved">Active</option><option value="suspended">Deactivated</option>
      </select></label>
      <label className="field"><span>Role</span><select name="role" defaultValue={member.role} disabled={self || busy}>
        <option value="member">Member</option>{!member.manual && <option value="admin">Administrator</option>}
      </select></label>
    </div>
    {self && <p>You cannot change your own status or role.</p>}
    {!self && status === "suspended" && <label className="policy-confirm"><input type="checkbox" name="deactivateConfirmed" required /><span>Deactivate this member, revoke sessions, and hide their timetable. Their classes are kept.</span></label>}
    {!self && status === "approved" && member.manual && !member.policyCurrent && <label className="policy-confirm"><input type="checkbox" name="sharingConfirmed" required /><span>I have this member’s consent to share their profile and timetable.</span></label>}
    <Result state={state} />
    <div className="editor-actions"><Button disabled={self || busy}>{busy ? "Saving…" : "Save account"}</Button></div>
  </form>;
}
