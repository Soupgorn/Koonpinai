import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { syncTerms } from "../src/lib/term/sync";
import type { DetectedTerm } from "../src/lib/term/model";

const page = readFileSync("tests/fixtures/oia-incoming.html", "utf8");
function harness(respond: () => Promise<Response>) {
  const calls: { success: DetectedTerm[][]; failure: string[] } = { success: [], failure: [] };
  const repo = {
    async recordSuccess(terms: DetectedTerm[]) { calls.success.push(terms); },
    async recordFailure(code: string) { calls.failure.push(code); },
  };
  return { calls, run: () => syncTerms({ fetch: respond as typeof fetch, repo }) };
}

test("success stores parsed terms", async () => {
  const h = harness(async () => new Response(page));
  assert.deepEqual(await h.run(), { ok: true, error: null });
  assert.equal(h.calls.success[0].length, 2);
  assert.deepEqual(h.calls.failure, []);
});

for (const [name, code, respond] of [
  ["200 maintenance page", "NO_TERMS_FOUND", async () => new Response("<h1>Maintenance</h1>")],
  ["HTTP 500", "HTTP_500", async () => new Response("no", { status: 500 })],
  ["thrown or aborted fetch", "FETCH_FAILED", async () => { throw new Error("aborted"); }],
  ["body over 2 MB", "RESPONSE_TOO_LARGE", async () => new Response("x".repeat(2 * 1024 * 1024 + 1))],
] as const)
  test(`${name} records ${code} and keeps previous terms`, async () => {
    const h = harness(respond);
    assert.deepEqual(await h.run(), { ok: false, error: code });
    assert.deepEqual(h.calls.failure, [code]);
    assert.deepEqual(h.calls.success, []);
  });
