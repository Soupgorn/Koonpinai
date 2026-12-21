import { expect, test } from "@playwright/test";

test("timetable orientation has a visible entrance and honors reduced motion", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "Orientation controls are hidden in the mobile agenda.");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/friends/bean");
  const horizontal = page.locator(".horizontal-timetable-scroll");
  await page.getByRole("group", { name: "Timetable orientation" }).getByRole("button", { name: "Horizontal" }).click();
  await expect(horizontal).toBeVisible();
  const motion = await horizontal.evaluate((element) => {
    const style = getComputedStyle(element);
    return { name: style.animationName, duration: style.animationDuration };
  });
  expect(motion.name).toBe("timetable-orientation-enter");
  expect(motion.duration).toBe("0.36s");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("group", { name: "Timetable orientation" }).getByRole("button", { name: "Vertical" }).click();
  const reduced = await page.locator(".desktop-timetable").evaluate((element) => getComputedStyle(element).animationDuration);
  expect(reduced).toBe("0s");
});
