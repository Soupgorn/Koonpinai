import { test, expect } from "@playwright/test";

const themes = {
  light: { background: "#f4f8ff", primary: "#2865b7", card: "#ffffff", accent: "#386fad" },
  dark: { background: "#11151d", primary: "#a7bdf9", card: "#1d2430", accent: "#7d9ddb" },
} as const;

test("computed identity follows system theme on login and workspace", async ({ page }) => {
  for (const [mode, expected] of Object.entries(themes)) {
    await page.emulateMedia({ colorScheme: mode as "light" | "dark", reducedMotion: "reduce" });
    for (const route of ["/login", "/my-timetable", "/admin"]) {
      await page.goto(route);
      await expect(page.locator("html")).toHaveClass(mode === "dark" ? /dark/ : /^(?!.*dark)/);
      const colors = await page.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        return Object.fromEntries(["background", "primary", "card", "course-0-accent"].map(key => [key, (() => {
          const value = style.getPropertyValue(`--${key}`).trim().toLowerCase();
          return /^#[0-9a-f]{3}$/.test(value) ? `#${[...value.slice(1)].map(c => c + c).join("")}` : value;
        })()]));
      });
      expect(colors).toEqual({ background: expected.background, primary: expected.primary, card: expected.card, "course-0-accent": expected.accent });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
});

test("reduced motion disables the login entrance without hiding content", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  const card = page.locator(".auth-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS("animation-name", "none");
  await expect(card).toHaveCSS("opacity", "1");
});

test("normal motion offers a short entrance and keeps the sign-in action usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/login");
  const card = page.locator(".auth-card");
  await expect(card).toHaveCSS("animation-name", "auth-arrive");
  await expect(card).toHaveCSS("animation-duration", "0.26s");
  await expect(page.getByRole("button", { name: "Continue with KMITL SSO" })).toBeVisible();
});

test("course event accents stay paired with their backgrounds across themes", async ({ page }) => {
  const expected = {
    light: [["rgb(221, 233, 247)", "rgb(56, 111, 173)"], ["rgb(221, 239, 235)", "rgb(52, 137, 117)"], ["rgb(235, 231, 246)", "rgb(120, 98, 169)"], ["rgb(248, 237, 222)", "rgb(175, 126, 57)"], ["rgb(246, 230, 236)", "rgb(167, 93, 121)"], ["rgb(225, 238, 242)", "rgb(74, 130, 150)"]],
    dark: [["rgb(46, 61, 89)", "rgb(125, 157, 219)"], ["rgb(40, 66, 74)", "rgb(104, 175, 169)"], ["rgb(62, 62, 88)", "rgb(178, 160, 217)"], ["rgb(71, 65, 55)", "rgb(208, 170, 107)"], ["rgb(72, 57, 73)", "rgb(212, 143, 167)"], ["rgb(49, 66, 82)", "rgb(136, 175, 196)"]],
  };
  await page.goto("/my-timetable");
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate(theme => localStorage.setItem("koonpinai-theme", theme), mode);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(new RegExp(mode));
    const values = await page.evaluate(() => {
      const host = document.createElement("div");
      document.body.append(host);
      const styles = Array.from({ length: 6 }, (_, i) => {
        const event = document.createElement("button");
        event.className = `timetable-event course-${i}`;
        host.append(event);
        const css = getComputedStyle(event);
        return [css.backgroundColor, css.borderInlineStartColor];
      });
      host.remove();
      return styles;
    });
    expect(values).toEqual(expected[mode]);
  }
});

