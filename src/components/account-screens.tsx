"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  Eye,
  Info,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";
import { YEARS, yearLabel } from "@/lib/year";
import { PROGRAMMES, isProgramme } from "@/lib/programme";
import { usePersonalPreview } from "./personal-preview-provider";
import { AccountIdentity, AccountLink, AccountList } from "./account-parts";
import { Button } from "./ui/button";
import { AppearanceSettings } from "./theme-provider";

function Steps({ step }: { step: number }) {
  const { profileCompleted, policyAccepted } = usePersonalPreview();
  const completed = [profileCompleted, policyAccepted, false];
  return (
    <div className="onboard-steps" aria-label={`Setup step ${step + 1} of 3`}>
      {["Your profile", "Sharing policy", "Access"].map((label, index) => (
        <span
          key={label}
          className={
            index === step ? "current" : completed[index] ? "complete" : ""
          }
        >
          <i>
            {index !== step && completed[index] ? (
              <Check size={12} />
            ) : (
              index + 1
            )}
          </i>
          {label}
        </span>
      ))}
    </div>
  );
}
export function Onboarding() {
  const { profile, setProfile, setProfileCompleted } = usePersonalPreview();
  const [draft, setDraft] = useState(profile);
  const router = useRouter();
  return (
    <main id="main" className="onboarding">
      <aside>
        <h1>Set up your profile</h1>
        <div className="onboard-preview">
          <span className="avatar avatar-large">
            {draft.nickname[0]?.toUpperCase() || "?"}
          </span>
          <div>
            <strong>
              {draft.nickname || "Your nickname"}{" "}
              <span lang="th">{draft.thaiName}</span>
            </strong>
            <span>{draft.department || "Your programme"}</span>
          </div>
        </div>
        <div className="aside-reassurance">
          <ShieldCheck size={23} />
          <p>
            Sharing requires policy acknowledgement and account approval.
          </p>
        </div>
      </aside>
      <form
        className="onboard-form"
        onSubmit={(e) => {
          e.preventDefault();
          setProfile({ ...draft, nickname: draft.nickname.trim() });
          setProfileCompleted(true);
          router.push("/onboarding/policy");
        }}
      >
        <Steps step={0} />
        <h2>Profile details</h2>
        <label className="field">
          <span>Nickname</span>
          <input
            required
            maxLength={40}
            autoComplete="nickname"
            value={draft.nickname}
            onChange={(e) => setDraft({ ...draft, nickname: e.target.value })}
            pattern=".*\S.*"
          />
        </label>
        <label className="field">
          <span>
            Thai name <small>(optional)</small>
          </span>
          <input
            lang="th"
            maxLength={60}
            value={draft.thaiName}
            onChange={(e) => setDraft({ ...draft, thaiName: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Programme</span>
          <select
            required
            value={isProgramme(draft.department) ? draft.department : ""}
            onChange={(e) => setDraft({ ...draft, department: e.target.value })}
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
          <select
            required
            value={draft.year ?? ""}
            onChange={(e) => setDraft({ ...draft, year: Number(e.target.value) })}
          >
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
        <p className="help">
          Use fictional details in this preview.
        </p>
        <Button type="submit">
          Continue to sharing policy
          <ArrowRight size={17} />
        </Button>
      </form>
    </main>
  );
}
export function SharingPolicy() {
  const { policyAccepted, setPolicyAccepted } = usePersonalPreview();
  const router = useRouter();
  return (
    <main id="main" className="onboard-single">
      <Steps step={1} />
      <h1>Timetable sharing policy</h1>
      <div className="policy-list">
        <div>
          <Users size={23} />
          <div>
            <strong>Visible to other KMITL users</strong>
            <p>
              Your nickname, programme, classes, and classroom details will be
              visible to other KMITL users.
            </p>
          </div>
        </div>
        <div>
          <CalendarDays size={23} />
          <div>
            <strong>Schedules, never live location</strong>
            <p>
              Availability comes from class times. It does not confirm
              attendance or show where you actually are.
            </p>
          </div>
        </div>
        <div>
          <Eye size={23} />
          <div>
            <strong>Review before sharing</strong>
            <p>
              You manage your own weekly classes and semester dates. Changes
              reset on reload in this development preview.
            </p>
          </div>
        </div>
        <div>
          <LockKeyhole size={23} />
          <div>
            <strong>You control your timetable</strong>
            <p>
              Only you can add, edit or delete your classes. Administrators
              can suspend accounts, not edit your timetable.
            </p>
          </div>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          router.push("/pending-approval");
        }}
      >
        <label className="policy-confirm">
          <input
            type="checkbox"
            required
            checked={policyAccepted}
            onChange={(e) => setPolicyAccepted(e.target.checked)}
          />
          <span>
            I understand the proposed sharing policy and acknowledge it for this
            interface preview.
          </span>
        </label>
        <Button disabled={!policyAccepted} type="submit">
          Continue to access preview
          <ArrowRight size={17} />
        </Button>
      </form>
    </main>
  );
}
export function PendingApproval() {
  const { policyAccepted, profileCompleted } = usePersonalPreview();
  return (
    <main id="main" className="approval">
      <Steps step={2} />
      <Clock3 className="approval-symbol" size={38} />
      <h1>Waiting for approval</h1>
      <div className="approval-list">
        <div>
          {profileCompleted ? <Check size={18} /> : <Info size={18} />}
          <span>
            {profileCompleted
              ? "Profile complete"
              : "Profile incomplete"}
          </span>
        </div>
        <div>
          {policyAccepted ? <Check size={18} /> : <Info size={18} />}
          <span>
            {policyAccepted
              ? "Policy acknowledged"
              : "Policy acknowledgement required"}
          </span>
        </div>
        <div>
          <Clock3 size={18} />
          <span>Preview only</span>
        </div>
      </div>
      <div className="approval-help">
        <strong>No request has been submitted.</strong>
      </div>
      <Button asChild>
        <Link href="/">
          View sample dashboard
          <ArrowRight size={17} />
        </Link>
      </Button>
      <Link className="quiet-link" href="/onboarding/policy">
        Review the sharing policy
      </Link>
    </main>
  );
}
export function AccountSettings() {
  const { profile, setProfile, policyAccepted } = usePersonalPreview();
  const [draft, setDraft] = useState(profile);
  const [notice, setNotice] = useState("");
  const update = (change: Partial<typeof draft>) => {
    setDraft({ ...draft, ...change });
    setNotice("");
  };
  return (
    <main id="main" className="account-page">
      <AccountIdentity {...draft} access="preview" />
      <form
        className="account-form"
        aria-label="Profile"
        onSubmit={(e) => {
          e.preventDefault();
          setProfile({ ...draft, nickname: draft.nickname.trim() });
          setNotice("Changes saved. They reset when you reload.");
        }}
      >
        <label className="field">
          <span>Nickname</span>
          <input
            required
            pattern=".*\S.*"
            maxLength={40}
            autoComplete="nickname"
            value={draft.nickname}
            onChange={(e) => update({ nickname: e.target.value })}
          />
        </label>
        <label className="field">
          <span>
            Thai name <small>(optional)</small>
          </span>
          <input
            lang="th"
            maxLength={60}
            value={draft.thaiName}
            onChange={(e) => update({ thaiName: e.target.value })}
          />
        </label>
        <div className="field-pair">
          <label className="field">
            <span>Programme</span>
            <select
              required
              value={isProgramme(draft.department) ? draft.department : ""}
              onChange={(e) => update({ department: e.target.value })}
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
            <select
              required
              value={draft.year ?? ""}
              onChange={(e) => update({ year: Number(e.target.value) })}
            >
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
        <p className="form-notice" role="status">
          {notice}
        </p>
        <Button type="submit">Save changes</Button>
      </form>
      <AppearanceSettings />
      <AccountList>
        <AccountLink
          href="/onboarding/policy"
          title="Sharing policy"
          detail={policyAccepted ? "Acknowledged" : "Needs your acknowledgement"}
          attention={!policyAccepted}
        />
        <AccountLink
          href="/pending-approval"
          title="Approval screen"
          detail="See what new members see while they wait"
        />
      </AccountList>
    </main>
  );
}
