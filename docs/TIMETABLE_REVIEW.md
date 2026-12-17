# Timetables and semesters

There is no timetable review and no PDF upload. Accounts need no approval: accepting the sharing policy opens the account. Administrators can still suspend an account (Access management).

- Sign-up: profile → sharing policy. Nothing is uploaded.
- Students add and edit their own classes at any time during the open semester, by hand or with the PDF import on `/my-timetable`. The PDF is read in the browser and is never uploaded.
- **Visibility rule:** a student sees other members' timetables only while they have at least one class in the open semester. Administrators follow the same rule. Members without classes see "Add your timetable first" instead of a list where everyone looks free.
- Pending and suspended accounts see no one else's timetable.
- An administrator opens a new semester on the **Semester** page (`/admin/semester`). That **permanently deletes** every timetable, every class and every older PDF upload. Everyone adds classes again.
- An administrator can correct the open semester's name or dates without deleting anything (migration 0004). "Check now" re-reads the KMITL OIA page.
- "Changed by student" and the review queue are gone.

## How the visibility rule is enforced

Migration `drizzle/0005_open_timetables.sql`:

- `timetable_owners(member_id, classes)` holds each student's class count. A trigger on `timetable_entries` keeps it current on insert, delete and cascade. The backfill runs as the migrator with `FORCE ROW LEVEL SECURITY` lifted for that one statement, then restored.
- `timetable_has_classes(uuid)` is a `SECURITY DEFINER` function. The restrictive policies on `student_timetables` and `timetable_entries` call it. Reading `timetable_owners` directly from a policy would recurse, and that table only lets each student read their own row.
- The runtime role can read its own count only. It cannot write counts.
- The `*_verified` policies from 0003 and 0004 are removed. Own rows, the admin semester counts (`app.term_count`) and the approval checks are unchanged.

## Kept for rollback

`timetable_submissions`, `members.verified_term_id` and their grants stay in the schema. Nothing writes them now. Opening a semester still clears `timetable_submissions`, so old PDFs do not remain. Database backups taken before this change still contain them.

## Deploying (in this order)

1. Back up the database.
2. Apply the migration with the migration credential: `npm run db:migrate -- --approve-through=0005`. The image fails its health check without it.
3. Deploy the image and update `artifactSha256` in the runtime manifest.

The sharing policy text changed. The version is `2026-12-17-student-v5`, so everyone accepts it again; accounts that were still pending become active when they do.

## Suggested semester dates

The web app reads <https://oia.kmitl.ac.th/incoming-programs/> about 10 seconds after start and then daily, and pre-fills "Open a new semester" with the next unfinished term it lists. It never opens a semester or deletes anything by itself; the administrator checks the dates (they can be edited), ticks the confirmation and submits. The result is kept in memory only. The page is written for exchange students and lists no summer term, so type those in.
