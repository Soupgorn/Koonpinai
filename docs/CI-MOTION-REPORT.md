# Hybrid CI and motion verification

## Coverage

The UI uses Glacier Social light and Slate Focus dark through semantic tokens in `src/app/globals.css`; both retain the existing Penguin Peek, Mali and Kodchasan. CSS keeps course index, text, fill and leading accent together across themes. Shared controls, timetable, settings, onboarding and administration inherit the same tokens; the login card also follows the active theme.

| Surface | Light/dark, desktop/mobile | Evidence and limitation |
|---|---|---|
| Login, Friends, friend detail, timetable, account, onboarding, policy, pending, admin overview/access, not-found | Preview fixture: Chromium, both themes, desktop/mobile, reduced motion | `tests/browser/themes.spec.ts`, 44-test run; no real account or production SSO used. |
| Login, Friends, timetable, account, admin access | Firefox and WebKit, both themes, 390px, reduced motion | Local isolated preview smoke: theme token, rendering and page overflow; not a full functional suite. |
| Friends search and semester dialog | Firefox and WebKit, normal and reduced motion, 390px | Local preview: search, Escape and focus restoration. |
| Routes above at 320, 375, 430, 768, 1440 and 1920px | Chromium, both themes | `hybrid-identity.spec.ts`: page-overflow checks on six routes; not a substitute for inspecting every responsive state. |
| Onboarding, account, approval, protected access and admin access | Synthesized sessions, disposable local PostgreSQL, Chromium desktop/mobile | Authenticated application paths tested with fictional users; database used a superuser, so this does not verify runtime-role RLS. Not live SSO. |
| Semester admin, production authorization and live SSO | Not verified with an authenticated production-like account | Fixture paths do not prove production authorization. |

## Motion and accessibility

Shared duration/easing tokens support login entrance, press feedback on buttons, filters, view/theme controls, day selectors and timetable events, card hover, dialog/menu arrival, dialog exit and existing React view transitions. Press feedback uses a 1px translation on press, releases without delaying the action, and is disabled for reduced motion. Reduced motion disables decorative motion. Tests cover reduced motion, system theme change with a dialog open, rapid filtering/search, unavailable native view transitions, clock updates, Escape/focus restoration to the triggering timetable event, and selected touch targets. The event-detail and personal-editor focus tests passed in Chromium on desktop and mobile. Dialog exit preserves its content, releases focus after dismissal, and falls back to no animation for reduced motion. Axe runs in the preview browser suite; this is not an accessibility certification. Timetable editor tests use preview data, not production data.

## Checks and limitations

- `npm run typecheck`, `npm run lint`, `npm test`: passed; 112 tests passed and two environment-dependent tests skipped.
- Dialog and timetable editing regression checks: 6 passed in Chromium across desktop/mobile and normal/reduced motion.
- Targeted Chromium press-feedback browser checks: 4 passed across desktop and mobile, including reduced motion and opening/closing a timetable event.
- `npm run build`: passed after the press-feedback CSS changes.
- Isolated auth browser suite: anonymous and synthesized-session scenarios passed on mobile and desktop. The first desktop authenticated run reached logout but timed out at 90 seconds; a 180-second focused retry passed in 53 seconds. A guard rejected a non-test database before execution.
- `npm run test:e2e -- --workers=2`: 44 passed before subsequent focused tests and the touch-target adjustment; focused tests passed afterward.
- Baseline and final preview screenshots: `/home/stars/.codex/visualizations/2026/12/09/01a25ae1-8712-7ba0-a5bb-1a69a3ea35ae/hybrid-ci/`. Screenshots are local fixture evidence, not production data. Fictional authenticated account, empty timetable and access-row screenshots are in its `auth-fixture/` directory.
- Authenticated browser checks used synthetic sessions and fictional accounts in disposable loopback PostgreSQL. They did not contact the identity provider; the fixture database superuser bypassed RLS, so runtime-role database permissions remain unverified. No production database migration, deployment or production write was performed.
- Small development-mode Chromium comparison (webpack, 1440×900, three alternating local preview runs): baseline search 122–140ms, updated 138–143ms; observed non-input layout shift approximately 0.055 baseline and 0.043 updated. This is neither a production benchmark nor Core Web Vitals. A follow-up observer attributed most observed shift to initial availability/skeleton and clock-content hydration; it is not zero and warrants further profiling on realistic data.
- Firefox and WebKit needed an existing local browser-testing container because host libraries were unavailable; the cross-browser checks above are smoke checks only.

## Working method

The brief's supplied frontend design and web guidelines informed the palette, readable states, focus and reduced-motion checks. Existing React/Next, shared component and view-transition patterns were retained; local Playwright was used for browser verification. The installed Next.js layout guide was consulted. The TakayuStudio Fade + Slide demonstration was inspected in a browser: a short upward movement settles with opacity using an ease-out, with a static reduced-motion fallback. The implementation uses the brief's shorter project-specific distance and timing rather than copying the demonstration. Other individual demonstrations were not independently verified. Frontend-slides and React Native work were not applicable to this web UI. The task's remaining broader motion choreography and authenticated-state verification should not be inferred from the smoke checks above.

## Scope update

The owner requested UI/UX work only. Live SSO and database/runtime-permission verification are outside this task; prior isolated fixture results above are historical evidence, not deployment or production sign-off.
