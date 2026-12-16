import { desc, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { members, studentTimetables, terms, timetableEntries, timetableSubmissions } from "./schema";
import { POLICY_VERSION, type Member } from "../lib/auth/domain";
import { decisionInput, MAX_PDF_BYTES, openTermInput, submissionInput, VerificationError, type SubmittedClasses } from "../lib/verification/model";

type Tx = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];
export type Term = typeof terms.$inferSelect;
const TERM_LOCK = sql`hashtextextended('koonpinai.term', 0)`;

export async function currentTerm(tx: Tx): Promise<Term | null> {
  const [term] = await tx.select().from(terms).orderBy(desc(terms.openedAt), desc(terms.id)).limit(1);
  return term ?? null;
}
/** Before the first semester is opened, nothing needs verification. */
export const isVerified = (member: Pick<Member, "verifiedTermId">, term: Term | null) => !term || member.verifiedTermId === term.id;

export interface VerificationStatus {
  term: { id: string; name: string; start: string; end: string } | null;
  state: "off" | "needed" | "rejected" | "pending" | "approved";
  reason: string;
}
export interface PendingSubmission {
  memberId: string; nickname: string; displayName: string; department: string;
  submittedAt: string; classes: SubmittedClasses;
}

/** Actor IDs MUST come from validated sessions, as with the timetable repository. */
export function createVerificationRepository(db: NodePgDatabase) {
  async function asActor<T>(actorId: string, work: (tx: Tx, actor: Member) => Promise<T>): Promise<T> {
    return db.transaction(async tx => {
      await tx.execute(sql`select set_config('app.member_id', ${actorId}, true), set_config('app.policy_version', ${POLICY_VERSION}, true)`);
      const [actor] = await tx.select().from(members).where(eq(members.id, actorId));
      if (!actor || actor.status === "suspended" || !actor.profileCompletedAt || !actor.policyAcceptedAt || actor.policyVersion !== POLICY_VERSION)
        throw new VerificationError("access");
      return work(tx, actor);
    });
  }
  const asAdmin = <T>(actorId: string, work: (tx: Tx, actor: Member) => Promise<T>) => asActor(actorId, (tx, actor) => {
    if (actor.role !== "admin" || actor.status !== "approved") throw new VerificationError("access");
    return work(tx, actor);
  });
  return {
    status: (actorId: string) => db.transaction(async tx => {
      await tx.execute(sql`select set_config('app.member_id', ${actorId}, true)`);
      const term = await currentTerm(tx);
      if (!term) return { term: null, state: "off", reason: "" } satisfies VerificationStatus;
      const [actor] = await tx.select().from(members).where(eq(members.id, actorId));
      const [row] = await tx.select({ termId: timetableSubmissions.termId, status: timetableSubmissions.status, reason: timetableSubmissions.reason })
        .from(timetableSubmissions).where(eq(timetableSubmissions.memberId, actorId));
      const mine = row?.termId === term.id ? row : undefined;
      const state = actor?.verifiedTermId === term.id ? "approved" : mine?.status === "pending" ? "pending" : mine?.status === "rejected" ? "rejected" : "needed";
      return { term: { id: term.id, name: term.name, start: term.startDate, end: term.endDate }, state, reason: state === "rejected" ? mine!.reason : "" } satisfies VerificationStatus;
    }),
    /** Saves the reviewed classes as the student's timetable, hidden until approval. */
    async submit(actorId: string, file: Buffer, input: unknown) {
      const data = submissionInput.parse(input);
      if (file.length > MAX_PDF_BYTES || file.subarray(0, 5).toString("latin1") !== "%PDF-") throw new VerificationError("file");
      return asActor(actorId, async (tx, actor) => {
        await tx.execute(sql`select pg_advisory_xact_lock_shared(${TERM_LOCK})`);
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${actorId}, 0))`);
        const term = await currentTerm(tx);
        if (!term) throw new VerificationError("closed");
        if (actor.verifiedTermId === term.id) throw new VerificationError("done");
        const [existing] = await tx.select({ termId: timetableSubmissions.termId, status: timetableSubmissions.status })
          .from(timetableSubmissions).where(eq(timetableSubmissions.memberId, actorId)).for("update");
        if (existing?.status === "pending" && existing.termId === term.id) throw new VerificationError("waiting");
        const values = { termId: term.id, status: "pending" as const, file, classes: data, reason: "", submittedAt: new Date(), decidedAt: null, decidedBy: null };
        if (existing) await tx.update(timetableSubmissions).set(values).where(eq(timetableSubmissions.memberId, actorId));
        else await tx.insert(timetableSubmissions).values({ memberId: actorId, ...values });
        const dates = { name: term.name, startDate: term.startDate, endDate: term.endDate };
        const [timetable] = await tx.select().from(studentTimetables).where(eq(studentTimetables.memberId, actorId)).for("update");
        if (timetable) await tx.update(studentTimetables).set({ ...dates, revision: timetable.revision + 1, updatedAt: new Date() }).where(eq(studentTimetables.memberId, actorId));
        else await tx.insert(studentTimetables).values({ memberId: actorId, ...dates });
        await tx.delete(timetableEntries).where(eq(timetableEntries.memberId, actorId));
        const unique = new Map(data.entries.map(({ name, code, section, room, day, start, end }) =>
          [JSON.stringify([name, code, section, room, day, start, end]), { memberId: actorId, courseName: name, courseCode: code, section, room, day, start, end }]));
        await tx.insert(timetableEntries).values([...unique.values()]);
      });
    },
    /** Opening a semester erases the previous one's timetables and submissions, so everyone uploads again. */
    async openTerm(actorId: string, input: unknown) {
      const data = openTermInput.parse(input);
      return asAdmin(actorId, async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(${TERM_LOCK})`);
        await tx.delete(timetableSubmissions);
        await tx.delete(studentTimetables); // Classes cascade.
        await tx.insert(terms).values({ name: data.name, startDate: data.start, endDate: data.end });
      });
    },
    /** Corrects the open semester's name or dates. Nothing is deleted and nobody re-uploads. */
    async editTerm(actorId: string, input: unknown) {
      const data = openTermInput.parse(input);
      return asAdmin(actorId, async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(${TERM_LOCK})`);
        const term = await currentTerm(tx);
        if (!term) throw new VerificationError("closed");
        await tx.update(terms).set({ name: data.name, startDate: data.start, endDate: data.end }).where(eq(terms.id, term.id));
      });
    },
    review: (actorId: string) => asAdmin(actorId, async tx => {
      const term = await currentTerm(tx);
      const rows = await tx.select({
        memberId: timetableSubmissions.memberId, classes: timetableSubmissions.classes, submittedAt: timetableSubmissions.submittedAt,
        nickname: members.nickname, displayName: members.displayName, department: members.department,
      }).from(timetableSubmissions).innerJoin(members, eq(members.id, timetableSubmissions.memberId))
        .where(eq(timetableSubmissions.status, "pending")).orderBy(timetableSubmissions.submittedAt);
      const pending: PendingSubmission[] = rows.map(r => ({ ...r, submittedAt: r.submittedAt.toISOString() }));
      // What opening another semester would delete, hidden timetables included.
      await tx.execute(sql`select set_config('app.term_count', 'on', true)`);
      const { rows: [stored] } = await tx.execute<{ students: number; classes: number }>(sql`select
        (select count(*)::int from ${studentTimetables}) students, (select count(*)::int from ${timetableEntries}) classes`);
      await tx.execute(sql`select set_config('app.term_count', '', true)`);
      return { term: term && { name: term.name, start: term.startDate, end: term.endDate }, pending, stored };
    }),
    file: (actorId: string, memberId: string) => asAdmin(actorId, async tx => {
      const [row] = await tx.select({ file: timetableSubmissions.file }).from(timetableSubmissions).where(eq(timetableSubmissions.memberId, memberId));
      return row?.file ?? null;
    }),
    /** Records the decision and deletes the document in the same transaction. */
    async decide(actorId: string, input: unknown) {
      const data = decisionInput.parse(input);
      return asAdmin(actorId, async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock_shared(${TERM_LOCK})`);
        const term = await currentTerm(tx);
        const [row] = await tx.select({ termId: timetableSubmissions.termId, status: timetableSubmissions.status, submittedAt: timetableSubmissions.submittedAt })
          .from(timetableSubmissions).where(eq(timetableSubmissions.memberId, data.memberId)).for("update");
        const [student] = await tx.select().from(members).where(eq(members.id, data.memberId)).for("update");
        // The reviewer must be deciding on the same upload they looked at.
        if (!term || !student || row?.status !== "pending" || row.termId !== term.id || row.submittedAt.toISOString() !== data.submittedAt)
          throw new VerificationError("stale");
        if (data.approve && student.status === "suspended") throw new VerificationError("access");
        await tx.update(timetableSubmissions).set({ status: data.approve ? "approved" : "rejected", file: null, reason: data.approve ? "" : data.reason, decidedAt: new Date(), decidedBy: actorId })
          .where(eq(timetableSubmissions.memberId, data.memberId));
        if (data.approve) await tx.update(members).set({ verifiedTermId: term.id, status: "approved", updatedAt: new Date() }).where(eq(members.id, data.memberId));
      });
    },
  };
}
