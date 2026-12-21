---
name: Koonpinai
description: Glacier Social light and Slate Focus dark, with Mali headings, Kodchasan UI and the approved Penguin Peek.
colors:
  background: '#f4f8ff'
  foreground: '#192d49'
  card: '#ffffff'
  primary: '#2865b7'
  primary-foreground: '#ffffff'
  primary-hover: '#3e74be'
  secondary: '#e5f0ff'
  muted: '#edf3fc'
  muted-foreground: '#526780'
  border: '#cfdeee'
  input-border: '#6c7e93'
  free: '#137252'
  free-bg: '#e3f0ec'
  class: '#905711'
  class-bg: '#f4ece3'
  danger: '#b3414a'
  danger-bg: '#f6e8e9'
  danger-hover: '#92333d'
  status-neutral: '#eceef1'
  unknown: '#526379'
  course-0-bg: '#dde9f7'
  course-0-text: '#23466e'
  course-0-accent: '#386fad'
  course-1-bg: '#ddefeb'
  course-1-text: '#21574a'
  course-1-accent: '#348975'
  course-2-bg: '#ebe7f6'
  course-2-text: '#4c3e6b'
  course-2-accent: '#7862a9'
  course-3-bg: '#f8edde'
  course-3-text: '#6f5024'
  course-3-accent: '#af7e39'
  course-4-bg: '#f6e6ec'
  course-4-text: '#6a3b4d'
  course-4-accent: '#a75d79'
  course-5-bg: '#e1eef2'
  course-5-text: '#2f535f'
  course-5-accent: '#4a8296'
  dark-background: '#11151d'
  dark-foreground: '#f0f4fa'
  dark-card: '#1d2430'
  dark-primary: '#a7bdf9'
  dark-primary-foreground: '#1a294b'
  dark-primary-hover: '#99aee5'
  dark-secondary: '#2d3953'
  dark-muted: '#252d3a'
  dark-muted-foreground: '#aebbcf'
  dark-border: '#414d60'
  dark-input-border: '#98a4b7'
  dark-free: '#79d6aa'
  dark-free-bg: '#2e4446'
  dark-class: '#f1c174'
  dark-class-bg: '#43403c'
  dark-danger: '#ffadb6'
  dark-danger-bg: '#463d48'
  dark-danger-hover: '#ffd0d6'
  dark-status-neutral: '#384150'
  dark-unknown: '#b4c6e0'
  dark-course-0-bg: '#2e3d59'
  dark-course-0-text: '#b7c9eb'
  dark-course-0-accent: '#7d9ddb'
  dark-course-1-bg: '#28424a'
  dark-course-1-text: '#acd3d0'
  dark-course-1-accent: '#68afa9'
  dark-course-2-bg: '#3e3e58'
  dark-course-2-text: '#d5cbea'
  dark-course-2-accent: '#b2a0d9'
  dark-course-3-bg: '#474137'
  dark-course-3-text: '#e5d0ae'
  dark-course-3-accent: '#d0aa6b'
  dark-course-4-bg: '#483949'
  dark-course-4-text: '#e7c2cf'
  dark-course-4-accent: '#d48fa7'
  dark-course-5-bg: '#314252'
  dark-course-5-text: '#bed3df'
  dark-course-5-accent: '#88afc4'
typography:
  login-heading:
    fontFamily: Mali, "Noto Sans Thai Variable", sans-serif
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: '0'
  login-body:
    fontFamily: Kodchasan, "Noto Sans Thai Variable", sans-serif
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.9
  login-action:
    fontFamily: Kodchasan, "Noto Sans Thai Variable", sans-serif
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.8
  headline:
    fontFamily: Mali, "Noto Sans Thai Variable", sans-serif
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: '0'
  headline-mobile:
    fontFamily: Mali, "Noto Sans Thai Variable", sans-serif
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: '0'
  title:
    fontFamily: Mali, "Noto Sans Thai Variable", sans-serif
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: '0'
  body:
    fontFamily: Kodchasan, "Noto Sans Thai Variable", sans-serif
    fontSize: 14px
    lineHeight: 1.6
  label:
    fontFamily: Kodchasan, "Noto Sans Thai Variable", sans-serif
    fontSize: 13px
    fontWeight: 650
    lineHeight: 1.5
  status:
    fontFamily: Kodchasan, "Noto Sans Thai Variable", sans-serif
    fontSize: 11px
    fontWeight: 650
    lineHeight: 1.5
  free-window:
    fontFamily: Kodchasan, "Noto Sans Thai Variable", sans-serif
    fontSize: 20px
    lineHeight: 1.35
    letterSpacing: '0'
  workspace-title:
    fontFamily: Mali, "Noto Sans Thai Variable", sans-serif
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: '0'
  brand:
    fontFamily: Kodchasan, "Noto Sans Thai Variable", sans-serif
    fontSize: 21px
    fontWeight: 700
    letterSpacing: -0.02em
