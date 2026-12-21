# Engineering V4 handoff

- Repository: `Soupgorn/Koonpinai`
- Branch: `feat/engineering-v4`
- Baseline: `9d43fb4`
- Scope: local development and local test fixtures only. No SSO configuration, deployment, remote push, or production writes.
- Runtime and build: Node 24, `npm ci`, then `npm run build`.
- Dependencies, environment changes and migrations: none added.
- Health checks: check Friends view switching, profile navigation, timetable orientation, and the admin shell in light and dark. Verify role changes and audit records in an isolated database before promoting.
- Rollback: redeploy the baseline artifact if an operator later promotes this branch. Review role grants recorded in the admin audit log separately; reverting UI code does not revoke roles.

## Implementation notes

- Friends view switches now interpolate card geometry, not just group opacity. Timetable orientation animates opacity, transform and scale. Both honor reduced motion.
- The compact grid keeps nickname, availability and current class, with a responsive density limit. Existing filters, URL destinations and persisted view preference remain.
- Reused the shared Input, Button, Dialog, dark/light tokens, existing role-change database function and existing audit log. No animation package was added; CSS and browser-native animations cover these changes.
- The role grant path must stay server-side and retain the eligibility checks even if the dialog is bypassed.

## Acceptance tracking

Only mark changes verified against completed checks. Existing code inspected but not exercised is not verified.

| IDs | Review status |
|---|---|
| T01, T03, T26 | Upstream baseline and component/motion inventory confirmed; native platform retained. |
| T02, T08, T19–T25 | Compact Grid and shared search implemented; browser checks cover layouts, preference and focus. |
| T11–T12 | No duplicate admin status identified on the existing friend profile; management behavior retained. |
| T13–T18 | Admin shell and account work reviewed separately from authenticated promotion verification. |
| T30, T33, T40, T46 | Directory layout morph and timetable entrance implemented; Playwright checks motion enabled and reduced. |
| T04–T07, T09–T10, T27–T29, T31–T32, T34–T39 | Existing tokens, controls and motion retained where suitable; not all V4 master-system and motion variants migrated or separately verified. |
| T41–T45, T47–T50 | Do not treat a preview browser pass or successful build as full acceptance. End-to-end role changes, exhaustive visual baselines and profiling require separate evidence. |

## Local evidence

- Preview Chromium: 14 passed, 2 skipped (desktop-only timetable controls) for directory, navigation and motion. Separate keyboard member-search run: 2 passed. Motion tests observed card transforms in flight and verified no animation with reduced motion.
- Broader theme run: 19 passed, 2 skipped, 1 desktop navigation timeout. Both themed screenshot/axe scenarios passed in that run. A subsequent retry lost its shared fixture server before completion; do not count that retry as a visual baseline.
- Unit suite: 142 passed, 3 opt-in skips with a temporary directory outside the checkout.
- Discardable loopback PostgreSQL 17: managed-member suite passed under the runtime role, covering actor/target checks, repeat-grant rejection, consent and audit events. The test container was removed.
- Authenticated Add Admin browser submission and full visual baseline review are not signed off. No live SSO used.
- Production build completed successfully from an isolated export of implementation commit `89eb200`. Running dev browser fixtures and production build simultaneously in one checkout can race on Next.js generated types.
- The later 38-case acceptance run was terminated before Playwright printed a summary. It does not replace the completed focused run. Compact Grid screenshots were captured separately in both themes at 390px and 1440px, showing 2 and 5 columns respectively and no horizontal overflow (`output/v4-ui/`).
