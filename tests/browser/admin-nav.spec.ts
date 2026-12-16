import { expect, test } from "@playwright/test";

test("the main admin page links to the semester page", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Semester" })).toHaveAttribute("href", "/admin/semester");
});
