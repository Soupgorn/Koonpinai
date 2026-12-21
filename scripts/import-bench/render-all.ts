// Renders every bench case to tmp/import-bench/<id>.jpg (+ <id>.json with the
// expected classes), then checks that findCells finds every course row.
//   npm run bench:import:render -- --only=case-007,case-010

import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { findCells, type Pixels } from "../../src/lib/timetable/import";
import { expected, makeCases, type BenchCase } from "./cases";
import { PAGE_HEIGHT, PAGE_WIDTH, renderCase } from "./render";

const OUT = path.resolve("tmp/import-bench");

function option(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find(arg => arg.startsWith(prefix))?.slice(prefix.length);
}

async function pixelsOf(jpeg: Buffer): Promise<Pixels> {
  const image = await loadImage(jpeg);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, image.width, image.height);
  return { data, width, height };
}

const isSqueezed = (c: BenchCase) => c.rows.some(r => r.instructors.length >= 10);

/** One example per look, for visual review. */
function previewPicks(cases: BenchCase[]): Record<string, string> {
  const picks: Record<string, string> = {};
  const normal = cases.find(c => c.layout === "new" && c.dpr === 1.383 && !isSqueezed(c));
  const squeezed = cases.find(isSqueezed);
  const old = cases.find(c => c.layout === "old");
  if (normal) picks["preview-normal.jpg"] = `${normal.id}.jpg`;
  if (squeezed) picks["preview-squeezed.jpg"] = `${squeezed.id}.jpg`;
  if (old) picks["preview-old.jpg"] = `${old.id}.jpg`;
  return picks;
}

async function main(): Promise<void> {
  const only = option("only")?.split(",").map(id => id.trim());
  const all = makeCases();
  const cases = only ? all.filter(c => only.includes(c.id)) : all;
  await mkdir(OUT, { recursive: true });

  const browser = await chromium.launch();
  const mismatches: string[] = [];
  let matched = 0;
  try {
    for (const c of cases) {
      const page = await browser.newPage({
        viewport: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
        deviceScaleFactor: c.dpr,
      });
      let jpeg: Buffer;
      try {
        jpeg = await renderCase(page, c);
      } finally {
        await page.close();
      }
      await writeFile(path.join(OUT, `${c.id}.jpg`), jpeg);
      await writeFile(path.join(OUT, `${c.id}.json`), JSON.stringify(expected(c), null, 2));

      const found = findCells(await pixelsOf(jpeg)).length;
      if (found === c.rows.length) {
        matched++;
      } else {
        mismatches.push(c.id);
        console.log(`MISMATCH ${c.id} layout=${c.layout} dpr=${c.dpr} expected rows ${c.rows.length}, found ${found}`);
      }
    }
  } finally {
    await browser.close();
  }

  for (const [target, source] of Object.entries(previewPicks(cases))) {
    await copyFile(path.join(OUT, source), path.join(OUT, target));
  }

  console.log(`layout: ${matched}/${cases.length} cases found every row`);
  if (mismatches.length) {
    console.log(`failing: ${mismatches.join(", ")}`);
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