rounded:
  login-card: 24px
  login-card-mobile: 22px
  login-control: 14px
  sm: 8.4px
  md: 11.2px
  control: 14px
  container: 19.6px
  badge: 5px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  xxl: 24px
  panel: 32px
  desktop-gutter: 44px
components:
  login-card:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    rounded: '{rounded.login-card}'
    padding: 40px 36px
    width: 420px
  login-submit:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.primary-foreground}'
    typography: '{typography.login-action}'
    rounded: '{rounded.login-control}'
    padding: 12px 16px
    height: 50px
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.primary-foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.control}'
    padding: 9px 16px
    height: 44px
  button-primary-hover:
    backgroundColor: '{colors.primary-hover}'
  button-outline:
    backgroundColor: '{colors.card}'
    textColor: '{colors.link}'
    rounded: '{rounded.control}'
    padding: 9px 16px
    height: 44px
  button-ghost:
    textColor: '{colors.link}'
    backgroundColor: transparent
    rounded: '{rounded.control}'
    padding: 9px 16px
    height: 44px
  button-destructive:
    backgroundColor: '{colors.danger-bg}'
    textColor: '{colors.danger}'
    rounded: '{rounded.control}'
    padding: 9px 16px
    height: 44px
  button-destructive-hover:
    backgroundColor: '{colors.danger-bg}'
    textColor: '{colors.danger-hover}'
  input:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    rounded: '{rounded.control}'
    padding: 9px 12px
    height: 45px
  navigation-active:
    backgroundColor: '{colors.today}'
    textColor: '{colors.link}'
    rounded: '{rounded.control}'
    padding: 10px 14px
  filter-selected:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    rounded: '{rounded.md}'
    padding: 8px 12px
    height: 40px
  status-free:
    backgroundColor: '{colors.free-bg}'
    textColor: '{colors.free}'
    typography: '{typography.status}'
    rounded: '{rounded.badge}'
    padding: 4px 8px
  status-class:
    backgroundColor: '{colors.class-bg}'
    textColor: '{colors.class}'
    typography: '{typography.status}'
    rounded: '{rounded.badge}'
    padding: 4px 8px
  directory-container:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    rounded: '{rounded.container}'
  free-window-row:
    textColor: '{colors.foreground}'
    padding: 20px
  course-block:
    backgroundColor: '{colors.course-0-bg}'
    textColor: '{colors.course-0-text}'
    padding: 10px 8px
    rounded: 7px
  brand-logo:
    typography: '{typography.brand}'
---

# Design System: Koonpinai

## Overview

**Creative North Star: "Glacier Social / Slate Focus"**

Koonpinai uses the user-approved Glacier Social / Slate Focus system across login, the directory, timetables, imports, account setup, policy, approval and administration. The pastel-blue peeking penguin is the sole brand mark, paired with the exact live-text name Koonpinai. Mali headings and Kodchasan UI give English and Thai a soft, readable character; light rules, restrained curves and gentle elevation keep useful controls and data prominent.

The existing shadcn Nova/Radix foundation remains, while the V3 palette, typography and mascot supersede all earlier visual directions. Light mode uses a pale-blue canvas, white surfaces and navy ink; dark/system mode uses graphite and indigo surfaces. Login follows the selected theme. Missing data remains an honest empty state; development samples and temporary imports never imply a real shared-timetable service.

**Key Characteristics:**

- One approved peeking penguin and the exact Koonpinai name.
- Glacier Social light and Slate Focus dark across every route.
- Mali headings and Kodchasan body/UI, loaded once with Thai and Latin coverage.
- Compact schedule workspaces, readable mobile rows and useful empty states.
- Written status, visible focus, deliberate review and reduced-motion support.

## Colors

The normative frontmatter records effective reused light values and changed `dark-` counterparts. Shared primitives live in `src/app/globals.css`; semantic roles and effective geometry live in `src/app/redesign.css`, loaded after inherited composition rules in `src/app/approved-design.css`. Login inherits these same semantic roles in both modes.

### Primary

