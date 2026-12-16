export interface DetectedTerm { name: string; start: string; end: string }

export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
export const bangkokDate = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(now);

/** The semester to offer the admin: unfinished and newer than the open one. */
export function nextTerm(terms: DetectedTerm[], current: { name: string; start: string } | null, today: string) {
  return terms.find(t => t.end >= today && (!current || (t.name !== current.name && t.start > current.start))) ?? null;
}
