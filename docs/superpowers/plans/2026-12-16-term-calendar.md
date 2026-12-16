# Central Term Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** วันเปิด/ปิดเทอมกลางมาจากหน้า OIA, admin กดยืนยันก่อนเริ่มเทอมใหม่ แล้วตารางเก่าถูกลบ

**Architecture:** A pure parser in `src/lib/term/` feeds a daily in-process reader that only writes "detected terms". A separate admin-only repository owns the single active term and the rollover delete. Timetable reads take the semester from the active term.

**Tech Stack:** Next.js 16.4.6, TypeScript, Drizzle, PostgreSQL 17 with forced RLS, Zod, `node:test` via `tsx`. No new dependencies.

**Spec:** [2026-12-16-term-calendar-design.md](../specs/2026-12-16-term-calendar-design.md)

## Global Constraints

- Node 24. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (`AGENTS.md`).
- Source URL, constant in code: `https://oia.kmitl.ac.th/incoming-programs/`
- Read at server start and every 24 hours; the reader never changes the active term and never deletes.
- A detected term is accepted only if both dates are real, start < end, and length is 8 to 30 weeks (56–210 days). Manual admin entry is exempt from the length rule.
- Displayed name: `Semester N / (YYYY+543)`. Term key: `"<BE year>/<N>"`, N = 1, 2 or 3 (3 = summer).
- The first term ever set deletes nothing. Editing the active term deletes nothing. Only "start new term" deletes `student_timetables` (entries cascade), for every member.
- No admin ability to edit another member's classes. No PostgreSQL functions (`scripts/portable/database.ts` rejects them).
- Bangkok time for every "today" comparison. UI copy is English, matching the app.
- Never edit migrations 0000–0002. No policy version bump.
- Work on branch `feat/term-calendar`. `package-lock.json` already has an unrelated change: never stage it.

## Review Focus

1. Page still lists finished terms → they are not offered as "new" (Task 1).
2. Two admin tabs both confirm "start new term" → the second is rejected and deletes nothing (Task 3).
3. A student saves from a tab opened before the rollover → rejected, no old class reappears (Task 3).
4. Page answers 200 with a maintenance or redesigned page → previous detected terms stay, error recorded (Task 2).
5. Rollover on the last day of the running term, around midnight → the "still running" warning follows Bangkok dates (Task 4).

---

### Task 1: Parser and term rules

**Files:**
- Create: `src/lib/term/model.ts`, `src/lib/term/parse.ts`
- Test: `tests/term-parse.test.ts`, `tests/fixtures/oia-incoming.html`

**Interfaces:**
- Produces:
  - `interface DetectedTerm { key: string; name: string; start: string; end: string }` (dates `YYYY-MM-DD`)
  - `interface ActiveTerm extends DetectedTerm { revision: number }`
  - `termKey(yearBE: number, number: 1|2|3): string`, `termName(yearBE: number, number: 1|2|3): string`
  - `pendingTerms(detected: DetectedTerm[], active: ActiveTerm | null, today: string): DetectedTerm[]`
  - `termInput` (Zod, strict): `{ year: int 2500–2700, number: 1|2|3, start, end, expectedRevision: int ≥ 0 }`, start ≤ end; `editInput`: `{ name: 1–100, start, end, expectedRevision }`
  - `parseTerms(html: string): DetectedTerm[]`, sorted by `start`

- [ ] **Step 1: Create the branch and fixture.** `git checkout -b feat/term-calendar`. Save the two `<h4>` "Semester …" lines of the live page, with their surrounding `<span>`/`<i>` markup, plus the heading "KMITL Academic Calendar 2026", into the fixture.
- [ ] **Step 2: Write failing tests**

```ts
const a = { key: "2569/1", name: "Semester 1 / 2569", start: "2026-06-29", end: "2026-11-07" };
const b = { key: "2569/2", name: "Semester 2 / 2569", start: "2026-11-30", end: "2027-04-03" };
test("reads both terms from the OIA markup", () => assert.deepEqual(parseTerms(fixture), [a, b]));
test("accepts &#8211;, &ndash;, a literal dash and &nbsp;", () => { /* each variant of one line yields [a] */ });
test("drops impossible, reversed, too short and too long terms", () => {
  // February 30; end before start; 55 days; 211 days => []
});
test("unrelated page yields nothing", () => assert.deepEqual(parseTerms("<h1>Maintenance</h1>"), []));
test("only terms newer than the active one are pending", () => {
  assert.deepEqual(pendingTerms([a, b], { ...b, revision: 1 }, "2026-12-16"), []);
  assert.deepEqual(pendingTerms([a, b], { ...a, revision: 1 }, "2026-12-16"), [b]);
  assert.deepEqual(pendingTerms([a, b], null, "2026-12-16"), [b]); // first setup: not yet ended
});
```