- **Brand blue:** `brand-primary` identifies the brand accent and light focus treatment. Keep it distinct from the accessible interactive surface.
- **Action blue:** `primary` with `primary-foreground` uses white text in light mode and dark navy text in dark mode; `primary-hover` retains a tested accessible pair. `link` and `focus` adapt for readability on dark surfaces.
- **Availability green / class amber:** the `free` and `class` pairs retain useful schedule meaning. The mascot's small warm beak belongs to the approved artwork, not an added UI accent.
- **Feedback red:** danger pairs support destructive actions and feedback. Warning boundaries and washes always accompany explicit review text.

### Secondary

Six retained course pairs distinguish subjects in either theme; they do not describe availability. Avatar backgrounds use quiet blue variations with readable blue ink. The existing blue chart scale remains in the foundation without replacing course identity.

### Neutral

The canvas is `background`, with `app-canvas` resolving to it. `card` supplies content surfaces, `foreground` main ink, and `muted-foreground` supporting text. `muted` remains a surface role. Quiet `border` rules group content; `input-border` makes controls discernible. Dark mode uses graphite canvas/card/surface roles with light ink and brighter links. The owner editor inherits these same tokens in both themes.

**The Single Identity Rule.** Use the approved peeking penguin and exact Koonpinai wordmark everywhere; never substitute the former K symbol or translate the official name.

**The Status Has Words Rule.** Availability always includes a written label; color reinforces rather than replaces its meaning.

**The Course Identity Rule.** Keep the six course identities stable across themes and separate from availability meaning. Preserve source-document colors.

## Typography

**Heading Font:** Mali through `next/font/google`, weights (500/600/700).
**Body / UI Font:** Kodchasan through `next/font/google`, weights (400/500/600/700).

Both families load once in the root layout with Thai and Latin subsets and swap rendering; existing Noto Sans Thai Variable remains fallback coverage. Login reuses these root instances. Labels, navigation, menus, dialogs, names, time and timetable data use Kodchasan. There is no monospace interface family.

### Hierarchy

- **Headline:** generic page headings use `headline`; import/onboarding/admin headings use (32px). Mobile headings use `headline-mobile`.
- **Workspace title:** Friends and My Timetable use `workspace-title`, becoming (26px) on mobile.
- **Title:** generic section headings use `title`; directory headings use (19px), then (18px) on mobile. Summary headings use (23px), then (21px) on mobile.
- **Body:** global `body` is (14px) with (1.6) line height; paragraphs keep a maximum (64ch). Page introductions become (13px) on mobile.
- **Label / status:** shared controls use `label`; badges use `status`. Compact timetable metadata remains local rather than a body-text standard.
- **Time:** `free-window` is Kodchasan with tabular numerals, scaling to (16px) on mobile and (14px) at the narrowest breakpoint. Compact workspace clocks use (18px).
- **Brand:** header wordmark uses `brand`, becoming (17px), then (16px) at the narrowest breakpoint; login uses (20px).
- **Login:** `login-heading` is (32px), then (30px) at (480px) and (28px) at (360px); body and feedback retain relaxed line heights for Thai tone marks.

Mobile entry fields retain (16px) text. Preserve language attributes on Thai copy and English authentication feedback.

**The Bilingual Reading Rule.** Use Mali for headings and Kodchasan for UI and timetable data, with Thai coverage and relaxed line heights; retain tabular time without monospace typography.

## Layout

The desktop main shell is at most (1248px), with (44px) side gutters and (38px) top padding, yielding a (1160px) working area. Gutters become (32px) at (1150px), (21px) at (760px), and (16px) at (360px). Header height is (76px) desktop and (72px) mobile. A compact penguin/wordmark, existing navigation, appearance controls and account identity form the shell. The decorative footer, repeated slogans and preview-time control are removed from actual rendering.

Friends leads with a compact title/Bangkok clock, search and filters. When fixture data is explicitly enabled for credential-free development, free rows occupy two desktop columns with a denser ruled in-class roster; mobile uses one column and readable current/next-class lines. Configured users receive the honest **No shared timetables yet** state until a real adapter is implemented. The development sample badge appears only in that explicit mode.

My Timetable begins empty for every session and offers **Update timetable**. An accepted real import replaces the in-memory schedule; reload resets it. Never fill missing classes or availability with fixtures. Weekly grids preserve exact times and overlaps; at (900px) they become a day agenda. Mobile bottom navigation reserves (78px) body space and includes safe-area padding. Account access rows use a mobile two-column grid with controls placed below identity content, allowing wrapping without clipping.

