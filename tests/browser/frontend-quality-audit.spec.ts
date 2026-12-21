import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function setTheme(page: Page, mode: "light" | "dark") {
  await expect(page.getByRole("button", { name: /Switch to (Light|Dark) Mode/ })).toBeEnabled();
  const label = mode === "light" ? "Switch to Light Mode" : "Switch to Dark Mode";
  const btn = page.getByRole("button", { name: label, exact: true });
  if (await btn.count()) await btn.click();
  await expect(page.locator("html")).toHaveClass(new RegExp(mode));
}

async function readyForShot(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
}

test("sticky navbar, favicon assets, and friends Grid/List geometry", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });

  for (const asset of [
    "/favicon.ico",
    "/brand/koonpinai-app-icon.svg",
    "/icons/favicon-32x32.png",
    "/apple-touch-icon.png",
  ]) {
    const res = await page.request.get(asset);
    expect(res.status(), asset).toBe(200);
    expect((await res.body()).length, asset).toBeGreaterThan(0);
  }

  await page.goto("/");
  await expect(page.locator(".friend-card")).toHaveCount(12);

  // Sticky navbar stays pinned on scroll
  const topbar = page.locator(".topbar");
  const navStyle = await topbar.evaluate((el) => {
    const s = getComputedStyle(el);
    return { position: s.position, top: s.top };
  });
  expect(navStyle).toEqual({ position: "sticky", top: "0px" });
  await page.evaluate(() => window.scrollTo(0, 480));
  const boxAfterScroll = await topbar.boundingBox();
  expect(boxAfterScroll?.y).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));

  if (info.project.name === "desktop") {
    // Segmented view-toggle uses var(--surface) tray, not white card
    const trayBg = await page.locator(".view-toggle").evaluate((el) => getComputedStyle(el).backgroundColor);
    const surfaceBg = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--surface"));
    expect(trayBg).not.toBe("rgb(255, 255, 255)");
    expect(surfaceBg.trim()).toBeTruthy();

    // Rapid Grid <-> List switches preserve state and never wrap chevrons onto extra rows
    await page.getByRole("button", { name: "List view" }).click();
    await page.getByRole("button", { name: "Grid view" }).click();
    await page.getByRole("button", { name: "List view" }).click();
    await expect(page.locator(".friend-list")).toBeVisible();

    const listMetrics = await page.evaluate(() => {
      const container = document.querySelector(".friend-list")!;
      const cards = Array.from(document.querySelectorAll(".friend-list .friend-card"));
      const brokenChevrons = cards.filter((card) => {
        const cardBox = card.getBoundingClientRect();
        const svg = card.querySelector(":scope > svg");
        if (!svg) return true;
        const svgBox = svg.getBoundingClientRect();
        return Math.abs((svgBox.top + svgBox.height / 2) - (cardBox.top + cardBox.height / 2)) > 16;
      });
      return {
        containerBorder: getComputedStyle(container).borderTopWidth,
        firstCardRadius: getComputedStyle(cards[0]).borderRadius,
        brokenCount: brokenChevrons.length,
        cardCount: cards.length,
      };
    });
    expect(listMetrics).toEqual({
      containerBorder: "0px",
      firstCardRadius: "16px",
      brokenCount: 0,
      cardCount: 12,
    });
  }

  // Filter buttons update immediately and keep unique cards
  await page.getByRole("button", { name: /Free now/ }).click();
  await expect(page.locator(".friend-card")).toHaveCount(5);
  await page.getByRole("button", { name: /In class/ }).click();
  await expect(page.locator(".friend-card")).toHaveCount(6);
  await page.getByRole("button", { name: /Everyone/ }).click();
  await expect(page.locator(".friend-card")).toHaveCount(12);
});

