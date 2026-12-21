import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { members, studentTimetables, timetableEntries, timetableOwners } from "./schema";
import { currentTerm } from "./semester-repository";
import { adminAllowed, adminTimetableAllowed, memberIdInput } from "../lib/auth/managed-member";
import { recordAdminChange } from "./admin-audit";
import { POLICY_VERSION, type Member } from "../lib/auth/domain";
import { conflicts, courseColor, deleteInput, entryInput, importInput, sameClass, termInput, TimetableError, type TimetableSnapshot } from "../lib/timetable/model";
import type { Day, Friend } from "../lib/types";
import { localParts } from "../lib/schedule";

type Tx = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];
type Term = typeof studentTimetables.$inferSelect;
type Entry = typeof timetableEntries.$inferSelect;
const eligible = (m: Member) => m.status !== "suspended" && !!m.profileCompletedAt && !!m.policyAcceptedAt && m.policyVersion === POLICY_VERSION;
const shared = (m: Member) => m.status === "approved" && (m.issuer === null
  ? !!m.profileCompletedAt && m.policyVersion === POLICY_VERSION
  : eligible(m));
/** An open semester's dates win over the copy stored with each timetable. */
const today = () => localParts(new Date()).date;
const snapshot = (term: Term, entries: Entry[], open: Awaited<ReturnType<typeof currentTerm>>): TimetableSnapshot => ({
  semester: { name: open?.name ?? term.name, start: open?.startDate ?? term.startDate, end: open?.endDate ?? term.endDate },
  revision: term.revision, updatedAt: term.updatedAt.toISOString(), semesterFixed: !!open,
  sessions: entries.filter(e => !e.onDate || e.onDate >= today()).map(e => ({ id: e.id, name: e.courseName, code: e.courseCode, section: e.section, day: e.day as Day, start: e.start.slice(0, 5), end: e.end.slice(0, 5), room: e.room, color: courseColor(e.courseCode, e.courseName), ...(e.onDate ? { date: e.onDate } : {}) })),
});
export function projectStudent(member: Member, timetable: TimetableSnapshot | null, storageReady = true): Friend {
  return { id: member.id, nickname: member.nickname, thaiName: member.thaiName, department: member.department, year: member.year, initials: member.nickname[0]?.toUpperCase() || "?", avatar: 0,
    semester: timetable?.semester ?? null, sessions: timetable?.sessions ?? [], published: timetable !== null,
    timetable: { revision: timetable?.revision ?? 0, updatedAt: timetable?.updatedAt ?? null, storageReady, semesterFixed: timetable?.semesterFixed ?? false } };
}

/** Actor IDs MUST come from validated Auth.js sessions, never request/form
 * ownership fields. The server-only factory lives in src/db/index.ts.
 * RLS context is transaction-local, not a Supabase Auth JWT claim. */
