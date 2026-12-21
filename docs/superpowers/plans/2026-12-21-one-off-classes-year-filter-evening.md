# One-off classes, Everyone year filter, after-16:00 view: implementation plan

Base: `main` at a6ed343. Read `AGENTS.md` first. It says "This is NOT the Next.js you know", so read
`node_modules/next/dist/docs/` before you touch any Next.js APIs. Do the work on a branch,
e.g. `feat/one-off-year-evening`, in three commits, one per part below. Never commit `.env*` files
(`.env.example` already has an unrelated local change) or `next-env.d.ts`.

Verification for every part: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and
Playwright desktop in Light and Dark.

---

## Part 1: Add class, "Every week" or "One date"

### What the user sees
In the Add/Edit class dialog (`src/components/my-timetable.tsx`, the `saveClass` form), add a
segmented control above "Weekday". Use the shared `.filters`/`.view-toggle` tray pattern from
AGENTS.md.

- **Every week** is the default and works exactly as today.
- **One date** replaces the Weekday select with a `type="date"` input. It defaults to today
  (Bangkok), with `min` = max(today, semester start) and `max` = semester end. The weekday comes
  from the date.

A one-off class looks like any other class card, with a small "One-off · 24 Dec" tag. It shows only
in the week that contains its date. The dialog description reads "Weekly class · Bangkok time" or
"One-off class · Bangkok time".

PDF import always creates weekly classes and does not change.

### Data (migration `0009`)
Main already has `0008_admin_member_management`. The unmerged `feat/year-auto-advance` branch also
uses 0008, so whichever lands second renumbers its migration.

Add a nullable column to `timetable_entries`:
```sql
ALTER TABLE timetable_entries ADD COLUMN on_date date;
ALTER TABLE timetable_entries ADD CONSTRAINT entry_on_date_weekday
  CHECK (on_date IS NULL OR extract(dow from on_date) = day);
DROP INDEX timetable_entries_duplicate;
CREATE UNIQUE INDEX timetable_entries_duplicate ON timetable_entries
  (member_id, course_name, course_code, section, day, start_time, end_time, room, on_date) NULLS NOT DISTINCT;
GRANT UPDATE(on_date) ON public.timetable_entries TO koonpinai_runtime;
```
- Schema (`src/db/schema.ts`): `onDate: date("on_date")`. Update the index definition to match, and
  add the meta snapshot and `_journal.json` entry the same way 0007 did.
- `scripts/portable/access.ts`: add `on_date` to the `GRANT UPDATE(...)` on `timetable_entries`, and
  to `allowed.timetable_entries` in `verifyAccess`.
- Test the migration on a throwaway `postgres:17` container: apply through 0009, run
  `configureAccess`, save weekly and dated entries through the runtime role, then confirm
  `verifyAccess` returns `runtimeSafe: true`. Never run it against `koonpinai-local-postgres`, which
  holds production data.

### Model and server
- `src/lib/types.ts`: `ClassSession.date?: string` (YYYY-MM-DD, absent = weekly).
- `src/lib/timetable/model.ts`: `entryFields` gets `date: dateString.optional()`. Refine: when
  `date` is set, `day` must equal its weekday. `conflicts(a, b)` becomes date-aware:
  - weekly vs weekly: same as today
  - weekly vs dated: compare by weekday
  - dated vs dated: only on the same date
  `sameClass` also compares `date`.
- `src/db/timetable-repository.ts` `saveEntry`:
  - Reject a date outside the semester or before today (Bangkok) with a new
    `TimetableError("date")`, and add a message for it in `timetableMessage`.
  - Write `onDate`. Include it in the duplicate check.
  - In the same transaction, delete this member's dated entries older than today (housekeeping,
    so they don't count toward the 200 limit).
- The snapshot mapping (line ~22) sets `date: e.onDate ?? undefined` and leaves out dated entries
  older than today.
- The admin path (`src/lib/auth/admin-actions.ts`) shares `saveEntry`, so it gets this for free.
  Check that it still typechecks.

### Where classes are read by weekday
Add `occursOn(session, date)` to `src/lib/schedule.ts`: true when `!session.date ||
session.date === date`. Give `daySessions(friend, day, date?)` an optional date that filters with it.
Then pass the real date at every caller:
- `getAvailability` (it already loops over dates)
- `src/lib/group-availability.ts` `groupAvailability` (it already gets `date`)
- `src/components/weekly-timetable.tsx` lines ~116, ~181, ~241: compute this week's date for each
  column from `useClock` and `addDays`, as `dateOn` does in `everyone-board.tsx`
