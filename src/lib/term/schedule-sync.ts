import { getTermRepository } from "@/db";
import { syncTerms } from "./sync";

const STARTED = Symbol.for("koonpinai.term.sync.v1");

/** One in-process reader per server: after 10 s, then daily. */
export function startTermSync() {
  const state = globalThis as typeof globalThis & { [STARTED]?: boolean };
  if (state[STARTED]) return;
  state[STARTED] = true;
  const run = () => {
    void syncTerms({ fetch, repo: getTermRepository() })
      .then(result => { if (!result.ok) console.warn(`[term-sync] ${result.error}`); })
      .catch(() => console.warn("[term-sync] STORAGE_FAILED"));
  };
  setTimeout(run, 10_000).unref();
  setInterval(run, 86_400_000).unref();
}
