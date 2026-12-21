import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createManagedMemberRepository } from "../src/db/managed-member-repository";
import { createTimetableRepository } from "../src/db/timetable-repository";
import { POLICY_VERSION } from "../src/lib/auth/domain";

// Explicitly isolated, migrated test database only. Runtime privileges and
// RLS must already be configured; never connect to a remote host or real DB.
test("PostgreSQL managed members: authorization, consent and audit", { skip: !process.env.ADMIN_TEST_DATABASE_URL }, async () => {
  const url = new URL(process.env.ADMIN_TEST_DATABASE_URL!);
  assert.ok(["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname));
  assert.equal(url.pathname, "/koonpinai_admin_test");
  const pool = new Pool({ connectionString: url.toString(), max: 1 });
  const c = await pool.connect();
  const a = randomUUID(), b = randomUUID();
  let manual: string | undefined, active: string | undefined;
  const term = randomUUID(), session = randomUUID();
  try {
    await c.query(`INSERT INTO members(id,oidc_issuer,oidc_subject,display_name,nickname,department,study_year,profile_completed_at,policy_version,policy_accepted_at,status,role) VALUES ($1,'https://id.example',$1::uuid::text,'Admin','A','Computer Engineering',1,now(),$3,now(),'approved','admin'),($2,'https://id.example',$2::uuid::text,'Member','B','Computer Engineering',1,now(),$3,now(),'approved','member')`, [a, b, POLICY_VERSION]);
    await c.query("INSERT INTO terms(id,name,start_date,end_date) VALUES ($1,'QA term','2026-01-01','2026-12-31')", [term]);
    await c.query("INSERT INTO application_sessions(id,member_id,expires_at) VALUES ($1,$2,now()+interval '1 day')", [session,b]);
    await c.query("SET ROLE koonpinai_runtime");
    const db = drizzle(c), repo = createManagedMemberRepository(db), tt = createTimetableRepository(db);
    await assert.rejects(repo.saveAccess(b, a, { status: "suspended", role: "admin", deactivateConfirmed: true, sharingConfirmed: false }));
    assert.throws(() => repo.saveAccess(a, a, { status: "suspended", role: "admin", deactivateConfirmed: true, sharingConfirmed: false }));
    const profile = { displayName: "Updated Member", nickname: "Updated", thaiName: "ทดสอบ", department: "Computer Engineering", year: 2 };
    await assert.rejects(repo.saveProfile(b, a, profile));
    assert.throws(() => repo.saveProfile(a, b, { ...profile, email: "other@example.test" }));
    await repo.saveProfile(a, b, profile);
    const updated = await c.query("SELECT display_name, nickname, thai_name, department, study_year, oidc_subject FROM members WHERE id=$1", [b]);
    assert.deepEqual(updated.rows[0], {
      display_name: profile.displayName, nickname: profile.nickname, thai_name: profile.thaiName,
      department: profile.department, study_year: profile.year, oidc_subject: b,
    });
    await assert.rejects(tt.getManaged(a, b));
    await repo.setScheduleConsent(b, true);
    await tt.getManaged(a, b);
    await repo.setScheduleConsent(b, false);
    await assert.rejects(tt.getManaged(a, b));
    manual = await repo.create(a, { displayName: `Manual ${a}`, nickname: "M", thaiName: "", department: "Computer Engineering", year: 1, status: "pending", sharingConfirmed: false });
    await tt.getManaged(a, manual);
    active = await repo.create(a, { displayName: `Active ${a}`, nickname: "M", thaiName: "", department: "Computer Engineering", year: 1, status: "approved", sharingConfirmed: true });
    const entry = { name: "Example", code: "E101", section: "1", room: "R", day: 1, start: "09:00", end: "10:00", revision: 0, allowOverlap: false };
    const privateResult = await tt.saveEntry(a, entry, manual);
    const activeResult = await tt.saveEntry(a, entry, active);
    const privateClass = privateResult.sessions[0].id;
    await assert.rejects(tt.saveEntry(a, { ...entry, id: privateClass, name: "Cross target", revision: activeResult.revision }, active));
    await assert.rejects(tt.deleteEntry(a, { id: privateClass, revision: activeResult.revision }, active));
    await c.query("BEGIN");
    try {
      await c.query("SELECT set_config('app.member_id',$1,true), set_config('app.policy_version',$2,true), set_config('app.admin_target_id',$3,true)", [a, POLICY_VERSION, active]);
      const crossDelete = await c.query("DELETE FROM timetable_entries WHERE id=$1", [privateClass]);
      assert.equal(crossDelete.rowCount, 0);
    } finally { await c.query("ROLLBACK"); }
    assert.equal((await tt.getManaged(a, manual))?.sessions[0].name, "Example");
    await assert.rejects(tt.saveEntry(b, entry, active));
    await tt.saveEntry(b, entry);
    const shared = await tt.listShared(b);
    assert.equal(shared.locked, false);
    if (shared.locked) throw new Error("viewer unexpectedly locked");
    assert.ok(shared.friends.some(friend => friend.id === active && friend.sessions.some(course => course.name === "Example")));
    assert.ok(!shared.friends.some(friend => friend.id === manual));
    await assert.rejects(repo.grantAdmin(b, a));
    assert.throws(() => repo.grantAdmin(a, a));
    await assert.rejects(repo.grantAdmin(a, randomUUID()));
    await assert.rejects(repo.grantAdmin(a, active!));
    await repo.grantAdmin(a, b);
    await assert.rejects(repo.grantAdmin(a, b));
    assert.equal((await c.query("SELECT role FROM members WHERE id=$1", [b])).rows[0].role, "admin");
    await repo.saveAccess(a, b, { status: "suspended", role: "member", deactivateConfirmed: true, sharingConfirmed: false });
    await assert.rejects(tt.getManaged(a, b));
    await c.query("RESET ROLE");
    const revoked = await c.query("SELECT revoked_at IS NOT NULL AS revoked FROM application_sessions WHERE id=$1", [session]);
    assert.equal(revoked.rows[0].revoked, true);
    const audit = await c.query("SELECT action FROM admin_audit_events WHERE actor_id=$1", [a]);
    assert.equal(audit.rows.filter(x => x.action === "member.role").length, 2);
    assert.ok(audit.rows.some(x => x.action === "member.create"));
    assert.ok(audit.rows.some(x => x.action === "member.deactivate"));
  } finally {
    await c.query("RESET ROLE");
    await c.query("DELETE FROM admin_audit_events WHERE actor_id=$1", [a]);
    await c.query("DELETE FROM members WHERE id=ANY($1::uuid[])", [[a, b, ...(manual ? [manual] : []), ...(active ? [active] : [])]]);
    await c.query("DELETE FROM terms WHERE id=$1", [term]);
    c.release();
    await pool.end();
  }
});