- `src/components/everyone-board.tsx` line ~508 (Side by side) and the `all` list used for the
  time scale

### Tests
- Unit tests in `tests/student-timetable.test.ts` / `tests/schedule.test.ts`:
  - `occursOn`
  - date-aware `conflicts`
  - `entryInput` rejects a weekday/date mismatch
  - `getAvailability` sees a one-off only on its date
  - `groupAvailability` ignores a one-off on another date
- Playwright in `tests/browser/student-timetable.spec.ts`: add a one-off class in the sample
  fixture, check it shows this week with the tag, and check the date input enforces min/max.

---

## Part 2: Everyone page year filter

- In `src/components/everyone-board.tsx`, add a filter row "All years · Year 1 · Year 2 · Year 3 ·
  Year 4" next to the length control. Copy the markup and classes of
  `src/components/friends-directory.tsx` lines ~305–330 (`filters year-filters`, `aria-pressed`,
  `YEARS`, `yearLabel`).
- State: `const [year, setYear] = useState<number | "all">("all")`. Apply it before everything
  else:
  ```ts
  const inYear = friends.filter(f => year === "all" || f.year === year);
  ```
  Then use `inYear` in place of `friends` for `all`, `counted`, `nowMinute`, the people list and the
  exclude toggles. With a specific year, people whose year is unset are hidden.
- Empty state: when a year has nobody, show "No one in Year N has shared a timetable yet."
- Tests: a unit test isn't needed (the filter is trivial). Add a Playwright check in the Everyone
  spec: pick Year 2, and only Year 2 fixture people are listed. Add fixture years in
  `scripts/start-browser-fixture.mjs` data if the fixtures have none.

---

## Part 3: After 16:00 (after class) view

The user chose to show both a ranking of people and shared free times. The evening window is
**16:00–20:00**.

### UI
- Add a segmented control "All day / After 16:00" next to the year and length filters. It changes
  the window for both tabs ("This week" and "Side by side").
- When **After 16:00** is on:
  - `groupAvailability(..., from = 960, to = 1200)` is used for the suggestions ("Best times to
    meet" is renamed "Best times after class") and for the day bars. The time scale shows 16:00–20:00
    only.
  - The length control is hidden, and the shortest slot shown is 60 minutes (90 is too strict for a
    4-hour window). Keep the existing 70% `GROUP_AVAILABILITY_THRESHOLD`.
  - A new card **"Most free after class"** comes first.

### "Most free after class" logic
Add a pure function to `src/lib/group-availability.ts`, so it can be unit-tested:
```ts
export function eveningFreeTime(people: Friend[], dates: { day: number; date: string | null }[],
  from = 960, to = 1200): { friend: Friend; freeMinutes: number; freeDays: number; knownDays: number }[]
```
- Only count a person on a date where `hasSharedSchedule(friend, date)` is true; that adds to
  `knownDays`.
- Free minutes that day = window length minus the union of that person's classes that occur on that
  date (`occursOn` from Part 1), clipped to the window. Merge overlapping classes so overlaps don't
  count twice.
- `freeDays` = days where the person is free the whole window.
- Sort by `freeMinutes` desc, then `freeDays` desc, then nickname.
- People with `knownDays === 0` go out of the ranking. Show them in a muted line "No timetable for
  this week: …".
- The card shows the top 8: avatar, nickname, `yearLabel`, "Xh Ym free" (use the `span()` helper),
  and "N evenings fully free". It respects the year filter and the exclude toggles.

### Tests
- `tests/group-availability.test.ts` cases:
  - overlapping classes are counted once
  - a class from 15:00 to 17:00 is clipped to 16:00–17:00
  - days without a known schedule are excluded
  - a one-off on another date is ignored
  - the sort order
- Playwright: toggle After 16:00; the scale starts at 16:00 and the "Most free after class" card
  lists people.

---

## Out of scope / notes
- My Timetable itself has no "evening" view.
- The study-year auto-advance work is on the unmerged branch `feat/year-auto-advance` (a92de63).
  If it is merged first, the year filter reads the advanced year automatically through
  `projectStudent`, and nothing extra is needed here.
- Deploy order once merged: back up the production DB, run
  `account-db.ts migrate --approve-through=0009`, then deploy the image.
