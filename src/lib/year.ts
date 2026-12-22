export const YEARS = [1, 2, 3, 4] as const;
export function yearLabel(year: number | null): string {
  return year === null ? "Year not set" : `Year ${year}`;
}
/** Short label shown in avatars: 1D for year 1, 2D for year 2. "?" until a year is set. */
export function yearBadge(year: number | null): string {
  return year === null ? "?" : `${year}D`;
}
type Person = { year: number | null; nickname: string };
/** Order for every list of people: year 1 first, then up. People without a year go last. Nickname breaks ties. */
export function byYear(a: Person, b: Person): number {
  return (a.year ?? Infinity) === (b.year ?? Infinity)
    ? a.nickname.localeCompare(b.nickname)
    : (a.year ?? Infinity) - (b.year ?? Infinity);
}

/** Thai academic year (B.E.) a date falls in. It starts in June, so January to May still belong to the year before. */
export function academicYear(now: Date = new Date()): number {
  const month = now.getUTCMonth() + 1;
  return now.getUTCFullYear() + 543 - (month >= 6 ? 0 : 1);
}
/** Study year guessed from a KMITL student-ID email such as 68011528@kmitl.ac.th (68 = entered in B.E. 2568).
 * Returns null unless it is plain 1 to 4: repeaters, transfers and continuing programmes pick their own. */
export function yearFromEmail(email: string | null, now: Date = new Date()): number | null {
  const match = /^(\d{2})\d{6}@kmitl\.ac\.th$/i.exec(email?.trim() ?? "");
  if (!match) return null;
  const year = academicYear(now) - (2500 + Number(match[1])) + 1;
  return year >= 1 && year <= 4 ? year : null;
}
