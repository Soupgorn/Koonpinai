// Field-by-field scoring of an import against the benchmark truth.

import type { ImportedClass } from "../../src/lib/timetable/import";

export const FIELDS = ["code", "name", "section", "day", "start", "end", "room"] as const;
export type Field = (typeof FIELDS)[number];

export interface CaseScore {
  id: string;
  expectedCount: number;
  actualCount: number;
  fieldsRight: Record<Field, number>;
  exact: number;
  misses: { index: number; field: Field; expected: string; actual: string }[];
}

const text = (s: string) => s.replace(/\s+/g, " ").trim();

/** Normalized value of one field, so that equal meanings compare equal. */
function normalize(field: Field, value: ImportedClass[Field] | undefined): string | null {
  if (value === undefined || value === null) return field === "day" ? null : "";
  if (field === "day") return String(value);
  if (field === "name") return text(String(value)).toUpperCase();
  if (field === "room") {
    const room = text(String(value));
    return room === "-" ? "" : room;
  }
  return text(String(value));
}

export function scoreCase(id: string, want: ImportedClass[], got: ImportedClass[]): CaseScore {
  const fieldsRight = Object.fromEntries(FIELDS.map(f => [f, 0])) as Record<Field, number>;
  const misses: CaseScore["misses"] = [];
  let exact = 0;
  want.forEach((expected, index) => {
    const actual = got[index];
    let all = true;
    for (const field of FIELDS) {
      const a = normalize(field, expected[field]);
      const b = actual ? normalize(field, actual[field]) : null;
      if (a !== null && b !== null && a === b) {
        fieldsRight[field]++;
      } else {
        all = false;
        misses.push({ index, field, expected: a ?? "", actual: b ?? "" });
      }
    }
    if (all) exact++;
  });
  return { id, expectedCount: want.length, actualCount: got.length, fieldsRight, exact, misses };
}

export function summarize(scores: CaseScore[]): {
  cases: number; classes: number; countRight: number; field: Record<Field, number>; exact: number;
} {
  const classes = scores.reduce((n, s) => n + s.expectedCount, 0);
  const field = Object.fromEntries(FIELDS.map(f => [
    f,
    classes ? scores.reduce((n, s) => n + s.fieldsRight[f], 0) / classes : 0,
  ])) as Record<Field, number>;
  return {
    cases: scores.length,
    classes,
    countRight: scores.filter(s => s.actualCount === s.expectedCount).length,
    field,
    exact: classes ? scores.reduce((n, s) => n + s.exact, 0) / classes : 0,
  };
}