test("dialog keeps focus and closes on Escape with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/my-timetable");
  const trigger = page.getByRole("button", { name: "Set semester", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("rapid filter changes leave only current, uniquely linked friends", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.goto("/");
  await expect(page.locator(".friend-card")).toHaveCount(12);
  const group = page.getByRole("group", { name: "Filter by availability" });
  await group.getByRole("button", { name: /In class/ }).click();
  await group.getByRole("button", { name: /Free now/ }).click();
  await group.getByRole("button", { name: /Everyone/ }).click();
  await expect(group.getByRole("button", { name: /Everyone/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".friend-card")).toHaveCount(12);
  const links = await page.locator(".friend-card").evaluateAll(elements => elements.map(el => el.getAttribute("href")));
  expect(new Set(links).size).toBe(links.length);
});

test("system theme changes preserve the open semester dialog and typed fields", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/my-timetable");
  await page.getByRole("button", { name: "Set semester", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const name = dialog.getByLabel("Semester name");
  await name.fill("Semester 1 / 2569");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(dialog).toBeVisible();
  await expect(name).toHaveValue("Semester 1 / 2569");
  await expect(name).toBeFocused();
  await expect(dialog).toHaveCSS("background-color", "rgb(29, 36, 48)");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("primary preview routes fit target viewport widths in both modes", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode });
    for (const [width, height] of [[320, 812], [375, 812], [430, 932], [768, 1024], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      for (const route of ["/login", "/", "/my-timetable", "/account", "/onboarding/policy", "/admin/access"]) {
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${route} ${mode} ${width}`).toBe(true);
      }
    }
  }
});

test("directory remains usable without native view transitions", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(document, "startViewTransition", { value: undefined, configurable: true }));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.goto("/");
  await expect(page.locator(".friend-card")).toHaveCount(12);
  await page.getByRole("button", { name: /In class/ }).click();
  await expect(page.locator(".friend-card")).toHaveCount(6);
  await page.getByRole("textbox", { name: "Search friends by nickname" }).fill("Bean");
  await expect(page.locator(".friend-card")).toHaveCount(1);
});

test("clock updates do not replay login entrance or replace directory cards", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.goto("/");
  await expect(page.locator(".friend-card")).toHaveCount(12);
  await page.locator(".friend-card").first().evaluate(el => el.setAttribute("data-motion-test", "preserved"));
  await page.clock.fastForward(65_000);
  await expect(page.locator('.friend-card[data-motion-test="preserved"]')).toHaveCount(1);
  await expect(page.locator(".date-display strong")).toContainText("10:31");
});

test("directory icon controls offer a 44px touch target", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Search friends by nickname" }).fill("Mild");
  const controls = [page.getByRole("button", { name: "Clear search" }), page.getByRole("button", { name: "Theme preferences" })];
  if (info.project.name === "desktop") controls.push(page.getByRole("button", { name: "Grid view", exact: true }), page.getByRole("button", { name: "List view" }));
  for (const control of controls) {
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test("repeated filters keep focus and avoid stale links during motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search friends by nickname" });
  await search.fill("Mild");
  await expect(search).toBeFocused();
  await expect(page.locator(".friend-card")).toHaveCount(1);
  await search.fill("Bean");
  await expect(search).toBeFocused();
  await expect(page.locator(".friend-card")).toHaveCount(1);
  await expect(page.locator(".friend-card")).toContainText("Bean");
  await expect(page.getByText("Mild", { exact: true })).toHaveCount(0);
});

test("mobile selected day survives a manual theme change", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "Mobile agenda only");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.goto("/friends/bean");
  await expect(page.getByRole("button", { name: "Switch to Dark Mode" })).toBeEnabled();
  const day = page.getByRole("group", { name: "Select timetable day" }).getByRole("button", { name: "Wed" });
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Switch to Dark Mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(day).toHaveAttribute("aria-pressed", "true");
});

test("loading skeleton uses the same card geometry and is static in reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const result = await page.evaluate(() => {
    const root = document.createElement("div");
    root.className = "friend-grid directory-skeleton";
    root.innerHTML = '<div class="friend-skeleton"><div></div><div></div><div></div></div>';
    document.querySelector("main")!.append(root);
    const card = root.firstElementChild!;
    const style = getComputedStyle(card);
    const inner = getComputedStyle(card.firstElementChild!);
    const data = { radius: style.borderRadius, border: style.borderTopWidth, animation: inner.animationName };
    root.remove();
    return data;
  });
  expect(result).toEqual({ radius: "16px", border: "1px", animation: "none" });
});

test("availability badges use semantic fills with a visible label", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  const free = page.locator(".friend-card .status-free").first();
  const inClass = page.locator(".friend-card .status-in-class").first();
  await expect(free).toBeVisible();
  await expect(free).toContainText("Free now");
  await expect(free).toHaveCSS("background-color", "rgb(227, 240, 236)");
  await expect(inClass).toContainText("In class");
  await expect(inClass).toHaveCSS("background-color", "rgb(244, 236, 227)");
});

test("filter and theme controls provide motion-safe press feedback", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const controls = [
    page.getByRole("group", { name: "Filter by availability" }).getByRole("button", { name: /Everyone/ }),
    page.getByRole("button", { name: "Theme preferences" }),
  ];
  for (const control of controls) {
    await expect(control).toBeEnabled();
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await expect.poll(() => control.evaluate(el => getComputedStyle(el).transform)).not.toBe("none");
    await expect(control).toHaveCSS("transition-duration", /0\.1s/);
    await page.mouse.up();
    await expect.poll(() => control.evaluate(el => getComputedStyle(el).transform)).toBe("none");
  }
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const control = controls[0];
  const box = await control.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await expect(control).toHaveCSS("transform", "none");
  await page.mouse.up();
});

test("timetable press feedback leaves event actions usable", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-10-19T10:30:00+07:00") });
  await page.goto("/friends/bean");
  const event = page.locator(info.project.name === "mobile" ? ".agenda-event" : ".timetable-event").first();
  await event.evaluate(el => el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
  await expect.poll(() => event.evaluate(el => {
    const box = el.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest("button") === el;
  })).toBe(true);
  const box = await event.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await expect.poll(() => event.evaluate(el => getComputedStyle(el).transform)).not.toBe("none");
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(event).toBeFocused();
});

test("dialog exit retains its content and returns focus, including reduced motion", async ({ page }) => {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/my-timetable");
    const trigger = page.getByRole("button", { name: "Set semester", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Your semester" })).toBeVisible();
    await dialog.evaluate(el => {
      const target = el as HTMLElement & { exitSnapshot?: { title: string; animation: string } };
      new MutationObserver(() => {
        if (target.dataset.state === "closed") {
          target.exitSnapshot = { title: target.querySelector("h2")?.textContent ?? "", animation: getComputedStyle(target).animationName };
          (window as unknown as { dialogExit?: typeof target.exitSnapshot }).dialogExit = target.exitSnapshot;
        }
      }).observe(target, { attributes: true, attributeFilter: ["data-state"] });
    });
    await page.keyboard.press("Escape");
    if (reducedMotion === "no-preference") {
      await expect.poll(() => page.evaluate(() => (window as unknown as { dialogExit?: { title: string; animation: string } }).dialogExit)).toEqual({ title: "Your semester", animation: "dialog-leave" });
    }
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});
