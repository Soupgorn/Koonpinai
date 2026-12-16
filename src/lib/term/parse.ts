import { isDate, termKey, termName, type DetectedTerm, type TermNumber } from "./model";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY = 86_400_000;
const LINE = /Semester\s+([1-3])\/(20\d\d)\s*:\s*([A-Z][a-z]+ \d{1,2}, \d{4})\s*[–—-]\s*([A-Z][a-z]+ \d{1,2}, \d{4})/g;

function iso(text: string) {
  const [, month, day, year] = /^(\w+) (\d+), (\d+)$/.exec(text)!;
  const value = `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isDate(value) ? value : null;
}

/** Reads "Semester N/YYYY: Month D, YYYY – Month D, YYYY" lines (CE years). */
export function parseTerms(html: string): DetectedTerm[] {
  const text = html.replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;|\u00a0/g, " ")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&#8212;|&mdash;/g, "—")
    .replace(/[^\S\n]+/g, " ");
  const found = new Map<string, DetectedTerm>();
  for (const [, n, year, from, to] of text.matchAll(LINE)) {
    const start = iso(from), end = iso(to);
    if (!start || !end) continue;
    const days = (Date.parse(end) - Date.parse(start)) / DAY;
    if (days < 56 || days > 210) continue;
    const number = Number(n) as TermNumber, be = Number(year) + 543;
    found.set(termKey(be, number), { key: termKey(be, number), name: termName(be, number), start, end });
  }
  return [...found.values()].sort((a, b) => a.start.localeCompare(b.start));
}
