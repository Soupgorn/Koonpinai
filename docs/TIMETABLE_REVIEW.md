# Timetable verification

- Sign-up: profile → sharing policy → upload the KMITL PDF (`/verify`) → administrator review (`/admin/verification`).
- Nothing is required until an administrator opens the first semester. Opening a semester **permanently deletes** every timetable, class and submission from before it (including those entered before the first semester), so everyone, including approved students, uploads again. Only the old semester names and dates remain.
- An administrator can correct the open semester's name or dates without deleting anything (migration 0004), and "Check now" re-reads the OIA page.
- The PDF is stored in `timetable_submissions.file` only while pending (max 5 MB) and cleared on every decision. Database backups taken meanwhile still contain it.
- "Changed by student" is reported by the browser. The reviewer must compare with the PDF.
- After approval a student can edit classes without another review.

## Deploying (in this order)

1. Back up the database.
2. Apply the migration with the migration credential: `npm run db:migrate -- --approve-through=0003`. The new image fails its health check without it.
3. In the nginx site for Koonpinai, set `client_max_body_size 6m;` (the default of 1 MB rejects the upload), then `sudo nginx -t && sudo systemctl reload nginx`. Any proxy in front needs the same limit.
4. Deploy the image and update `artifactSha256` in the runtime manifest.

The sharing policy version changed to `2026-12-16-student-v4`, so every user must acknowledge it again. The previous image refuses to show timetables to people who accepted the new version, so a rollback needs them to acknowledge again.

## Suggested semester dates

The web app reads <https://oia.kmitl.ac.th/incoming-programs/> about 10 seconds after start and then daily, and pre-fills "Open a new semester" with the next unfinished term it lists. It never opens a semester or deletes anything by itself; the administrator checks the dates (they can be edited), ticks the confirmation and submits. The result is kept in memory only. The page is written for exchange students and lists no summer term, so type those in. No migration is needed.
