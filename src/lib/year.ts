export const YEARS = [1, 2, 3, 4] as const;
export function yearLabel(year: number | null): string {
  return year === null ? "Year not set" : `Year ${year}`;
}
