import { parseTerms } from "./parse";
import type { DetectedTerm } from "./model";

export const SOURCE_URL = "https://oia.kmitl.ac.th/incoming-programs/";
const LIMIT = 2 * 1024 * 1024;

export interface SyncRepository {
  recordSuccess(terms: DetectedTerm[], at: Date): Promise<void>;
  recordFailure(code: string, at: Date): Promise<void>;
}

class SyncError extends Error {}

async function readPage(request: typeof fetch) {
  const response = await request(SOURCE_URL, { redirect: "error", signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!response.ok) throw new SyncError(`HTTP_${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body!.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.byteLength;
    if (size > LIMIT) { await reader.cancel(); throw new SyncError("RESPONSE_TOO_LARGE"); }
    chunks.push(next.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Only records what the page says. The active term is never touched here. */
export async function syncTerms(deps: { fetch: typeof fetch; repo: SyncRepository; now?: () => Date }) {
  const at = (deps.now ?? (() => new Date()))();
  try {
    const terms = parseTerms(await readPage(deps.fetch));
    if (!terms.length) throw new SyncError("NO_TERMS_FOUND");
    await deps.repo.recordSuccess(terms, at);
    return { ok: true, error: null };
  } catch (e) {
    const code = e instanceof SyncError ? e.message : "FETCH_FAILED";
    await deps.repo.recordFailure(code, at);
    return { ok: false, error: code };
  }
}
