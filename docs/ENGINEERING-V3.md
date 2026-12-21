# Koonpinai engineering V3

Baseline: `origin/main` at `1a89ca081edc4979ad58bd11d0e577690995b744`. Work is isolated on `feat/engineering-v3`; production is outside scope.

## Availability policy

Everyone uses the shared directory's eligibility and privacy checks. All selected directory members form the denominator, including members whose timetable is missing, inaccessible, or outside its semester on that Bangkok date. Only a shared schedule valid on that date can count as available. A published empty timetable is known; an absent timetable is not.

The overview displays Monday through Friday in the current Bangkok week. It calculates exact intervals from class boundaries, counts overlapping classes once per member, and only combines adjacent intervals with the same busy members. A window qualifies at `ceil(eligible × 0.7)` confirmed available; zero eligible members never qualify. The duration filters further narrow qualifying windows. No weekend classes are deleted or hidden from personal or friend timetables.

## Admin access and consent

Manage profiles, access and schedules from **Admin → Account access → member**. Real accounts must explicitly allow administrator schedule editing in Account Settings. Existing sharing acknowledgement does not grant this access. Manual members have no login identity; they stay private until sharing is confirmed. Deactivation preserves timetable records, hides the member from the shared directory and revokes app sessions. Audit rows store actor and target IDs, actions, timestamps and field names, never field contents or credentials.

The managed-member PostgreSQL regression is opt-in. Migrate a disposable PostgreSQL database named `koonpinai_admin_test` and set `ADMIN_TEST_DATABASE_URL` to its loopback owner connection. Run `npx tsx --test tests/admin-managed-database.test.ts`. The test switches to the runtime role for exercising policies and removes its test data.

## Deployment handoff — not deployed

- **Source:** `Soupgorn/Koonpinai`, branch `feat/engineering-v3`, implementation commit `f8536c1`. Build the reviewed Git commit on Node 24 with the checked-in lockfile. No new environment variables, SSO settings, or secrets are required by the application.
- **Database:** Take and verify a backup. Apply the existing migration chain in journal order through `0008_admin_member_management.sql` using the migration identity before starting this version. Check runtime role grants, row-level policies and the ledger. Migration 0008 preserves existing member/schedule records. Existing users remain opted out of administrator timetable editing.
- **Acceptance:** Rehearse with isolated data, then check health, an authorized login, the consent gate, timetable sharing, and audit creation before allowing production traffic. No real KMITL SSO or production database was used for V3 verification. The portable access setup passed in isolation, but the legacy portable backup projection rejects application routines and does not yet recognize the new audit table. Use a separately verified backup and recovery path before deployment; do not bypass the portable backup guard.
- **Rollback:** Keep a reviewed rollback build and a verified pre-migration restore point. Rehearse the rollback against the migrated schema, especially after creating manual members with no OIDC identity. Do not reverse nullable identity columns or restore over newer writes without reconciling those records. See [the self-hosted backup and rollback procedure](SELF_HOSTED_POSTGRES.md).

## Task status

“Verified” below refers to the stated local evidence, not approval to deploy.

| ID | Status | Evidence / remaining work |
|---|---|---|
| T01 | Verified | Fetched `origin/main`, checked the working tree and fast-forwarded the isolated branch to the release baseline. |
| T02 | Verified | Located the prior unanimous/one-exception filter and five-minute sampling in Everyone. |
| T03 | Verified | Unit tests cover the 70% threshold, round-up and zero eligible members. |
| T04 | Verified | Playwright desktop and mobile verify counts and percentage in both themes. |
| T05 | Verified | Unit tests cover unknown denominator, published empty schedules and semester boundaries. Isolated SQL tests cover private and shared manual records. |
| T06 | Verified | Everyone overview and day chooser show Monday–Friday; schedule records are unchanged. |
| T07 | Verified | Isolated runtime tests cover consent checks, managed class creation and cross-target edit/delete denial. The authenticated admin editor UI was not tested in a browser. |
| T08 | Verified at repository | Isolated runtime test saves nickname/display name and rejects immutable identity fields. Authenticated browser save not exercised. |
| T09 | Verified at repository | Isolated runtime test saves the supported profile fields and denies edits from a non-admin. Authenticated browser save not exercised. |
| T10 | Verified | Isolated runtime tests create private and consent-confirmed manual members, with no sign-in identity. |
| T11 | Verified | Isolated runtime tests cover self-lockout denial, timetable hiding and session revocation. |
| T12 | Verified | Audit writes, ordinary-member denial, runtime RLS, and restore grants exercised in isolated PostgreSQL. |
| T13 | Verified | Playwright covers the direct keyboard-operable toggle. |
| T14 | Verified | Desktop/mobile Playwright covers reveal origin, duration, radius, rapid clicks and fallback. |
| T15 | Verified | Desktop/mobile Playwright covers preference persistence, System changes and route consistency. |
| T16 | Verified | Compact layout retains search and filters, persists and syncs across tabs. Desktop/mobile. |
| T17 | Verified | Compact grid uses available container width and exposes the selector on phones. |
| T18 | Verified | Scoped directory crossfade and stable controls. Browser checks preserve the filter, search and selected layout. |
| T19 | Verified | Targeted desktop/mobile tests cover direction, back navigation and reduced motion. |
| T20 | Verified | Desktop test covers orientation, class count and persistence; phones keep the agenda. |
| T21 | Verified | Playwright computed-style checks confirm exactly one search outline in both themes. |
| T22 | Verified | Add class opens the existing editor; desktop/mobile Playwright tested create/edit/delete in the safe preview. |
| T23 | Blocked | Older visual snapshots differ and need review. Full browser regression did not finish; see notes below. |
| T24 | Blocked | No final acceptance until remaining regression, authenticated browser checks and backup rehearsal pass. No deployment was requested. |

The first workers inherited GPT-6.2 Sol. After the operator changed the model policy, all new workers were explicitly GPT-6.1 Terra (admin completion/QA and independent UI review). The lead remained GPT-6.2 Sol. Work was parallel where files and test fixtures did not conflict.

## Verification notes

- Final checks: `npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test`: 140 passed, 3 opt-in cases skipped. The managed-member PostgreSQL case passed in a separate isolated run.

- PostgreSQL 17: applied migrations 0000–0008 in a disposable loopback instance, verified restored grants, and passed `tests/admin-managed-database.test.ts` as the scoped runtime role. Temporary database containers were removed.
- Chromium: passing targeted desktop/mobile runs covered Everyone, theme preference and reveal, Friends density/search, page navigation, and the student editor. The final desktop rerun passed four tests including horizontal class geometry after delaying orientation controls until hydration. Desktop broad theme/accessibility sweep passed. The mobile broad sweep timed out; focused mobile cases passed on rerun.
- Viewport smoke: 42 route/theme/width combinations across 320, 375, 430, 768, 1024, 1440 and 1920px for Friends, Everyone and My Timetable. No document overflow, JS errors or reported axe violations in the sampled routes. This smoke run preceded the final mobile layout selector and timetable hydration refinements, both exercised separately in Playwright.
- The old screenshot baseline differed on Friends after the control layout changed. It was not regenerated or approved. The broad browser rerun was stopped after its shared local server exited. Keep the screenshot review and authenticated admin UI flow open before release.