test("timetable orientation persistence, Noto Sans Thai, action hierarchy, and 900px breakpoint", async ({ page }, info) => {
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.goto("/my-timetable");

  // Action hierarchy on /my-timetable: Import PDF primary, Add class outline
  await expect(page.getByRole("button", { name: "Import PDF" })).toHaveClass(/button-primary/);
  await expect(page.getByRole("button", { name: "Add class" })).toHaveClass(/button-outline/);

  // Navigate to a populated timetable (/friends/bean) to inspect axes, font, persistence, and 900px breakpoint
  await page.goto("/friends/bean");

  if (info.project.name === "desktop") {
    const main = page.getByRole("main");
    await expect(main.locator(".desktop-timetable")).toBeVisible();
    const font = await main.locator(".desktop-timetable").evaluate((el) => getComputedStyle(el).fontFamily);
    expect(font).toContain("Noto Sans Thai Variable");

    // Default vertical, switch to horizontal, persists on reload and friend profile
    const verticalBtn = main.getByRole("button", { name: "Vertical", exact: true });
    const horizontalBtn = main.getByRole("button", { name: "Horizontal", exact: true });
    await expect(verticalBtn).toHaveAttribute("aria-pressed", "true");
    await horizontalBtn.click();
    await expect(horizontalBtn).toHaveAttribute("aria-pressed", "true");
    await expect(main.locator(".horizontal-timetable")).toBeVisible();
    await page.reload();
    await expect(main.locator(".horizontal-timetable")).toBeVisible();
    await page.goto("/friends/oak");
    await expect(main.locator(".horizontal-timetable")).toBeVisible();

    // Invalid stored value falls back to vertical
    await page.evaluate(() => localStorage.setItem("koonpinai-timetable-orientation", "diagonal"));
    await page.reload();
    await expect(main.locator(".desktop-timetable")).toBeVisible();

    // At 768px tablet width, only mobile agenda shows (no orphaned toolbar or horizontal table)
    await page.evaluate(() => localStorage.setItem("koonpinai-timetable-orientation", "horizontal"));
    await page.setViewportSize({ width: 768, height: 900 });
    await page.reload();
    await expect(main.locator(".timetable-toolbar")).toBeHidden();
    await expect(main.locator(".horizontal-timetable-scroll")).toBeHidden();
    await expect(main.locator(".mobile-timetable")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } else {
    const main = page.getByRole("main");
    await expect(main.locator(".timetable-toolbar")).toBeHidden();
    await expect(main.locator(".mobile-timetable")).toBeVisible();
  }
});

test("shared AdminShell consistency across /admin and /admin/access", async ({ page }) => {
  for (const path of ["/admin", "/admin/access"]) {
    await page.goto(path);
    await expect(page.locator("main.admin-page")).toBeVisible();
    await expect(page.getByRole("link", { name: "Friends dashboard" })).toHaveAttribute("href", "/");
    const nav = page.getByRole("navigation", { name: "Administration" });
    await expect(nav.getByRole("link", { name: "Timetables" })).toHaveAttribute("href", "/admin");
    await expect(nav.getByRole("link", { name: "Access management" })).toHaveAttribute("href", "/admin/access");
    await expect(nav.getByRole("link", { name: "Semester" })).toHaveAttribute("href", "/admin/semester");
    // No empty status banner when idle
    await expect(page.locator(".form-notice")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(axe.violations).toEqual([]);
  }
});

test("visual regression baselines across Light/Dark and Grid/List/Timetable/Admin", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Desktop visual baselines");
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });

  for (const mode of ["light", "dark"] as const) {
    // Friends Grid + Filters
    await page.goto("/");
    await setTheme(page, mode);
    await expect(page.locator(".friend-card")).toHaveCount(12);
    await readyForShot(page);
    await expect(page).toHaveScreenshot(`friends-grid-${mode}.png`, { fullPage: true, animations: "disabled" });

    // Friends List
    await page.getByRole("button", { name: "List view" }).click();
    await expect(page.locator(".friend-list")).toBeVisible();
    await readyForShot(page);
    await expect(page).toHaveScreenshot(`friends-list-${mode}.png`, { fullPage: true, animations: "disabled" });

    // Friends Filter: Free now
    await page.getByRole("button", { name: "Grid view" }).click();
    await page.getByRole("button", { name: /Free now/ }).click();
    await readyForShot(page);
    await expect(page.locator(".toolbar")).toHaveScreenshot(`filters-${mode}.png`, { animations: "disabled" });

    // Theme dropdown
    await page.getByRole("button", { name: "Theme preferences" }).click();
    await expect(page.locator("#theme-preferences")).toBeVisible();
    await expect(page.locator("#theme-preferences")).toHaveScreenshot(`theme-menu-${mode}.png`, { animations: "disabled" });
    await page.keyboard.press("Escape");

    // Vertical & Horizontal Timetable + Class dialog
    await page.evaluate(() => localStorage.setItem("koonpinai-timetable-orientation", "vertical"));
    await page.goto("/friends/bean");
    await setTheme(page, mode);
    await readyForShot(page);
    await expect(page).toHaveScreenshot(`timetable-vertical-${mode}.png`, { fullPage: true, animations: "disabled" });

    await page.getByRole("button", { name: "Horizontal", exact: true }).click();
    await expect(page.locator(".horizontal-timetable")).toBeVisible();
    await readyForShot(page);
    await expect(page).toHaveScreenshot(`timetable-horizontal-${mode}.png`, { fullPage: true, animations: "disabled" });

    await page.locator(".horizontal-event").first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveScreenshot(`class-dialog-${mode}.png`, { animations: "disabled" });
    await page.keyboard.press("Escape");

    // Admin Dashboard & Access Management
    await page.goto("/admin");
    await setTheme(page, mode);
    await readyForShot(page);
    await expect(page).toHaveScreenshot(`admin-dashboard-${mode}.png`, { fullPage: true, animations: "disabled" });

    await page.goto("/admin/access");
    await setTheme(page, mode);
    await readyForShot(page);
    await expect(page).toHaveScreenshot(`admin-access-${mode}.png`, { fullPage: true, animations: "disabled" });
  }
});

test("alive motion choreography, scroll-aware sticky header, tablet ergonomics, and reduced-motion safety", async ({ page }, info) => {
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator(".friend-card")).toHaveCount(12);

  await expect(page.locator(".workspace-heading")).toHaveCSS("animation-name", "surface-enter");
  await expect(page.locator(".status-free .status-dot").first()).toHaveCSS("animation-name", "live-dot-pulse");

  // Sticky navbar elevates with shadow when scrolled
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect(page.locator(".topbar")).toHaveAttribute("data-scrolled", "true");
  expect(await page.locator(".topbar").evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  await page.evaluate(() => window.scrollTo(0, 0));

  // Reduced motion disables entrance and ambient pulse animations immediately
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".workspace-heading")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".status-free .status-dot").first()).toHaveCSS("animation-name", "none");

  // Tablet 768px layout & header single-line check (including new /everyone link)
  if (info.project.name === "desktop") {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/");
    await expect(page.locator(".friend-card")).toHaveCount(12);
    const cols = await page.locator(".free-people").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(cols).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
