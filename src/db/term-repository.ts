import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { termSource } from "./schema";
import type { DetectedTerm } from "../lib/term/model";

export interface TermSource {
  terms: DetectedTerm[];
  attemptedAt: string | null;
  succeededAt: string | null;
  error: string | null;
}

export function createTermRepository(db: NodePgDatabase) {
  return {
    async getSource(): Promise<TermSource> {
      const [row] = await db.select().from(termSource).where(eq(termSource.id, 1));
      return { terms: row?.terms ?? [], attemptedAt: row?.attemptedAt?.toISOString() ?? null, succeededAt: row?.succeededAt?.toISOString() ?? null, error: row?.error ?? null };
    },
    async recordSuccess(terms: DetectedTerm[], at: Date) {
      const values = { terms, attemptedAt: at, succeededAt: at, error: null };
      await db.insert(termSource).values({ id: 1, ...values }).onConflictDoUpdate({ target: termSource.id, set: values });
    },
    async recordFailure(code: string, at: Date) {
      const values = { attemptedAt: at, error: code };
      await db.insert(termSource).values({ id: 1, ...values }).onConflictDoUpdate({ target: termSource.id, set: values });
    },
  };
}