export type SharedFriends = { locked: true } | { locked: false; friends: Friend[] };
export function createTimetableRepository(db: NodePgDatabase) {
  async function asActor<T>(actorId: string, work: (tx: Tx, actor: Member) => Promise<T>): Promise<T> {
    return db.transaction(async tx => {
      await tx.execute(sql`select set_config('app.member_id', ${actorId}, true), set_config('app.policy_version', ${POLICY_VERSION}, true)`);
      const [actor] = await tx.select().from(members).where(eq(members.id, actorId)).for("share");
      if (!actor || !eligible(actor)) throw new TimetableError("access");
      return work(tx, actor);
    });
  }
  /** The student's own view. Without a row yet, the open semester is shown with no classes. */
  async function load(tx: Tx, actorId: string): Promise<TimetableSnapshot | null> {
    const open = await currentTerm(tx);
    const [term] = await tx.select().from(studentTimetables).where(eq(studentTimetables.memberId, actorId));
    if (!term) return open ? { semester: { name: open.name, start: open.startDate, end: open.endDate }, revision: 0, updatedAt: null, sessions: [], semesterFixed: true } : null;
    return snapshot(term, await tx.select().from(timetableEntries).where(eq(timetableEntries.memberId, actorId)).orderBy(timetableEntries.day, timetableEntries.start, timetableEntries.id), open);
  }
  /** The row is created on the first change, from the open semester. */
  async function ensure(tx: Tx, actorId: string) {
    const find = () => tx.select().from(studentTimetables).where(eq(studentTimetables.memberId, actorId)).for("update");
    const [existing] = await find();
    if (existing) return existing;
    const open = await currentTerm(tx);
    if (!open) throw new TimetableError("semester");
    await tx.insert(studentTimetables).values({ memberId: actorId, name: open.name, startDate: open.startDate, endDate: open.endDate }).onConflictDoNothing();
    const [created] = await find();
    return created;
  }
  async function lock(tx: Tx, id: string, revision: number) {
    const term = await ensure(tx, id);
    if (term.revision !== revision) throw new TimetableError("conflict");
    return term;
  }
  async function changed(tx: Tx, actorId: string) {
    await tx.update(studentTimetables).set({ revision: sql`${studentTimetables.revision} + 1`, updatedAt: new Date() }).where(eq(studentTimetables.memberId, actorId));
    return (await load(tx, actorId))!;
  }
  async function asTarget<T>(actorId: string, targetId: string | undefined, work: (tx: Tx, id: string) => Promise<T>) {
    if (targetId === undefined) return asActor(actorId, tx => work(tx, actorId));
    const id = memberIdInput.parse(targetId);
    return asActor(actorId, async (tx, actor) => {
      if (!adminAllowed(actor)) throw new TimetableError("access");
      const [target] = await tx.select().from(members).where(eq(members.id, id)).for("share");
      if (!target) throw new TimetableError("missing");
      if (!adminTimetableAllowed(target)) throw new TimetableError("access");
      await tx.execute(sql`select set_config('app.admin_target_id', ${id}, true)`);
      return work(tx, id);
    });
  }
  return {
    getManaged: (actorId: string, targetId: string) => asTarget(actorId, targetId, load),
    getOwn: (actorId: string) => asActor(actorId, tx => load(tx, actorId)),
    async saveTerm(actorId: string, input: unknown) {
      const data = termInput.parse(input);
      return asActor(actorId, async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${actorId}, 0))`);
        if (await currentTerm(tx)) throw new TimetableError("termlocked");
        const [existing] = await tx.select().from(studentTimetables).where(eq(studentTimetables.memberId, actorId)).for("update");
        if ((existing?.revision ?? 0) !== data.revision) throw new TimetableError("conflict");
        const values = { name: data.name, startDate: data.start, endDate: data.end };
        if (existing) await tx.update(studentTimetables).set(values).where(eq(studentTimetables.memberId, actorId));
        else await tx.insert(studentTimetables).values({ memberId: actorId, ...values });
        return changed(tx, actorId);
      });
    },
    async saveEntry(actorId: string, input: unknown, targetId?: string) {
      const data = entryInput.parse(input);
      return asTarget(actorId, targetId, async (tx, id) => {
        await lock(tx, id, data.revision);
        const entries = await tx.select().from(timetableEntries).where(eq(timetableEntries.memberId, id));
        if (data.id && !entries.some(e => e.id === data.id)) throw new TimetableError("missing");
        if (!data.id && entries.length >= 200) throw new TimetableError("limit");
        const others = entries.filter(e => e.id !== data.id && (!e.onDate || e.onDate >= today()));
        if (data.date) {
          const [timetable] = await tx.select().from(studentTimetables).where(eq(studentTimetables.memberId, id));
          if (!timetable || data.date < timetable.startDate || data.date > timetable.endDate || data.date < today()) throw new TimetableError("date");
        }
        // One-off classes that have already passed no longer count toward the 200-class limit.
        await tx.delete(timetableEntries).where(and(eq(timetableEntries.memberId, id), lt(timetableEntries.onDate, today())));
        if (others.some(e => e.courseName === data.name && e.courseCode === data.code && e.section === data.section && e.room === data.room && e.day === data.day && e.start.slice(0, 5) === data.start && e.end.slice(0, 5) === data.end && (e.onDate ?? null) === (data.date ?? null))) throw new TimetableError("duplicate");
        if (!data.allowOverlap && others.some(e => conflicts({ ...data, date: data.date ?? null }, { ...e, start: e.start.slice(0, 5), end: e.end.slice(0, 5), date: e.onDate }))) throw new TimetableError("overlap");
        const values = { courseName: data.name, courseCode: data.code, section: data.section, room: data.room, day: data.day, start: data.start, end: data.end, onDate: data.date ?? null };
        if (data.id) await tx.update(timetableEntries).set(values).where(and(eq(timetableEntries.id, data.id), eq(timetableEntries.memberId, id)));
        else await tx.insert(timetableEntries).values({ memberId: id, ...values });
        if (targetId !== undefined)
          await recordAdminChange(tx, actorId, id, data.id ? "timetable.edit" : "timetable.add", Object.keys(values));
        return changed(tx, id);
      });
    },
    /** All or nothing. Classes already saved are skipped, so re-importing is safe. */
    async importEntries(actorId: string, input: unknown) {
      const data = importInput.parse(input);
      return asActor(actorId, async tx => {
        await lock(tx, actorId, data.revision);
        const saved = (await tx.select().from(timetableEntries).where(eq(timetableEntries.memberId, actorId)))
          .map(e => ({ name: e.courseName, code: e.courseCode, section: e.section, room: e.room, day: e.day, start: e.start.slice(0, 5), end: e.end.slice(0, 5), date: e.onDate }))
          .filter(e => !e.date || e.date >= today());
        const fresh: typeof data.entries = [];
        for (const entry of data.entries) {
          const all = [...saved, ...fresh];
          if (all.some(e => sameClass(e, entry))) continue;
          if (!data.allowOverlap && all.some(e => conflicts(entry, e))) throw new TimetableError("overlap");
          fresh.push(entry);
        }
        if (saved.length + fresh.length > 200) throw new TimetableError("limit");
        if (!fresh.length) throw new TimetableError("duplicate");
        await tx.insert(timetableEntries).values(fresh.map(e => ({ memberId: actorId, courseName: e.name, courseCode: e.code, section: e.section, room: e.room, day: e.day, start: e.start, end: e.end })));
        return changed(tx, actorId);
      });
    },
    async deleteEntry(actorId: string, input: unknown, targetId?: string) {
      const data = deleteInput.parse(input);
      return asTarget(actorId, targetId, async (tx, id) => {
        await lock(tx, id, data.revision);
        const removed = await tx.delete(timetableEntries).where(and(eq(timetableEntries.id, data.id), eq(timetableEntries.memberId, id))).returning({ id: timetableEntries.id });
        if (removed.length !== 1) throw new TimetableError("missing");
        if (targetId !== undefined) await recordAdminChange(tx, actorId, id, "timetable.delete", ["classes"]);
        return changed(tx, id);
      });
    },
    /** Others' timetables are visible only to a student with at least one class this semester.
     * RLS enforces the same rule; this check returns a clear state instead of empty rows. */
    async listShared(actorId: string): Promise<SharedFriends> {
      return asActor(actorId, async (tx, actor) => {
        if (!shared(actor)) throw new TimetableError("access");
        const [own] = await tx.select({ classes: timetableOwners.classes }).from(timetableOwners).where(eq(timetableOwners.memberId, actorId));
        if (!own || own.classes < 1) return { locked: true };
        // Also filter with owner connections that bypass RLS.
        const people = (await tx.select().from(members).where(and(eq(members.status, "approved"), eq(members.policyVersion, POLICY_VERSION)))).filter(shared);
        if (!people.length) return { locked: false, friends: [] };
        const ids = people.map(p => p.id);
        const current = await currentTerm(tx);
        const terms = await tx.select().from(studentTimetables).where(inArray(studentTimetables.memberId, ids));
        const entries = await tx.select().from(timetableEntries).where(inArray(timetableEntries.memberId, ids));
        return { locked: false, friends: people.map(p => { const t = terms.find(t => t.memberId === p.id); return projectStudent(p, t ? snapshot(t, entries.filter(e => e.memberId === p.id), current) : null); }) };
      });
    },
  };
}
