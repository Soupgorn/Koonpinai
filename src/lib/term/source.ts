import { parseTerms } from "./parse";
import type { DetectedTerm } from "./model";

export const SOURCE_URL = "https://oia.kmitl.ac.th/incoming-programs/";
const LIMIT = 2 * 1024 * 1024;
export interface TermStatus { terms: DetectedTerm[]; succeededAt: string | null; error: string | null }

class SourceError extends Error {}

async function readPage(request: typeof fetch) {
  const response = await request(SOURCE_URL, { redirect: "error", signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!response.ok) throw new SourceError(`HTTP_${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body!.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.byteLength;
    if (size > LIMIT) { await reader.cancel(); throw new SourceError("RESPONSE_TOO_LARGE"); }
    chunks.push(next.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Remembers what the page last said. Only a suggestion: it never opens a semester. */
export function createTermSource(request: typeof fetch = fetch, now: () => Date = () => new Date()) {
  let state: TermStatus = { terms: [], succeededAt: null, error: null };
  let attempted = false;
  async function refresh() {
    attempted = true;
    try {
      const terms = parseTerms(await readPage(request));
      if (!terms.length) throw new SourceError("NO_TERMS_FOUND");
      state = { terms, succeededAt: now().toISOString(), error: null };
    } catch (e) {
      state = { ...state, error: e instanceof SourceError ? e.message : "FETCH_FAILED" };
    }
    return state;
  }
  return { refresh, status: async () => attempted ? state : refresh() };
}

const KEY = Symbol.for("koonpinai.term.source.v1");
type Shared = ReturnType<typeof createTermSource>;
/** Instrumentation and pages may load separate module copies; share one instance. */
export function getTermSource(): Shared {
  const store = globalThis as typeof globalThis & { [KEY]?: Shared };
  return store[KEY] ??= createTermSource();
}

/** Reads shortly after start, then daily. */
export function startTermSync() {
  const run = () => {
    void getTermSource().refresh().then(s => { if (s.error) console.warn(`[term-sync] ${s.error}`); });
  };
  setTimeout(run, 10_000).unref();
  setInterval(run, 86_400_000).unref();
}
