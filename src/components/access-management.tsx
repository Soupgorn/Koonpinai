"use client";
import { useState } from "react";
import { yearBadge } from "@/lib/year";
import { AdminShell } from "./semester-admin";

type Access = "Pending" | "Approved" | "Suspended";
const initial: { id: string; name: string; thai: string; year: number; status: Access }[] = [
  { id: "1", name: "June", thai: "จูน", year: 3, status: "Pending" },
  { id: "2", name: "Mild", thai: "มายด์", year: 2, status: "Approved" },
  { id: "3", name: "Bean", thai: "บีน", year: 1, status: "Approved" },
];
export function AccessManagement() {
  const [people, setPeople] = useState(initial);
  const [notice, setNotice] = useState("");
  return (
    <AdminShell
      current="/admin/access"
      title="Access management"
      sample
      sampleNotice="Preview only · Sample accounts"
    >
      <section aria-label="Account access" className="access-list">
        {people.map((person, index) => (
          <div key={person.id} className="access-row">
            <span className={`avatar avatar-${(index % 4) + 1}`}>{yearBadge(person.year)}</span>
            <div>
              <strong>
                {person.name} <span lang="th">{person.thai}</span>
              </strong>
              <p>{person.status} · Preview account</p>
            </div>
            <label>
              <span className="sr-only">Access status for {person.name}</span>
              <select
                value={person.status}
                onChange={(e) => {
                  const status = e.target.value as Access;
                  setPeople(
                    people.map((p) =>
                      p.id === person.id ? { ...p, status } : p,
                    ),
                  );
                  setNotice(
                    `${person.name}: ${status.toLowerCase()}. No real access changed.`,
                  );
                }}
              >
                {["Pending", "Approved", "Suspended"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </div>
        ))}
      </section>
      {notice && (
        <p role="status" className="form-notice">
          {notice}
        </p>
      )}
    </AdminShell>
  );
}
