import { expect, test } from "@playwright/test";

test("the main admin page links to timetable review", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Timetable review" })).toHaveAttribute("href", "/admin/verification");
});
