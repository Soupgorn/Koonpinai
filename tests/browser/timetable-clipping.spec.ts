import { test, expect } from "@playwright/test";
for (const path of ["/my-timetable", "/friends/bean", "/everyone", "/"]) {
  test(`no clipped text ${path}`, async ({ page }) => {
    await page.goto(path);
    const horizontal = page.getByRole("button", { name: "Horizontal", exact: true });
    for (const mode of ["vertical", "horizontal"]) {
      if (mode === "horizontal") { if (!(await horizontal.count()) || !(await horizontal.isVisible())) continue; await horizontal.click(); }
      await page.waitForTimeout(300);
      const bad = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(".timetable-event, .horizontal-event, .agenda-event, [class*='everyone'] button, [class*='everyone'] [class*='cell']")) {
          if (el.offsetParent === null) continue;
          const r = el.getBoundingClientRect(); if (!r.height) continue;
          for (const c of Array.from(el.children) as HTMLElement[]) {
            const cr = c.getBoundingClientRect(); if (!cr.height || getComputedStyle(c).display === "none") continue;
            if (cr.bottom > r.bottom + 0.5 || cr.right > r.right + 0.5) { out.push(`${el.className.slice(0, 40)} | ${(c.textContent || "").slice(0, 30)} | over ${(cr.bottom - r.bottom).toFixed(1)}`); break; }
          }
        }
        return out;
      });
      expect(bad).toEqual([]);
    }
  });
}
