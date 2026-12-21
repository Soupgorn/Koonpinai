import test from "node:test";
import assert from "node:assert/strict";
import { adminTimetableAllowed, manualMemberInput, managedAccessInput } from "../src/lib/auth/managed-member";

test("managed timetable requires independent opt-in for signed-in members", () => {
  const member = { status: "approved" as const, issuer: "https://id.example", adminScheduleOptInAt: null };
  assert.equal(adminTimetableAllowed(member), false);
  assert.equal(adminTimetableAllowed({ ...member, adminScheduleOptInAt: new Date() }), true);
  assert.equal(adminTimetableAllowed({ ...member, issuer: null }), true);
  assert.equal(adminTimetableAllowed({ ...member, issuer: null, status: "suspended" }), false);
});
test("manual activation and deactivation require explicit confirmation", () => {
  const profile = { displayName: "Student", nickname: "S", thaiName: "", department: "Computer Engineering", year: 1 };
  assert.equal(manualMemberInput.safeParse({ ...profile, status: "approved", sharingConfirmed: false }).success, false);
  assert.equal(manualMemberInput.safeParse({ ...profile, status: "pending", sharingConfirmed: false }).success, true);
  assert.equal(managedAccessInput.safeParse({ status: "suspended", role: "member", deactivateConfirmed: false, sharingConfirmed: false }).success, false);
});
