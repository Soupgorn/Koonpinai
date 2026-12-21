// Reads every rendered bench picture through the production reader (findCells +
// readList, with tesseract.js in Node) and scores it against the truth.
//   npm run bench:import -- --limit=3
//   npm run bench:import -- --only=case-007,case-010 --concurrency=2

import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { createCanvas, loadImage, type Image } from "@napi-rs/canvas";
import { createWorker, PSM } from "tesseract.js";
import { findCells, readList, type ImportedClass, type Model, type OcrRead, type Pixels } from "../../src/lib/timetable/import";
import { makeCases } from "./cases";
import { scoreCase, summarize, type CaseScore, type Field } from "./score";

const OUT = path.resolve("tmp/import-bench");
const LANG = path.join(OUT, "lang");
const LANG_SOURCES = [
  "node_modules/@tesseract.js-data/tha/4.0.0_best_int/tha.traineddata.gz",
  "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
];
const LANGUAGES: Record<Model, string[]> = { mixed: ["tha", "eng"], thai: ["tha"], latin: ["eng"] };
const WORST = 15;

function option(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find(arg => arg.startsWith(prefix))?.slice(prefix.length);
}

async function pixelsOf(image: Image): Promise<Pixels> {
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, image.width, image.height);
  return { data, width, height };
}

type Workers = Record<Model, Awaited<ReturnType<typeof createWorker>>>;

async function startWorkers(): Promise<Workers> {
  const workers = {} as Workers;
  try {
    for (const model of Object.keys(LANGUAGES) as Model[]) {
      workers[model] = await createWorker(LANGUAGES[model], 1, { langPath: LANG, cacheMethod: "none" });
      await workers[model].setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    }
  } catch (error) {
    await stopWorkers(workers);
    throw error;
  }
  return workers;
}

async function stopWorkers(workers: Partial<Workers>): Promise<void> {
  await Promise.all(Object.values(workers).map(w => w?.terminate()));
}

/** Reads one picture with the production code path; returns the classes it found. */
async function readCase(workers: Workers, jpeg: Buffer): Promise<ImportedClass[]> {
  const image = await loadImage(jpeg);
  const rows = findCells(await pixelsOf(image));
  return readList(rows,
    (box, zoom) => {
      const width = Math.round(box.width * zoom), height = Math.round(box.height * zoom);
      const cell = createCanvas(width, height);
      cell.getContext("2d").drawImage(image, box.left, box.top, box.width, box.height, 0, 0, width, height);
      return cell.toBuffer("image/png");
    },
    async (model, png) => {
      const { data } = await workers[model].recognize(png, {}, { text: true, blocks: true });
      return {
        text: data.text,
        words: (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))),
      } satisfies OcrRead;
    });
}

function describeMisses(score: CaseScore): string[] {
  return score.misses.map(m => `    class ${m.index + 1} ${m.field}: expected "${m.expected}" got "${m.actual}"`);
}

function percent(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

async function main(): Promise<void> {
  const only = option("only")?.split(",").map(id => id.trim());
  const limit = option("limit") ? Number(option("limit")) : undefined;
  const concurrency = Math.max(1, Number(option("concurrency") ?? 3));

  let cases = makeCases();
  if (only) cases = cases.filter(c => only.includes(c.id));
  if (limit) cases = cases.slice(0, limit);

  const ready: typeof cases = [];
  for (const c of cases) {
    if (existsSync(path.join(OUT, `${c.id}.jpg`)) && existsSync(path.join(OUT, `${c.id}.json`))) ready.push(c);
    else console.warn(`skip ${c.id}: picture or truth missing in tmp/import-bench (run bench:import:render)`);
  }
  if (!ready.length) throw new Error("No rendered cases to read.");

  await mkdir(LANG, { recursive: true });
  for (const source of LANG_SOURCES) await copyFile(source, path.join(LANG, path.basename(source)));

  const started = Date.now();
  const scores: CaseScore[] = [];
  let next = 0, finished = 0;

  const lane = async (): Promise<void> => {
    const workers = await startWorkers();
    try {
      while (next < ready.length) {
        const c = ready[next++];
        const t0 = Date.now();
        const jpeg = await readFile(path.join(OUT, `${c.id}.jpg`));
        const want = JSON.parse(await readFile(path.join(OUT, `${c.id}.json`), "utf8")) as ImportedClass[];
        const got = await readCase(workers, jpeg);
        const score = scoreCase(c.id, want, got);
        scores.push(score);
        finished++;
        const seconds = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`${c.id} ${finished}/${ready.length} ${score.exact}/${score.expectedCount} exact ${seconds}s`);
      }
    } finally {
      await stopWorkers(workers);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, ready.length) }, lane));

  scores.sort((a, b) => a.id.localeCompare(b.id));
  const summary = summarize(scores);
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, "report.json"), JSON.stringify({ summary, scores }, null, 2));

  console.log("");
  console.log(`cases ${summary.cases}, classes ${summary.classes}`);
  console.log(`cases with every row counted: ${summary.countRight}/${summary.cases}`);
  for (const field of ["code", "name", "section", "day", "start", "end", "room"] as Field[]) {
    console.log(`${field.padEnd(8)} ${percent(summary.field[field])}`);
  }
  console.log(`exact    ${percent(summary.exact)}`);

  const worst = [...scores]
    .sort((a, b) => (a.exact / Math.max(1, a.expectedCount)) - (b.exact / Math.max(1, b.expectedCount)) || b.misses.length - a.misses.length)
    .slice(0, WORST);
  console.log("");
  console.log(`worst ${worst.length} cases:`);
  for (const score of worst) {
    console.log(`${score.id} exact ${score.exact}/${score.expectedCount} count ${score.actualCount}/${score.expectedCount} misses ${score.misses.length}`);
    for (const line of describeMisses(score)) console.log(line);
  }
  console.log("");
  console.log(`total ${((Date.now() - started) / 1000).toFixed(1)}s, report ${path.join(OUT, "report.json")}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
