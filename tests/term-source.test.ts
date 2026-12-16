import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTerms } from "../src/lib/term/parse";
import { nextTerm } from "../src/lib/term/model";
import { createTermSource } from "../src/lib/term/source";

const page = readFileSync("tests/fixtures/oia-incoming.html", "utf8");
const a = { name: "Semester 1 / 2569", start: "2026-06-29", end: "2026-11-07" };
const b = { name: "Semester 2 / 2569", start: "2026-11-30", end: "2027-04-03" };
const line = (dates: string) => `<h4><span>Semester 1/2026: ${dates} </span></h4>`;

test("reads both terms from the OIA markup", () => assert.deepEqual(parseTerms(page), [a, b]));
test("accepts dash entities and drops impossible or implausible terms", () => {
  assert.deepEqual(parseTerms(line("June 29, 2026 &#8211; November 7, 2026")), [a]);
  for (const dates of ["February 30, 2026 – June 30, 2026", "November 7, 2026 – June 29, 2026", "June 29, 2026 – August 23, 2026", "June 29, 2026 – January 26, 2027"])
    assert.deepEqual(parseTerms(line(dates)), [], dates);
});
test("suggests only an unfinished term newer than the open one", () => {
  assert.deepEqual(nextTerm([a, b], null, "2026-12-16"), b);
  assert.deepEqual(nextTerm([a, b], { name: a.name, start: a.start }, "2026-12-16"), b);
  assert.equal(nextTerm([a, b], { name: b.name, start: b.start }, "2026-12-16"), null);
  assert.equal(nextTerm([a, b], { name: "2/2569 (typed by admin)", start: b.start }, "2026-12-16"), null);
  assert.equal(nextTerm([a], { name: "Semester 2 / 2568", start: "2025-11-24" }, "2026-12-16"), null);
});

function source(responses: (() => Promise<Response>)[]) {
  let calls = 0;
  const request = (async () => responses[Math.min(calls++, responses.length - 1)]()) as typeof fetch;
  return { read: createTermSource(request, () => new Date("2026-12-16T00:00:00Z")), calls: () => calls };
}
test("first status reads once, later ones reuse the result", async () => {
  const s = source([async () => new Response(page)]);
  assert.deepEqual(await s.read.status(), { terms: [a, b], succeededAt: "2026-12-16T00:00:00.000Z", error: null });
  await s.read.status();
  assert.equal(s.calls(), 1);
});
for (const [name, code, respond] of [
  ["maintenance page", "NO_TERMS_FOUND", async () => new Response("<h1>Maintenance</h1>")],
  ["HTTP 500", "HTTP_500", async () => new Response("no", { status: 500 })],
  ["network failure", "FETCH_FAILED", async () => { throw new Error("offline"); }],
  ["oversized body", "RESPONSE_TOO_LARGE", async () => new Response("x".repeat(2 * 1024 * 1024 + 1))],
] as const)
  test(`${name} keeps the previous terms and records ${code}`, async () => {
    const s = source([async () => new Response(page), respond]);
    await s.read.refresh();
    await s.read.refresh();
    assert.deepEqual(await s.read.status(), { terms: [a, b], succeededAt: "2026-12-16T00:00:00.000Z", error: code });
  });
