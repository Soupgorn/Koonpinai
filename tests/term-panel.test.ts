import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { termStillRunning } from "../src/lib/term/model";
import { TermPanel } from "../src/components/term-panel";

const a = { key: "2569/1", name: "Semester 1 / 2569", start: "2026-06-29", end: "2026-11-07" };
const b = { key: "2569/2", name: "Semester 2 / 2569", start: "2026-11-30", end: "2027-04-03" };
const source = { terms: [a, b], attemptedAt: "2026-12-16T00:00:00.000Z", succeededAt: "2026-12-16T00:00:00.000Z", error: null as string | null };
const render = (over: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(TermPanel, { active: { ...a, revision: 1 }, source, impact: { members: 2, classes: 5 }, today: "2026-12-16", sample: true, ...over }));

test("running through the last Bangkok day", () => {
  const t = { ...a, revision: 1 };
  assert.equal(termStillRunning(t, new Date("2026-11-07T16:59:00Z")), true);
  assert.equal(termStillRunning(t, new Date("2026-11-07T17:00:00Z")), false);
});
test("a newer detected term waits for confirmation", () => {
  const html = render();
  assert.match(html, /New semester waiting for confirmation/);
  assert.match(html, /Start new semester/);
});
test("nothing pending still allows manual entry", () => {
  const html = render({ active: { ...b, revision: 2 } });
  assert.doesNotMatch(html, /waiting for confirmation/);
  assert.match(html, /Start new semester/);
});
test("a read error shows with the last success time", () => {
  const html = render({ source: { ...source, error: "NO_TERMS_FOUND" } });
  assert.match(html, /Couldn’t read the OIA page/);
  assert.match(html, /16 Dec 2026/);
});
test("changed dates for the running term show both ranges", () => {
  const html = render({ active: { ...b, end: "2027-03-20", revision: 2 } });
  assert.match(html, /2027-03-20/);
  assert.match(html, /2027-04-03/);
});
test("the first semester deletes nothing", () => {
  const html = render({ active: null });
  assert.match(html, /Set first semester/);
  assert.match(html, /No classes will be deleted/);
});