- [ ] **Step 3: Run** `npx tsx --test tests/term-parse.test.ts` — expect FAIL (module not found).
- [ ] **Step 4: Implement.** Strip tags, decode the entities above, then match
  `/Semester\s+([1-3])\/(20\d\d)\s*:\s*([A-Z][a-z]+ \d{1,2}, \d{4})\s*[–—-]\s*([A-Z][a-z]+ \d{1,2}, \d{4})/g`. The year in the page is CE. Build ISO dates from a month table (not `Date.parse`) and verify by round-trip. `pendingTerms` with an active term: `key` differs and `start > active.start`.
- [ ] **Step 5: Run tests** — PASS. **Commit** `feat(term): parse OIA semester dates`.

### Task 2: Storage, migration 0003 and the daily reader

**Files:**
- Modify: `src/db/schema.ts`, `src/instrumentation.ts`, `scripts/portable/access.ts`, `scripts/portable/database.ts` (`applicationTables`), `scripts/database-backup.ts` (evidence table list, order by `id`), `src/db/audit.ts` (table and grantee lists)
- Create: `drizzle/0003_term_calendar.sql` (+ meta), `src/db/term-repository.ts`, `src/lib/term/sync.ts`
- Test: `tests/term-sync.test.ts`

**Interfaces:**
- Consumes: `parseTerms`, `DetectedTerm`
- Produces:
  - tables `academic_term(id smallint PK CHECK id=1, term_key text, name text, start_date date, end_date date, revision int, updated_at)` and `term_source(id smallint PK CHECK id=1, terms jsonb, attempted_at, succeeded_at, error text)`
  - `interface TermSource { terms: DetectedTerm[]; attemptedAt: string|null; succeededAt: string|null; error: string|null }`
  - `createTermRepository(db)` → `{ getSource(): Promise<TermSource>; recordSuccess(terms, at: Date): Promise<void>; recordFailure(code: string, at: Date): Promise<void> }`; `getTermRepository()` in `src/db/index.ts`
  - `syncTerms(deps: { fetch: typeof fetch; repo; now?: () => Date }): Promise<{ ok: boolean; error: string|null }>`
  - `startTermSync(): void` (idempotent through a `globalThis` symbol)

- [ ] **Step 1: Write failing tests** with a fake `repo` and `fetch`:

```ts
test("success stores parsed terms", ...);                 // recordSuccess called with 2 terms
test("200 maintenance page records NO_TERMS_FOUND and never calls recordSuccess", ...);
test("HTTP 500 records HTTP_500", ...);
test("thrown or aborted fetch records FETCH_FAILED and does not throw", ...);
test("body over 2 MB records RESPONSE_TOO_LARGE", ...);
```

- [ ] **Step 2: Run** `npx tsx --test tests/term-sync.test.ts` — FAIL.
- [ ] **Step 3: Implement `syncTerms`** with `AbortSignal.timeout(15_000)`, `redirect: "error"`, and a 2 MB limit enforced while reading the stream.
- [ ] **Step 4: Schema and migration.** Add both tables to `schema.ts` with `.enableRLS()`, run `npm run db:generate -- --name=term_calendar`, then append to the SQL, following the style of 0002:
  - `FORCE ROW LEVEL SECURITY` on both; revoke from `PUBLIC`, `anon`, `authenticated`
  - `GRANT SELECT, INSERT` on both to `koonpinai_runtime`; `UPDATE` on every column except `id`; `GRANT DELETE ON student_timetables`
  - `academic_term`: select `USING (true)`; insert and update only for an active admin
  - `term_source`: select, insert, update `true` (the reader has no member identity)
  - `student_timetables` delete policy, and additional select policies on `student_timetables` and `timetable_entries`: active admin **and** `current_setting('app.term_rollover', true) = 'on'`

  "Active admin" = a `members` row with `id = app.member_id`, `role='admin'`, `status='approved'`, profile completed and current `app.policy_version`.
