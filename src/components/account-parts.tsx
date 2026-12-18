import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { yearLabel } from "@/lib/year";

export type AccessState = "approved" | "pending" | "suspended" | "preview";

/** Approved is the normal state, so it gets no label. */
const accessLabel: Partial<Record<AccessState, string>> = {
  pending: "Waiting for approval",
  suspended: "Access suspended",
  preview: "Preview account",
};

/** The person as friends see them. Updates while the profile form is edited. */
export function AccountIdentity({
  nickname,
  thaiName,
  department,
  year,
  access,
}: {
  nickname: string;
  thaiName: string;
  department: string;
  year: number | null;
  access: AccessState;
}) {
  const name = nickname.trim();
  const label = accessLabel[access];
  return (
    <header className="account-identity">
      <span className="avatar avatar-large" aria-hidden="true">
        {name[0]?.toUpperCase() || "?"}
      </span>
      <div>
        <h1>
          {name || "Your nickname"}
          {thaiName.trim() && <span lang="th">{thaiName}</span>}
        </h1>
        <p>
          {department.trim() || "Your programme"}
          {year !== null && <>, {yearLabel(year)}</>}
        </p>
        {label && (
          <span className={`account-access account-access-${access}`}>
            {label}
          </span>
        )}
      </div>
    </header>
  );
}

export function AccountList({ children }: { children: ReactNode }) {
  return <ul className="account-list">{children}</ul>;
}

export function AccountLink({
  href,
  title,
  detail,
  attention = false,
}: {
  href: string;
  title: string;
  detail: string;
  attention?: boolean;
}) {
  return (
    <li>
      <Link href={href} className="account-row">
        <span>
          <strong>{title}</strong>
          <small className={attention ? "account-attention" : undefined}>
            {detail}
          </small>
        </span>
        <ChevronRight size={18} aria-hidden="true" />
      </Link>
    </li>
  );
}
