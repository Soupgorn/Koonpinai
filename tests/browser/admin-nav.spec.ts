import { expect, test } from "@playwright/test";

test("the main admin page links to the semester page", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Semester" })).toHaveAttribute("href", "/admin/semester");
});

test("admin member search preserves access links and clears with the keyboard", async ({ page }) => {
  await page.goto("/admin");
  const members = page.getByRole("region", { name: "Active member timetables" });
  const search = members.getByRole("textbox", { name: "Search active members" });
  await search.fill("Bean");
  await expect(members.getByRole("link")).toHaveCount(1);
  await expect(members.getByRole("link")).toHaveAttribute("href", "/friends/bean");
  await search.fill("not-a-member");
  await expect(members.getByRole("heading", { name: "No matching members" })).toBeVisible();
  await search.press("Tab");
  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  expect(await members.getByRole("link").count()).toBeGreaterThan(1);
});
