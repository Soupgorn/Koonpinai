import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { academicTerm, members, studentTimetables, termSource, timetableEntries } from "./schema";
import { editInput, termInput, termKey, termName, type ActiveTerm, type DetectedTerm, type TermNumber } from "../lib/term/model";
import { TimetableError } from "../lib/timetable/model";
import { POLICY_VERSION } from "../lib/auth/domain";

type Tx = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];

export async function readActiveTerm(db: NodePgDatabase | Tx): Promise<ActiveTerm | null> {
  const [row] = await db.select().from(academicTerm).where(eq(academicTerm.id, 1));
  return row ? { key: row.termKey, name: row.name, start: row.startDate, end: row.endDate, revision: row.revision } : null;
}

export interface TermSource {
  terms: DetectedTerm[];
  attemptedAt: string | null;
  succeededAt: string | null;
  error: string | null;
}

export function createTermRepository(db: NodePgDatabase) {
  /** Actor IDs MUST come from a validated session. One writer at a time. */
  async function asAdmin<T>(actorId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    return db.transaction(async tx => {
      await tx.execute(sql`select set_config('app.member_id', ${actorId}, true), set_config('app.policy_version', ${POLICY_VERSION}, true)`);
      const [actor] = await tx.select().from(members).where(eq(members.id, actorId)).for("share");
      if (!actor || actor.role !== "admin" || actor.status !== "approved" || !actor.profileCompletedAt || !actor.policyAcceptedAt || actor.policyVersion !== POLICY_VERSION) throw new TimetableError("access");
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('koonpinai.term'))`);
      return work(tx);
    });
  }
  const allowRollover = (tx: Tx) => tx.execute(sql`select set_config('app.term_rollover', 'on', true)`);
  return {
    getActive: () => readActiveTerm(db),
    rolloverImpact: (actorId: string) => asAdmin(actorId, async tx => {
      await allowRollover(tx);
      const count = async (table: typeof studentTimetables | typeof timetableEntries) => (await tx.select({ n: sql<number>`count(*)::int` }).from(table))[0].n;
      return { members: await count(studentTimetables), classes: await count(timetableEntries) };
    }),
    /** Starting a later semester deletes every timetable; the first one deletes nothing. */
    async startTerm(actorId: string, input: unknown) {
      const data = termInput.parse(input);
      const number = data.number as TermNumber;
      return asAdmin(actorId, async tx => {
        const current = await readActiveTerm(tx);
        const key = termKey(data.year, number);
        if ((current?.revision ?? 0) !== data.expectedRevision || (current && (current.key === key || data.start <= current.start))) throw new TimetableError("conflict");
        const values = { termKey: key, name: termName(data.year, number), startDate: data.start, endDate: data.end, revision: data.expectedRevision + 1, updatedAt: new Date() };
        await tx.insert(academicTerm).values({ id: 1, ...values }).onConflictDoUpdate({ target: academicTerm.id, set: values });
        if (current) {
          await allowRollover(tx);
          await tx.delete(studentTimetables);
        }
        return (await readActiveTerm(tx))!;
      });
    },
    /** Corrects the running semester. Never deletes anything. */
    async editTerm(actorId: string, input: unknown) {
      const data = editInput.parse(input);
      return asAdmin(actorId, async tx => {
        const current = await readActiveTerm(tx);
        if (!current) throw new TimetableError("missing");
        if (current.revision !== data.expectedRevision) throw new TimetableError("conflict");
        const key = data.year && data.number ? termKey(data.year, data.number) : current.key;
        await tx.update(academicTerm).set({ termKey: key, name: data.name, startDate: data.start, endDate: data.end, revision: current.revision + 1, updatedAt: new Date() }).where(eq(academicTerm.id, 1));
        return (await readActiveTerm(tx))!;
      });
    },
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
