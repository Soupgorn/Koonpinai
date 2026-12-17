<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Frontend Quality & Design System Rules

- **Authoritative tokens & themes:** Preserve Glacier Social (`:root`) and Slate Focus (`.dark`) tokens in `src/app/globals.css` and `src/app/redesign.css`. Never hardcode white/black surfaces (`#fff`, `bg-white`, `text-black`); use semantic tokens (`--card`, `--surface`, `--foreground`, `--border`).
- **Reuse shared components:** Use `Button`, `Input`, `Dialog`, `AppearanceSettings`, `AdminShell` / `AdminNav`, and `AddClassesFirst` rather than duplicating controls or per-page wrappers. Keep segmented controls (`.filters`, `.view-toggle`, `.timetable-orientation-control`, `.day-selector`) on the shared `var(--surface)` tray + `var(--card)` selected-item pattern.
- **Admin shell & timetable parity:** All `/admin/*` pages must render inside `AdminShell` with consistent back-link, heading, and 3-link `AdminNav`. Keep the timetable desktop/horizontal → mobile-agenda breakpoint unified at `max-width: 900px` and preserve `Noto Sans Thai Variable` with `tabular-nums` for timetable data.
- **Restrained motion:** Use CSS transitions on color/opacity/transform (`--motion-fast`, `--motion-standard`) and support `prefers-reduced-motion: reduce`. Do not wrap multi-card lists or filter transitions in `<ViewTransition>`.
- **Verification before merge:** Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and Playwright visual/computed-style checks in both Light and Dark modes before accepting UI changes.
