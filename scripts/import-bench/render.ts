// Draws a BenchCase as a KMITL-style list page and screenshots it as a JPEG.
// The look (fonts, colours, border widths, column widths, header band height)
// follows the real KMITL page 2 that the importer reads; every name is fake.

import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { WEEKDAY_NAMES, type BenchCase, type BenchRow } from "./cases";

/** Fontsource files used for the page text (Thai and Latin subsets). */
export const FONT_DIR = path.resolve("node_modules/@fontsource-variable/noto-sans-thai/files");

export const PAGE_WIDTH = 2295;
export const PAGE_HEIGHT = 1624;

const THAI_RANGE = "U+0E01-0E5B,U+200C-200D,U+25CC";
const LATIN_RANGE = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";

const COLUMNS = {
  new: [185, 706, 156, 350, 341, 417],
  old: [200, 632, 125, 379, 369, 450],
} as const;
const HEADERS = ["รหัสวิชา", "ชื่อวิชา", "กลุ่ม", "วัน-เวลาเรียน", "ห้องเรียน", "อาจารย์ผู้สอน"];
const RULE = "rgb(242,225,215)";

const fontCache = new Map<string, string>();

function fontFace(fontDir: string, file: string, range: string): string {
  const key = path.join(fontDir, file);
  let data = fontCache.get(key);
  if (data === undefined) {
    data = readFileSync(key).toString("base64");
    fontCache.set(key, data);
  }
  return `@font-face{font-family:"Noto Sans Thai Variable";src:url(data:font/woff2;base64,${data}) format("woff2");font-weight:100 900;font-style:normal;unicode-range:${range};}`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
}

function rowHtml(row: BenchRow, index: number): string {
  const bg = index % 2 === 0 ? "#fff" : "rgb(255,250,246)";
  const cell = (content: string, column: number) =>
    `<td style="background:${bg};border-top:2px solid ${RULE};${column > 0 ? "border-left:1px solid rgb(240,230,222);" : ""}">${content}</td>`;
  const time = row.meetings.map(m => `<div style="margin:10px 0">${WEEKDAY_NAMES[m.day]} ${m.start} - ${m.end}</div>`).join("");
  const instructors = row.instructors.map(name => `<div>${escapeHtml(name)}</div>`).join("");
  return `<tr>${[
    cell(escapeHtml(row.code), 0),
    cell(`<span style="color:rgb(25,118,211)">${escapeHtml(row.name)}</span>`, 1),
    cell(`<div>${escapeHtml(row.section)}</div><span class="pill">${row.kind}</span>`, 2),
    cell(time, 3),
    cell(escapeHtml(row.room), 4),
    cell(instructors, 5),
  ].join("")}</tr>`;
}

/** The full HTML document for one case; `fontDir` holds the fontsource woff2 files. */
export function pageHtml(c: BenchCase, fontDir: string): string {
  const widths = COLUMNS[c.layout];
  const cols = widths.map(w => `<col style="width:${w}px">`).join("");
  const head = HEADERS.map((label, i) =>
    `<th style="${i > 0 ? "border-left:1px solid rgb(240,230,222);" : ""}">${label}</th>`).join("");
  const body = c.rows.map(rowHtml).join("");
  return `<!DOCTYPE html>
<html lang="th"><head><meta charset="utf-8"><title>ตารางเรียนส่วนบุคคล</title><style>
${fontFace(fontDir, "noto-sans-thai-thai-wght-normal.woff2", THAI_RANGE)}
${fontFace(fontDir, "noto-sans-thai-latin-wght-normal.woff2", LATIN_RANGE)}
html,body{margin:0;padding:0;background:#fff}
body{width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;overflow:hidden;position:relative;font-family:"Noto Sans Thai Variable",sans-serif;font-size:20px;line-height:1.5;color:rgb(32,32,32)}
#page{position:absolute;top:60px;left:0;width:${PAGE_WIDTH}px}
.head{position:relative;height:193px}
.kmitl{position:absolute;left:80px;top:45px;font-size:64px;font-weight:700;color:#f26522;line-height:1}
.info{position:absolute;left:290px;top:40px}
.info h1{margin:0 0 4px;font-size:26px;font-weight:700;color:#5b3a2e;line-height:1.4}
.rule{position:absolute;left:70px;top:193px;width:2155px;height:2px;background:${RULE}}
table.list{border:2px solid ${RULE};border-radius:18px;overflow:hidden;border-collapse:separate;border-spacing:0;table-layout:fixed;width:2155px;margin:43px 0 0 70px}
table.list thead th{height:46px;padding:0;background:rgb(253,240,224);font-size:17px;font-weight:700;color:#5b3a2e;text-align:center}
table.list thead th:first-child{border-top-left-radius:16px}
table.list thead th:last-child{border-top-right-radius:16px}
table.list td{padding:14px 16px;vertical-align:middle;text-align:left;word-wrap:break-word}
table.list tr:last-child td:first-child{border-bottom-left-radius:16px}
table.list tr:last-child td:last-child{border-bottom-right-radius:16px}
.pill{display:inline-block;margin-top:6px;font-size:13px;line-height:1.5;background:rgb(225,225,225);border-radius:999px;padding:0 18px}
</style></head><body>
<div id="page">
  <div class="head">
    <div class="kmitl">KMITL</div>
    <div class="info">
      <h1>ตารางเรียนส่วนบุคคล</h1>
      <div>รหัสนักศึกษา: 6500000</div>
      <div>ชื่อ-นามสกุล: นักศึกษา ทดสอบ</div>
      <div>ภาคการศึกษา: 2 / 2569</div>
      <div>ข้อมูล ณ: 21 ธันวาคม 2569</div>
    </div>
    <div class="rule"></div>
  </div>
  <table class="list">
    <colgroup>${cols}</colgroup>
    <thead><tr>${head}</tr></thead>
    <tbody>${body}</tbody>
  </table>
</div>
</body></html>`;
}

/**
 * Renders one case to JPEG bytes. The page must already have the case's
 * viewport and deviceScaleFactor (set by the caller through `newPage`).
 */
export async function renderCase(page: Page, c: BenchCase): Promise<Buffer> {
  await page.setContent(pageHtml(c, FONT_DIR), { waitUntil: "load" });
  await page.evaluate(async () => {
    await document.fonts.load('20px "Noto Sans Thai Variable"', "ทดสอบ");
    await document.fonts.load('20px "Noto Sans Thai Variable"', "KMITL");
    await document.fonts.ready;
    // A squeezed table: shrink the whole content block to fit the page, centred.
    const block = document.getElementById("page");
    if (!block) throw new Error("page block missing");
    const height = block.getBoundingClientRect().height;
    if (60 + height > 1624 - 70) {
      block.style.transformOrigin = "top center";
      block.style.transform = `scale(${(1624 - 130) / height})`;
    }
  });
  return page.screenshot({ type: "jpeg", quality: c.jpegQuality, fullPage: false });
}
