import { expect, test } from "@playwright/test";

for (const theme of ["light", "dark"] as const) {
  test(`Everyone shows weekday availability and exact counts in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.setFixedTime(new Date("2026-08-05T03:00:00Z"));
    await page.goto("/everyone");
    const week = page.getByRole("region", { name: "Group availability by day" });
    await expect(week.getByRole("button")).toHaveCount(5);
    await expect(week.getByRole("button", { name: /Saturday|Sunday/ })).toHaveCount(0);
    const best = page.getByRole("region", { name: "Best times to meet" });
    await expect(best.getByRole("button").first()).toHaveText(/\d+ of \d+ available · \d/);
    await best.getByRole("button").first().click();
    const days = page.getByRole("group", { name: "Day", exact: true });
    await expect(days.getByRole("button")).toHaveCount(5);
    await expect(page.locator(".sbs-window").first()).toHaveAttribute("aria-label", /available/);
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(page.locator(".sbs-window")).toHaveCount(0);
  });
}
