export const PROGRAMMES = [
  "Computer Engineering",
  "Computer Engineering (International)",
  "Computer Engineering (Continuing)",
  "Computer Engineering and Cyber Security",
  "Information Technology",
  "Industrial Education (Computer Technology)",
] as const;
export type Programme = (typeof PROGRAMMES)[number];
export function isProgramme(value: string): value is Programme {
  return (PROGRAMMES as readonly string[]).includes(value);
}
