import { extractJpegs, findCells, readList, type ImportedClass, type Model } from "./import";

/** Runs entirely in the browser: the PDF is never uploaded. */
export async function readTimetablePdf(file: File, progress: (percent: number) => void): Promise<ImportedClass[]> {
  if (file.size > 15_000_000) throw new Error("This file is too large. Choose the timetable PDF from KMITL.");
  const pages = extractJpegs(new Uint8Array(await file.arrayBuffer()));
  const lists = [];
  for (const jpeg of pages.slice(1, 6)) {
    const bitmap = await createImageBitmap(new Blob([jpeg], { type: "image/jpeg" }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(bitmap, 0, 0); bitmap.close();
    const rows = findCells(context.getImageData(0, 0, canvas.width, canvas.height));
    if (rows.length) lists.push({ canvas, rows });
  }
  const total = lists.reduce((n, list) => n + list.rows.length, 0);
  if (!total) throw new Error("No class list found. Choose the unedited timetable PDF downloaded from KMITL.");
  const { createWorker, PSM } = await import("tesseract.js");
  const languages: Record<Model, string[]> = { mixed: ["tha", "eng"], thai: ["tha"], latin: ["eng"] };
  const workers = {} as Record<Model, Awaited<ReturnType<typeof createWorker>>>;
  const cell = document.createElement("canvas");
  try {
    for (const model of Object.keys(languages) as Model[]) {
      workers[model] = await createWorker(languages[model], 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr/lang", workerBlobURL: false });
      await workers[model].setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    }
    const classes: ImportedClass[] = [];
    let done = 0;
    for (const { canvas, rows } of lists) {
      classes.push(...await readList(rows,
        (box, zoom) => {
          cell.width = Math.round(box.width * zoom); cell.height = Math.round(box.height * zoom);
          cell.getContext("2d")!.drawImage(canvas, box.left, box.top, box.width, box.height, 0, 0, cell.width, cell.height);
          return cell;
        },
        async (model, image) => {
          const { data } = await workers[model].recognize(image, {}, { text: true, blocks: true });
          return { text: data.text, words: (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))) };
        },
        () => progress(Math.round((++done / total) * 100))));
    }
    return classes;
  } finally {
    await Promise.all(Object.values(workers).map(w => w.terminate()));
  }
}
