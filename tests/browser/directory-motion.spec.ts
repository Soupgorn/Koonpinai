import { expect, test } from "@playwright/test";

test("compact directory preserves filters, search and preference", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.goto("/");
  const compact = page.getByRole("button", { name: "Compact grid view" });
  await expect(compact).toBeVisible();
  const availability = page.getByRole("group", { name: "Filter by availability" });
  const free = availability.getByRole("button", { name: /Free now/ });
  await free.click();
  const search = page.getByRole("textbox", { name: "Search friends by nickname" });
  await search.fill(" ");
  await expect(page.locator(".friend-card")).toHaveCount(5);
  await compact.click();
  await expect(compact).toHaveAttribute("aria-pressed", "true");
  await expect(free).toHaveAttribute("aria-pressed", "true");
  await expect(search).toHaveValue(" ");
  const cards = page.locator(".friend-compact .friend-card");
  await expect(cards).toHaveCount(5);
  const first = await cards.nth(0).boundingBox();
  const second = await cards.nth(1).boundingBox();
  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  expect(first!.width).toBeGreaterThanOrEqual(148);
  expect(second!.y).toBe(first!.y);
  await expect(cards.first()).toHaveAccessibleName(/\S/);
  await search.fill("Mild");
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await page.reload();
  await expect(compact).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Grid view", exact: true }).click();
  const otherTab = await page.context().newPage();
  await otherTab.goto("/");
  await otherTab.getByRole("button", { name: "Compact grid view" }).click();
  await expect(compact).toHaveAttribute("aria-pressed", "true");
  await otherTab.close();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`search uses one visible focus ring in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const search = page.getByRole("textbox", { name: "Search friends by nickname" });
    await search.focus();
    const rings = await search.evaluate(input => {
      const outer = getComputedStyle(input.parentElement!);
      return { inner: getComputedStyle(input).outlineStyle, outer: outer.outlineStyle, color: outer.outlineColor };
    });
    expect(rings).toMatchObject({ inner: "none", outer: "solid" });
    expect(rings.color).not.toBe("rgba(0, 0, 0, 0)");
  });
}


test("route transitions preserve history and skip motion when requested", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const transitions: string[] = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      if (this.matches("main") && Array.isArray(keyframes)) {
        const translate = keyframes[0]?.translate;
        if (typeof translate === "string") transitions.push(translate);
      }
      return animate.call(this, keyframes, options);
    };
    document.addEventListener("test:read-transitions", () => {
      document.documentElement.dataset.transitions = JSON.stringify(transitions);
    });
  });
  const readTransitions = () => page.evaluate(() => {
    document.dispatchEvent(new Event("test:read-transitions"));
    return JSON.parse(document.documentElement.dataset.transitions!);
  });

  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.goto("/");
  await page.locator('.friend-card[href="/friends/bean"]').click();
  await expect(page).toHaveURL(/\/friends\/bean$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "In Discrete Mathematics" })).toBeVisible({ timeout: 20_000 });
  await expect.poll(readTransitions).toEqual([info.project.name === "desktop" ? "8px 0" : "0px 0"]);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(readTransitions).toEqual(
    info.project.name === "desktop" ? ["8px 0", "-8px 0"] : ["0px 0", "0px 0"],
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('.friend-card[href="/friends/bean"]').click();
  await expect(page.getByRole("heading", { name: "In Discrete Mathematics" })).toBeVisible({ timeout: 20_000 });
  expect(await readTransitions()).toHaveLength(2);
});

test("timetable orientation preserves class count and preference", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "Mobile uses the agenda at this viewport.");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/friends/bean");
  const controls = page.getByRole("group", { name: "Timetable orientation" });
  const vertical = page.locator(".desktop-timetable .timetable-event");
  await expect(vertical.first()).toBeVisible();
  const count = await vertical.count();
  await controls.getByRole("button", { name: "Horizontal" }).click();
  const horizontal = page.locator(".horizontal-event");
  await expect(horizontal).toHaveCount(count);
  await expect(vertical).toHaveCount(0);
  await page.reload();
  await expect(controls.getByRole("button", { name: "Horizontal" })).toHaveAttribute("aria-pressed", "true");
  await controls.getByRole("button", { name: "Vertical" }).click();
  await expect(vertical).toHaveCount(count);
});

test("directory view changes animate card geometry only with motion enabled", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      if (this.matches(".friend-card") && Array.isArray(frames) && frames[0]?.transform?.toString().includes("scale(")) {
        animation.pause();
        animation.currentTime = Number(animation.effect?.getComputedTiming().duration) / 2;
      }
      return animation;
    };
  });
  await page.clock.install({ time: new Date("2026-10-20T10:30:00+07:00") });
  await page.goto("/");
  await page.getByRole("button", { name: "Compact grid view" }).click();
  await expect.poll(() => page.locator(".compact-friend-card").evaluateAll(cards =>
    cards.some(card => getComputedStyle(card).transform !== "none"),
  )).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "List view" }).click();
  await expect.poll(() => page.locator(".friend-list .friend-card").evaluateAll(cards =>
    cards.length > 0 && cards.every(card => card.getAnimations().length === 0),
  )).toBe(true);
});