- [ ] **Step 5: Repository and startup.** `recordFailure` leaves `terms` and `succeeded_at` untouched. In `register()`, when `NEXT_RUNTIME === "nodejs"`, `DATABASE_URL` is set and UI preview is off, dynamically import and call `startTermSync()`: first run after 10 s, then every 24 h, both timers `unref()`ed, never awaited, errors logged as a code only.
- [ ] **Step 6: Operator scripts.** Add the two tables, their grants and their allowed UPDATE columns to `access.ts` (`student_timetables` also gains DELETE), and the table names to the three list files.
- [ ] **Step 7: Run** `npm run typecheck && npm test` — PASS. **Commit** `feat(term): store detected terms and read OIA daily`.

### Task 3: Active term, rollover, and timetable reads

**Files:**
- Modify: `src/db/term-repository.ts`, `src/db/timetable-repository.ts`, `src/lib/timetable/model.ts`, `src/lib/timetable/actions.ts`, `scripts/rehearse-student-timetables.ts` (`files.length` 3 → 4, and apply through `0003` after its 0002 checks, before using the repository), `scripts/rehearse-compose.ts` and `scripts/rehearse-selfhost.ts` (`0002` → `0003` wherever the database is used afterwards)
- Test: `tests/term-database.test.ts`

**Interfaces:**
- Consumes: `ActiveTerm`, `termInput`, `editInput`, `termKey`, `termName`
- Produces:
  - on the term repository: `getActive(): Promise<ActiveTerm|null>`, `rolloverImpact(actorId): Promise<{members: number; classes: number}>`, `startTerm(actorId, input: unknown): Promise<ActiveTerm>`, `editTerm(actorId, input: unknown): Promise<ActiveTerm>`; failures throw `TimetableError("access" | "conflict" | "missing")`
  - `entryInput` gains `term: z.string().max(10).optional()`
  - `projectStudent(member, timetable, storageReady = true, term: ActiveTerm | null = null): Friend` — `semester` is `term ?? timetable.semester ?? null`
- `saveTerm` stays on the repository for the existing rehearsal scripts only (the server action is removed in Task 5).

- [ ] **Step 1: Write the DB test**, skipped unless `TERM_TEST_DB_URL` is set, refusing any host but `127.0.0.1`. Setup on an empty database as superuser: create `koonpinai_runtime` and `koonpinai_migrator` (LOGIN, no special attributes), `executeReviewedMigrations(client, "0003")`, `configureAccess`, `verifyAccess`; then connect as runtime. Insert an admin, a member, a pending and a suspended member.

```ts
// member: startTerm / editTerm reject "access"; raw DELETE on student_timetables removes 0 rows,
//         even after set_config('app.term_rollover','on')
// admin without the flag: raw DELETE removes 0 rows of other members
// first startTerm (expectedRevision 0) keeps all 4 timetables, revision 1
// editTerm keeps all rows and the key
// rolloverImpact equals {members: 4, classes: 4}, counting pending and suspended
// startTerm with a later key deletes all rows of both tables
// same input again => "conflict", and a class added in between survives
// startTerm with the current key or an earlier start => "conflict"
// saveEntry with term "2569/1" after rollover to "2569/2" => "conflict", nothing inserted
// saveEntry with the current key and revision 0 creates the timetable row and the class
// listShared: semester equals the active term; a member without a row has published=false
// admin still cannot saveEntry/deleteEntry on another member's class
```

- [ ] **Step 2: Run it**

```powershell
docker run -d --rm --name koonpinai-term-test -e POSTGRES_PASSWORD=local-test-only -p 127.0.0.1:55439:5432 postgres:17
```
```powershell
$env:TERM_TEST_DB_URL = "postgresql://postgres:local-test-only@127.0.0.1:55439/postgres"; npx tsx --test tests/term-database.test.ts
```

Expected: FAIL (`startTerm` is not a function). Use a fresh container for each run.

- [ ] **Step 3: Implement term writes.** Each runs in one transaction with the same `set_config` actor context as `asActor`, checks the actor is an active admin, and takes `pg_advisory_xact_lock(hashtext('koonpinai.term'))`. `startTerm`: compare `expectedRevision` (0 = none), require a different key and later start, upsert, and if a term already existed set `app.term_rollover` and run an unqualified `DELETE FROM student_timetables`.
- [ ] **Step 4: Implement timetable side.** `saveEntry` takes `pg_advisory_xact_lock_shared` on the same key first; if a term is active, `data.term` must equal its key (`"conflict"`), and a missing timetable row with `revision === 0` is inserted from the term. `getOwn` and `listShared` report the active term as `semester`. In `actions.ts`, adding a class (no `id`) with no active term returns `"Waiting for an admin to set the semester."`
- [ ] **Step 5: Run the DB test, `npm test`, `npm run typecheck`** — PASS. Stop the container with `docker stop koonpinai-term-test`. **Commit** `feat(term): admin rollover and central semester`.

