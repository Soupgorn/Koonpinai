// Disposable local PostgreSQL only. Needs an EMPTY database; see docs/superpowers/plans.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { executeReviewedMigrations } from "../src/db/migrations";
import { createTermRepository } from "../src/db/term-repository";
import { createTimetableRepository } from "../src/db/timetable-repository";
import { configureAccess, verifyAccess } from "../scripts/portable/access";
import { POLICY_VERSION } from "../src/lib/auth/domain";

const url = process.env.TERM_TEST_DB_URL;

test("central semester and rollover on a real database", { skip: !url && "TERM_TEST_DB_URL not set" }, async () => {
  const target = new URL(url!);
  assert.equal(target.hostname, "127.0.0.1", "local disposable database only");
  const owner = new Pool({ connectionString: url, max: 2 });
  target.username = "koonpinai_runtime";
  target.password = "local-test-only";
  const runtime = new Pool({ connectionString: target.href, max: 3 });
  const actorSql = "select set_config('app.member_id',$1,true),set_config('app.policy_version',$2,true)";
  try {
    await owner.query("CREATE ROLE koonpinai_runtime LOGIN PASSWORD 'local-test-only'; CREATE ROLE koonpinai_migrator LOGIN PASSWORD 'local-test-only'");
    const c = await owner.connect();
    try {
      // Upgrade path: an existing 0002 database, then 0003 run by the migrator.
      // 0003's own grants must be enough; `access` is not re-run before the checks.
      assert.equal(await executeReviewedMigrations(c, "0002"), 3);
      await configureAccess(c);
      const upgrade = new URL(url!);
      upgrade.username = "koonpinai_migrator";
      upgrade.password = "local-test-only";
      const migrator = new Pool({ connectionString: upgrade.href, max: 1 });
      const m = await migrator.connect();
      try { assert.equal(await executeReviewedMigrations(m, "0003"), 1); }
      finally { m.release(); await migrator.end(); }
      await verifyAccess(c);
    } finally { c.release(); }

    const [admin, member, pending, suspended] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    for (const [id, status, role] of [[admin, "approved", "admin"], [member, "approved", "member"], [pending, "pending", "member"], [suspended, "suspended", "member"]]) {
      await owner.query("INSERT INTO public.members(id,oidc_issuer,oidc_subject,display_name,nickname,department,profile_completed_at,policy_version,policy_accepted_at,status,role) VALUES($1,'https://sso.kmitl.ac.th/realms/kmitl',$2,'Synthetic','Fixture','Synthetic',now(),$3,now(),$4,$5)", [id, id, POLICY_VERSION, status, role]);
      await owner.query("INSERT INTO public.student_timetables(member_id,name,start_date,end_date) VALUES($1,'Own','2026-06-01','2026-10-01')", [id]);
      await owner.query("INSERT INTO public.timetable_entries(member_id,course_name,day,start_time,end_time) VALUES($1,'Old class',1,'09:00','10:00')", [id]);
    }
    const count = async (table: string) => (await owner.query(`select count(*)::int n from public.${table}`)).rows[0].n as number;
    const terms = createTermRepository(drizzle(runtime));
    const timetables = createTimetableRepository(drizzle(runtime));
    const first = { year: 2569, number: 1, start: "2026-06-29", end: "2026-11-07", expectedRevision: 0 };
    const rawDelete = async (actor: string, flag: boolean) => {
      const raw = await runtime.connect();
      try {
        await raw.query("BEGIN");
        await raw.query(actorSql, [actor, POLICY_VERSION]);
        if (flag) await raw.query("select set_config('app.term_rollover','on',true)");
        return (await raw.query("delete from public.student_timetables")).rowCount;
      } finally { await raw.query("ROLLBACK"); raw.release(); }
    };

    await assert.rejects(terms.startTerm(member, first), /access/);
    assert.equal(await rawDelete(member, true), 0);
    assert.equal(await rawDelete(admin, false), 0);

    assert.equal((await terms.startTerm(admin, first)).revision, 1);
    assert.equal(await count("student_timetables"), 4, "first semester deletes nothing");
    await assert.rejects(terms.editTerm(member, { name: "x", start: first.start, end: first.end, expectedRevision: 1 }), /access/);
    const edited = await terms.editTerm(admin, { name: "Semester 1 / 2569", start: first.start, end: "2026-11-14", expectedRevision: 1 });
    assert.equal(edited.key, "2569/1");
    const same = { name: edited.name, start: edited.start, end: edited.end };
    assert.equal((await terms.editTerm(admin, { ...same, year: 2569, number: 2, expectedRevision: 2 })).key, "2569/2");
    assert.equal((await terms.editTerm(admin, { ...same, year: 2569, number: 1, expectedRevision: 3 })).key, "2569/1");
    assert.equal(await count("timetable_entries"), 4);
    assert.deepEqual(await terms.rolloverImpact(admin), { members: 4, classes: 4 });

    const second = { year: 2569, number: 2, start: "2026-11-30", end: "2027-04-03", expectedRevision: 4 };
    await assert.rejects(terms.startTerm(admin, { ...second, number: 1 }), /conflict/);
    await assert.rejects(terms.startTerm(admin, { ...second, start: "2026-06-01" }), /conflict/);
    assert.equal(await count("timetable_entries"), 4);
    assert.equal((await terms.startTerm(admin, second)).key, "2569/2");
    assert.equal(await count("student_timetables"), 0);
    assert.equal(await count("timetable_entries"), 0);

    const entry = { name: "New class", day: 2, start: "09:00", end: "10:00", revision: 0 };
    await assert.rejects(timetables.saveEntry(member, { ...entry, term: "2569/1" }), /conflict/);
    assert.equal(await count("timetable_entries"), 0);
    const saved = await timetables.saveEntry(member, { ...entry, term: "2569/2" });
    assert.equal(saved.sessions.length, 1);
    assert.equal(saved.semester.key, "2569/2");

    await assert.rejects(terms.startTerm(admin, second), /conflict/, "a second confirmation is rejected");
    assert.equal(await count("timetable_entries"), 1);

    const people = await timetables.listShared(admin);
    assert.equal(people.find(p => p.id === member)!.semester?.start, "2026-11-30");
    assert.equal(people.find(p => p.id === admin)!.published, false);
    await assert.rejects(timetables.deleteEntry(admin, { id: saved.sessions[0].id, revision: saved.revision }));
    assert.equal(await count("timetable_entries"), 1);

    // The runbook then re-runs `access`; it must leave the same safe state.
    const again = await owner.connect();
    try { await configureAccess(again); await verifyAccess(again); }
    finally { again.release(); }
    assert.equal((await terms.getActive())?.key, "2569/2");
  } finally {
    await runtime.end();
    await owner.end();
  }
});
