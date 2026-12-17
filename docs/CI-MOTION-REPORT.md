# Hybrid CI and motion verification

## Coverage

The UI uses Glacier Social light and Slate Focus dark through semantic tokens in `src/app/globals.css`; both retain the existing Penguin Peek, Mali and Kodchasan. CSS keeps course index, text, fill and leading accent together across themes. Shared controls, timetable, settings, onboarding and administration inherit the same tokens; the login card also follows the active theme.

| Surface | Light/dark, desktop/mobile | Evidence and limitation |
|---|---|---|
| Login, Friends, friend detail, timetable, account, onboarding, policy, pending, admin overview/access, not-found | Preview fixture: Chromium, both themes, desktop/mobile, reduced motion | `tests/browser/themes.spec.ts`, 44-test run; no real account or production SSO used. |
| Login, Friends, timetable, account, admin access | Firefox and WebKit, both themes, 390px, reduced motion | Local isolated preview smoke: theme token, rendering and page overflow; not a full functional suite. |
| Friends search and semester dialog | Firefox and WebKit, normal and reduced motion, 390px | Local preview: search, Escape and focus restoration. |
| Routes above at 320, 375, 430, 768, 1440 and 1920px | Chromium, both themes | `hybrid-identity.spec.ts`: page-overflow checks on six routes; not a substitute for inspecting every responsive state. |
| Semester admin, production authorization and live SSO | Not verified with an authenticated account | Protected routes were not bypassed; fixture paths do not prove production authorization. |

## Motion and accessibility

Shared duration/easing tokens support login entrance, button press, card hover, dialog/menu arrival and existing React view transitions. Reduced motion disables decorative motion. Tests cover reduced motion, system theme change with a dialog open, rapid filtering/search, unavailable native view transitions, clock updates, Escape/focus restoration and selected touch targets. Axe runs in the preview browser suite; this is not an accessibility certification. Timetable editor tests use preview data, not production data.

## Checks and limitations

- `npm run typecheck`, `npm run lint`, `npm test`: passed; 112 tests passed and two environment-dependent tests skipped.
- `npm run build`: passed after the latest changes.
- `npm run test:e2e -- --workers=2`: 44 passed before subsequent focused tests and the touch-target adjustment; focused tests passed afterward.
- Baseline and final preview screenshots: `/home/stars/.codex/visualizations/2026/12/09/01a25ae1-8712-7ba0-a5bb-1a69a3ea35ae/hybrid-ci/`. Screenshots are local fixture evidence, not production data.
- No authenticated browser run, live KMITL login, database migration, deployment or production write was performed. Real-data permissions and functional behavior therefore require independent verification in an authorized isolated environment.
- Small development-mode Chromium comparison (webpack, 1440×900, three alternating local preview runs): baseline search 122–140ms, updated 138–143ms; observed non-input layout shift approximately 0.055 baseline and 0.043 updated. This is neither a production benchmark nor Core Web Vitals. A follow-up observer attributed most observed shift to initial availability/skeleton and clock-content hydration; it is not zero and warrants further profiling on realistic data.
- Firefox and WebKit needed an existing local browser-testing container because host libraries were unavailable; the cross-browser checks above are smoke checks only.

## Working method

The brief's supplied frontend design and web guidelines informed the palette, readable states, focus and reduced-motion checks. Existing React/Next, shared component and view-transition patterns were retained; local Playwright was used for browser verification. The installed Next.js layout guide was consulted. The TakayuStudio Fade + Slide demonstration was inspected in a browser: a short upward movement settles with opacity using an ease-out, with a static reduced-motion fallback. The implementation uses the brief's shorter project-specific distance and timing rather than copying the demonstration. Other individual demonstrations were not independently verified. Frontend-slides and React Native work were not applicable to this web UI. The task's remaining broader motion choreography and authenticated-state verification should not be inferred from the smoke checks above.