### Task 4: Admin panel

**Files:**
- Create: `src/components/term-panel.tsx`, `src/lib/term/actions.ts`
- Modify: `src/app/admin/page.tsx`, `src/components/admin-dashboard.tsx`, `src/lib/term/model.ts`
- Test: `tests/term-panel.test.ts`

**Interfaces:**
- Produces:
  - `termStillRunning(active: ActiveTerm, now: Date): boolean` (Bangkok date ≤ `end`)
  - actions `checkTermsNow()`, `previewNewTerm()`, `startNewTerm(input)`, `editActiveTerm(input)`, each calling `requireAdmin()` first, returning `{ error: string; ... }`, and `revalidatePath("/", "layout")` on success
  - `<TermPanel active source impact sample />` with `impact: {members, classes}`

- [ ] **Step 1: Write failing tests**

```ts
test("running through the last Bangkok day", () => {
  const t = { ...a, revision: 1 };                                   // end 2026-11-07
  assert.equal(termStillRunning(t, new Date("2026-11-07T16:59:00Z")), true);
  assert.equal(termStillRunning(t, new Date("2026-11-07T17:00:00Z")), false);
});
// renderToStaticMarkup(TermPanel):
// pending term        -> contains "New semester waiting for confirmation" and "Start new semester"
// nothing pending     -> no waiting text; "Start new semester" still offered (manual entry)
// source.error        -> shows "Couldn’t read the OIA page" and the last success time
// detected dates differ for the active key -> shows both ranges
// no active term      -> "Set first semester", and says no classes will be deleted
```

- [ ] **Step 2: Run** `npx tsx --test tests/term-panel.test.ts` — FAIL.
- [ ] **Step 3: Implement** with the existing `Button`, `Dialog` and `field` styles (see `my-timetable.tsx`). The confirm dialog text: `This deletes {classes} classes for {members} members and can't be undone.`, plus `The current semester hasn't ended yet.` when `termStillRunning`. Selecting a detected term prefills year, number and dates; all stay editable. In preview mode actions are disabled.
- [ ] **Step 4: Run tests, `npm run lint`, `npm run typecheck`** — PASS. **Commit** `feat(term): admin semester panel`.

### Task 5: Student UI, preview, docs

**Files:**
- Modify: `src/components/my-timetable.tsx`, `src/lib/timetable/actions.ts`, `src/components/account-screens.tsx:161`, `src/components/member-account.tsx:196`, `src/components/weekly-timetable.tsx:58`, `src/lib/friends-repository.ts`, `tests/browser/student-timetable.spec.ts`, `scripts/rehearse-student-browser.ts`, `docs/DATABASE_FIRST.md`, `README.md`, `docs/VM_CI_CD.md`
- Test: `tests/student-timetable.test.ts`

**Interfaces:**
- Consumes: `projectStudent(..., term)`, `entryInput.term`; `Friend.semester` carries `key` for the client (`Semester.key?: string` in `src/lib/types.ts`)

- [ ] **Step 1: Write a failing test**: `projectStudent(member, null, true, term)` has `semester.key === "2569/2"`, `published === false`, and `getAvailability` returns `no-schedule`; the empty weekly timetable without a semester says `Waiting for an admin to set the semester.`
- [ ] **Step 2: Run** `npx tsx --test tests/student-timetable.test.ts` — FAIL.
- [ ] **Step 3: Implement.** Remove the semester button, form, state, `saveSemester` and the server action `saveTimetableTerm` in `actions.ts`. Send `term: current.semester?.key` with each class save. `getFriends`/`getMyTimetable` pass `getTermRepository().getActive()`, treating a missing table (`42P01`) as `null`. Preview mode gives "my timetable" the sample semester from `src/lib/data.ts`.
- [ ] **Step 4: Copy and docs.** Replace both sentences about students managing semester dates with wording that an admin sets them. Update the database-first statement in `DATABASE_FIRST.md` and `README.md`. In `VM_CI_CD.md` add the order: back up → build images → `migrate --approve-through=0003` → `access` → `deploy-vm.sh` → admin sets the first semester.
- [ ] **Step 5: Update the two browser scripts** to drop the "Set semester" steps.
- [ ] **Step 6: Verify** `npm test && npm run typecheck && npm run lint && npm run build`, then `npm run test:e2e` — all PASS. **Commit** `feat(term): students use the central semester`.

---

Not part of this plan, each needs separate approval: running migration 0003 on any real database, and deploying.
