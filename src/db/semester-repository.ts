import { desc, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { members, studentTimetables, terms, timetableEntries, timetableSubmissions } from "./schema";
import { POLICY_VERSION } from "../lib/auth/domain";
import { openTermInput, SemesterError } from "../lib/semester/model";

type Tx = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];
export type Term = typeof terms.$inferSelect;
const TERM_LOCK = sql`hashtextextended('koonpinai.term', 0)`;

export async function currentTerm(tx: Tx): Promise<Term | null> {
  const [term] = await tx.select().from(terms).orderBy(desc(terms.openedAt), desc(terms.id)).limit(1);
  return term ?? null;
}

/** Semester administration only. Timetables are never reviewed. */
export function createSemesterRepository(db: NodePgDatabase) {
  async function asAdmin<T>(actorId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    return db.transaction(async tx => {
      await tx.execute(sql`select set_config('app.member_id', ${actorId}, true), set_config('app.policy_version', ${POLICY_VERSION}, true)`);
      const [actor] = await tx.select().from(members).where(eq(members.id, actorId));
      if (!actor || actor.status === "suspended" || !actor.profileCompletedAt || !actor.policyAcceptedAt || actor.policyVersion !== POLICY_VERSION)
        throw new SemesterError("access");
      if (actor.role !== "admin" || actor.status !== "approved") throw new SemesterError("access");
      return work(tx);
    });
  }
  return {
    /** Opening a semester erases every timetable and class, so everyone adds classes again. */
    async openTerm(actorId: string, input: unknown) {
      const data = openTermInput.parse(input);
      return asAdmin(actorId, async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(${TERM_LOCK})`);
        await tx.delete(timetableSubmissions); // Old PDF uploads from before open timetables.
        await tx.delete(studentTimetables); // Classes and owner counts cascade.
        await tx.insert(terms).values({ name: data.name, startDate: data.start, endDate: data.end });
      });
    },
    /** Corrects the open semester's name or dates. Nothing is deleted. */
    async editTerm(actorId: string, input: unknown) {
      const data = openTermInput.parse(input);
      return asAdmin(actorId, async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(${TERM_LOCK})`);
        const term = await currentTerm(tx);
        if (!term) throw new SemesterError("closed");
        await tx.update(terms).set({ name: data.name, startDate: data.start, endDate: data.end }).where(eq(terms.id, term.id));
      });
    },
    /** The open semester, and what opening another one would delete (hidden timetables included). */
    overview: (actorId: string) => asAdmin(actorId, async tx => {
      const term = await currentTerm(tx);
      // Counting uses a transaction-local flag that only admin count policies read.
      await tx.execute(sql`select set_config('app.term_count', 'on', true)`);
      const { rows: [stored] } = await tx.execute<{ students: number; classes: number }>(sql`select
        (select count(*)::int from ${studentTimetables}) students, (select count(*)::int from ${timetableEntries}) classes`);
      await tx.execute(sql`select set_config('app.term_count', '', true)`);
      return { term: term && { name: term.name, start: term.startDate, end: term.endDate }, stored };
    }),
  };
}