The owner editor uses a focused, scrollable dialog with labeled paired fields and full-width mobile actions. Onboarding preserves its narrative/form composition. Login alone omits application navigation and uses a full-viewport centered grid, safe-area-aware minimum (24px) padding and a fluid card up to (420px). Card padding is (40px 36px), becoming (32px 24px) at (480px); narrow screens use (16px) page and (20px) card insets. No fixed card height prevents reaching content on short screens.

## Elevation & Depth

Friends use individual bordered cards; pointer hover lifts them slightly. The selected availability filter uses (0 1px 3px #00000012); dialogs and the appearance popover use theme-specific `dialog-shadow`. Login uses restrained elevation (0 12px 40px #274f8410) beneath its theme-aware card.

Shared state changes use (160ms ease), dialogs (180ms ease-out), the appearance menu (140ms ease-out), and native shared-identity/directory transitions (220ms cubic-bezier(0.16, 1, 0.3, 1)). Header and bottom navigation remain visually stable. `useMotionAllowed` bypasses React transition participation for reduced motion; CSS removes other animations/transitions. Loading feedback never implies fabricated progress.

**The Honest Empty State Rule.** No timetable means missing schedule data, never fabricated classes or assumed free time. Confine sample friends to explicit credential-free development mode.

## Shapes

The shared base radius is (0.875rem), with controls, avatars and selected segments following the recorded derived scale. Containers use the larger shared radius; status badges and timetable blocks retain their compact existing shapes. Login uses (24px) card rounding, becoming (22px) on phones, and (14px) action rounding.

Rules and boundaries are (1px). General keyboard outlines use (3px) with (3px) offset; shared fields use (2px) with (3px) offset. Whole-row links inset focus to remain visible inside clipped groups. Theme controls and dialog-close targets retain (44px). Penguin assets keep their original aspect ratio and clear internal padding.

## Components

### Brand

`BrandMark` renders the transparent approved peeking penguin; `BrandLogo` pairs it with accessible live text **Koonpinai**; `AppIcon` uses the official square asset. The master at `public/brand/koonpinai-mark.svg` is a true hand-traced vector with pastel-blue head/flippers, white face, navy outlines, highlighted paired eyes, warm beak and horizontal rail. Never substitute a new mascot, embedded branding-board image or old K mark.

The same master generates horizontal light/dark lockups, navy/white/black contour variants, square and maskable icons, favicon frames and Apple touch artwork. Static wordmarks use outlined Kodchasan lettering; UI wordmarks remain live text. `scripts/generate-brand.mjs` reproduces the assets deterministically from the master and `scripts/brand-wordmark.svg`, using the existing canvas dependency. `public/brand/provenance.json` records source/hash/export provenance and the bundled font license. Assets comprise seventeen SVG/PNG files and four frames within the ICO. Icon assets and metadata do not imply installability: there is no existing manifest, PWA subsystem or public share-card metadata.

### Buttons

Primary actions use accessible action blue with white ink, minimum (44px) shared height, (9px 16px) padding and shared rounding. Outline actions use a card surface, link ink and a stronger boundary; ghost actions remain transparent until hover. Destructive actions retain danger ink on a semantic wash. Pressed buttons move down (1px); ordinary disabled controls use opacity (0.45). Shared APIs, native semantics and authorization behavior remain intact.

### Inputs / Fields

Card surfaces, foreground ink and `input-border` define shared fields, at least (45px) high with (9px 12px) padding. Mobile entry uses (16px) text. Search remains a real labeled input with an inline outline icon. Invalid fields and overlapping classes retain semantic borders and explicit feedback; never rely on color alone.

### Navigation

Lucide outline icons and Kodchasan labels identify existing routes. Active links use readable blue on a soft contextual wash. The penguin remains the mark at mobile sizes; never switch back to the old symbol. Light/Dark/System choices retain OS default, local appearance storage, keyboard Escape/focus return and (44px) header targets. Login respects the stored preference.

### Chips and Containers

Written status accompanies semantic color. Availability filters retain count labels, a soft tray and selected-card treatment. Directory containers use ruled whole-row links with identity, duration and relevant course/room/next-class details. Empty states explain missing data and offer existing actions. Keep source schedules and accurate unknown states separate from development fixtures.

### Timetable Editor and Account Surfaces

Events retain six course identities, precise duration/position and overlap columns, with the existing Radix detail dialog. The current class uses an amber marker; today uses a contextual wash. The owner timetable editor uses the same semantic tokens, native labeled fields, exact-minute inputs and Radix dialogs. Set semester precedes Add class; overlap confirmation, stale-revision errors and delete confirmation are explicit. Empty personal schedules remain empty until the student adds classes. Shared profiles are read-only and administrators only manage account access. Real account and timetable records persist through authorized server flows; credential-free previews remain temporary.

### Login Card

The penguin and exact **Koonpinai** wordmark sit above **เวลาว่างตรงกัน** / **เจอกันง่ายขึ้น**, followed by **เช็กตารางเรียน หาเวลาว่างของเพื่อน** / **แล้วนัดเจอกันได้ง่ายกว่าเดิม**. The only primary action is **Continue with KMITL SSO**, submitting the original `signInWithKmitl` action at a (50px) minimum height. Unavailable configuration disables it with an honest short status; failures announce an alert; pending submission is disabled and `aria-busy` with polite **Connecting to KMITL…** feedback. The spinner respects reduced motion. No decorative story panel, footer, preview links or simulated authentication is introduced.

## Do's and Don'ts

### Do:

- **Do** use the same hybrid identity tokens, Mali/Kodchasan families and approved penguin across all routes.
- **Do** retain exact Koonpinai branding while preserving internal compatibility identifiers.
- **Do** show truthful empty states and keep development samples distinct from configured user data.
- **Do** retain stable course semantics, written status and visible focus.
- **Do** keep mobile current/next-class content and access controls readable.
- **Do** preserve real SSO, current consent, owner authorization and explicit development-preview boundaries.

### Don't:

- **Don't** restore the former K mark, competing names or obsolete visual systems.
- **Don't** populate missing timetables with sample classes or interpret missing data as free time.
- **Don't** restore promotional slogans, decorative footers or the removed preview-time control.
- **Don't** introduce heavy glows, glassmorphism, gradients or decorative dashboard filler.
- **Don't** imply that preview edits persist or that missing timetable data means free time.

## Database-first integration

Glacier Social and Slate Focus tokens, fonts, penguin, compact page hierarchy, live clock, theme-aware login and motion preferences remain authoritative. Only the new owner editor styles extend those tokens. Existing members must acknowledge policy `2026-10-22-student-v3`; no acknowledgement is rewritten automatically. Student timetable storage is disabled honestly until the separately reviewed migration is applied. PDF import and semester controls follow the current application implementation.

## Standardized Components & Layout Conventions

- **Timetable Typography & Orientation:** Weekly grids (`vertical` and `horizontal`), mobile agendas, and class detail dialogs use `--font-timetable` (`"Noto Sans Thai Variable", sans-serif`) with `tabular-nums`. The orientation switcher (`Vertical` / `Horizontal`) persists locally under `koonpinai-timetable-orientation` (default `vertical`, validated on read). Below `900px`, both desktop orientations and the orientation toolbar collapse cleanly to the mobile day agenda.
- **Segmented Controls:** `.filters`, `.view-toggle`, `.timetable-orientation-control`, and mobile `.day-selector` share a `var(--surface)` tray (`border-radius: var(--radius)`, `padding: 3px`) with `var(--card)` active items (`box-shadow: 0 1px 3px #00000012`) and no `ViewTransition` list-morph wrappers.
- **Shared Admin Shell:** `/admin`, `/admin/access`, and `/admin/semester` share `AdminShell` (`main.admin-page`, `Friends dashboard` back-link, `.admin-heading`, and 3-link `AdminNav`). Semester forms use `.admin-stack` (`max-width: 720px`, `gap: 20px`) and `.admin-form-card` (`padding: 24px`, `gap: 16px`) with semantic `.semester-confirm` warning surfaces.
- **Visual & Computed Regression Testing:** Playwright assertions in `tests/browser/frontend-quality-audit.spec.ts` verify sticky header positioning, Grid/List card geometry, `Noto Sans Thai Variable` font loading, `900px` breakpoint parity, `AdminShell` consistency, Axe WCAG AA compliance, and `toHaveScreenshot` visual baselines in both Light and Dark modes.

### Directory and admin search

Use `SearchInput` from `src/components/ui/search-input.tsx` for a search with a
leading icon, a single field focus ring, and an optional clear action that
returns focus to the field. Supply a route-specific accessible name.

Compact Grid cards are full-card links showing the nickname, availability,
and current class only when available. Keep the standard and list layouts
separate. On a view switch, the directory measures the old and new card
positions and animates transforms only. The layout itself updates immediately
and the animation is skipped when reduced motion is preferred. Keep durations
and easing on the shared motion tokens.
