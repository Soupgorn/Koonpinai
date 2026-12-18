"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Clock3,
  Eye,
  Info,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  acknowledgeSharingPolicy,
  changeMemberAccess,
  localSignOut,
  saveMemberProfile,
} from "@/lib/auth/actions";
import { POLICY_VERSION } from "@/lib/auth/domain";
import { YEARS, yearLabel } from "@/lib/year";
import { PROGRAMMES, isProgramme } from "@/lib/programme";
import { Button } from "./ui/button";
import { AccountIdentity, AccountLink, AccountList } from "./account-parts";

export type MemberView = {
  id: string;
  nickname: string;
  thaiName: string;
  department: string;
  year: number | null;
  displayName: string;
  profileComplete: boolean;
  policyCurrent: boolean;
  status: "pending" | "approved" | "suspended";
  role: "member" | "admin";
};
function Progress({ member, step }: { member: MemberView; step: number }) {
  const completed = [
    member.profileComplete,
    member.policyCurrent,
    member.status === "approved",
  ];
  return (
    <div className="onboard-steps" aria-label={`Setup step ${step + 1} of 3`}>
      {["Your profile", "Sharing policy", "Access"].map((label, i) => (
        <span
          key={label}
          className={i === step ? "current" : completed[i] ? "complete" : ""}
        >
          <i>{i !== step && completed[i] ? <Check size={12} /> : i + 1}</i>
          {label}
        </span>
      ))}
    </div>
  );
}
export function MemberProfileForm({
  member,
  onboarding = false,
}: {
  member: MemberView;
  onboarding?: boolean;
}) {
  const [state, action, pending] = useActionState(saveMemberProfile, {
    error: "",
  });
  return (
    <form
      className={onboarding ? "onboard-form" : "account-form"}
      action={action}
      aria-label={onboarding ? undefined : "Profile"}
    >
      {onboarding && <Progress member={member} step={0} />}
      {onboarding && <h2>Profile details</h2>}
      <input type="hidden" name="onboarding" value={String(onboarding)} />
      <label className="field">
        <span>Nickname</span>
        <input
          required
          name="nickname"
          maxLength={40}
          autoComplete="nickname"
          defaultValue={member.nickname}
        />
      </label>
      <label className="field">
        <span>
          Thai name <small>(optional)</small>
        </span>
        <input
          name="thaiName"
          lang="th"
          maxLength={60}
          defaultValue={member.thaiName}
        />
      </label>
      <div className="field-pair">
      <label className="field">
        <span>Programme</span>
        <select
          required
          name="department"
          defaultValue={
            isProgramme(member.department) ? member.department : ""
          }
        >
          <option value="" disabled>
            Choose programme
          </option>
          {PROGRAMMES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Year</span>
        <select required name="year" defaultValue={member.year ?? ""}>
          <option value="" disabled>
            Choose year
          </option>
          {YEARS.map((y) => (
            <option key={y} value={y}>
              {yearLabel(y)}
            </option>
          ))}
        </select>
      </label>
      </div>
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      {state.success && (
        <p className="form-notice" role="status">
          {state.success}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending
          ? "Saving…"
          : onboarding
            ? "Continue to sharing policy"
            : "Save changes"}
        {onboarding && <ArrowRight size={17} />}
      </Button>
    </form>
  );
}
export function MemberOnboarding({ member }: { member: MemberView }) {
  return (
    <main id="main" className="onboarding">
      <aside>
        <h1>Set up your profile</h1>
        <div className="onboard-preview">
          <span className="avatar avatar-large">
            {(member.nickname || member.displayName)[0]}
          </span>
          <div>
            <strong>
              {member.nickname || "Your nickname"}{" "}
              <span lang="th">{member.thaiName}</span>
            </strong>
            <span>{member.department || "Your programme"}</span>
          </div>
        </div>
        <div className="aside-reassurance">
          <ShieldCheck size={23} />
          <p>
            Sharing requires account approval and policy acknowledgement.
          </p>
        </div>
      </aside>
      <MemberProfileForm member={member} onboarding />
    </main>
  );
}
export function MemberPolicy({ member }: { member: MemberView }) {
  const [state, action, pending] = useActionState(acknowledgeSharingPolicy, {
    error: "",
  });
  return (
    <main id="main" className="onboard-single">
      <Progress member={member} step={1} />
      <h1>Timetable sharing policy</h1>
      <p>
        Version{" "}
        {POLICY_VERSION}.
      </p>
      <div className="policy-list">
        <div>
          <Users size={23} />
          <div>
            <strong>Visible to other KMITL users</strong>
            <p>
              Shared timetable details can include your nickname, programme,
              courses, times, and classroom information.
            </p>
          </div>
        </div>
        <div>
          <Eye size={23} />
          <div>
            <strong>Schedules, never live location</strong>
            <p>
              Availability is calculated from class times. It does not confirm
              attendance or show where you actually are.
            </p>
          </div>
        </div>
        <div>
          <ShieldCheck size={23} />
          <div>
            <strong>Your timetable, your changes</strong>
            <p>
              You add, edit and delete your own classes. Anyone who signs in with a KMITL account can use Koonpinai. Administrators can suspend accounts; they cannot edit your timetable through the application.
            </p>
          </div>
        </div>
        <div>
          <LockKeyhole size={23} />
          <div>
            <strong>Only the timetable details we need</strong>
            <p>
              Your profile, semester dates and class entries are stored in Koonpinai. Nobody reviews your timetable and you do not upload a PDF. If you import your timetable file, it is read on your device and is not uploaded. You can see other members’ timetables only while you have at least one class in the current semester. Shared schedules are hidden if your account is suspended, or your acknowledgement is out of date. Your university identity and email are not shown in the directory.
            </p>
          </div>
        </div>
      </div>
      <form action={action}>
        <input type="hidden" name="version" value={POLICY_VERSION} />
        <label className="policy-confirm">
          <input type="checkbox" name="acknowledged" required />
          <span>
            I have read and acknowledge this timetable-sharing policy.
          </span>
        </label>
        {state.error && (
          <p className="form-error" role="alert">
            {state.error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving acknowledgement…" : "Acknowledge and continue"}
          <ArrowRight size={17} />
        </Button>
      </form>
    </main>
  );
}
export function MemberPending({ member }: { member: MemberView }) {
  const suspended = member.status === "suspended";
  return (
    <main id="main" className="approval">
      <Progress member={member} step={2} />
      <Clock3 className="approval-symbol" size={38} />
      <h1>{suspended ? "Access suspended" : "Waiting for approval"}</h1>
      {suspended && <p>Contact your administrator to review access.</p>}
      <div className="approval-list">
        <div>
          {member.profileComplete ? <Check size={18} /> : <Info size={18} />}
          <span>
            {member.profileComplete
              ? "Profile completed"
              : "Profile incomplete"}
          </span>
        </div>
        <div>
          {member.policyCurrent ? <Check size={18} /> : <Info size={18} />}
          <span>
            {member.policyCurrent
              ? "Policy acknowledged"
              : "Policy acknowledgement required"}
          </span>
        </div>
        <div>
          <Clock3 size={18} />
          <span>{suspended ? "Access suspended" : "Approval pending"}</span>
        </div>
      </div>
      <Button asChild variant="outline">
        <Link href="/pending-approval">Check access again</Link>
      </Button>
      <Link className="quiet-link" href="/account">
        Account settings
      </Link>
      <LocalLogout />
    </main>
  );
}
export function LocalLogout() {
  return (
    <div className="approval-help">
      <form action={localSignOut}>
        <Button type="submit" variant="outline">
          Sign out of Koonpinai
        </Button>
      </form>
    </div>
  );
}
export function MemberAccount({ member }: { member: MemberView }) {
  const [draft, setDraft] = useState({
    nickname: member.nickname,
    thaiName: member.thaiName,
    department: member.department,
    year: member.year,
  });
  return (
    <main id="main" className="account-page">
      <div
        onChange={(e) => {
          const { name, value } = e.target as HTMLInputElement;
          if (name === "year") setDraft((d) => ({ ...d, year: Number(value) }));
          else if (name in draft) setDraft((d) => ({ ...d, [name]: value }));
        }}
      >
        <AccountIdentity {...draft} access={member.status} />
        <MemberProfileForm member={member} />
      </div>
      <AccountList>
        <AccountLink
          href="/onboarding/policy"
          title="Sharing policy"
          detail={
            member.policyCurrent
              ? `Acknowledged, version ${POLICY_VERSION}`
              : "Needs your acknowledgement"
          }
          attention={!member.policyCurrent}
        />
      </AccountList>
      <form action={localSignOut} className="account-signout">
        <Button type="submit" variant="ghost">
          Sign out
        </Button>
      </form>
    </main>
  );
}
export function MemberAccessForm({
  member,
  self,
}: {
  member: Pick<
    MemberView,
    "id" | "nickname" | "displayName" | "status" | "role"
  >;
  self: boolean;
}) {
  const [state, action, pending] = useActionState(changeMemberAccess, {
    error: "",
  });
  return (
    <form
      className="access-row member-access-row"
      action={action}
      aria-label={`Manage access for ${member.nickname || member.displayName}`}
    >
      <span className="avatar">
        {(member.nickname || member.displayName)[0]}
      </span>
      <div>
        <strong>{member.nickname || member.displayName}</strong>
        <p>
          {member.role} · {member.status}
        </p>
        {state.error && (
          <p role="alert" className="form-error">
            {state.error}
          </p>
        )}
        {state.success && (
          <p role="status" className="form-notice">
            {state.success}
          </p>
        )}
      </div>
      <input name="memberId" type="hidden" value={member.id} />
      <fieldset className="access-actions">
        <legend className="sr-only">Account access controls</legend>
        <label>
          <span className="sr-only">
            Access status for {member.nickname || member.displayName}
          </span>
          <select
            name="status"
            defaultValue={member.status}
            disabled={self || pending}
          >
            <option value="approved">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </label>
        <Button type="submit" variant="outline" disabled={self || pending}>
          {pending ? "Saving…" : "Update access"}
        </Button>
      </fieldset>
    </form>
  );
}
