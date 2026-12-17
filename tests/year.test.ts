import test from "node:test";
import assert from "node:assert/strict";
import { yearLabel } from "../src/lib/year";
import { projectStudent } from "../src/db/timetable-repository";
import type { Member } from "../src/lib/auth/domain";

const member: Member = {
  id: "fixture",
  issuer: "https://sso.kmitl.ac.th/realms/kmitl",
  subject: "fixture-subject",
  displayName: "Fictional student",
  email: null,
  nickname: "Mild",
  thaiName: "มายด์",
  department: "Engineering",
  year: null,
  profileCompletedAt: null,
  policyVersion: null,
  policyAcceptedAt: null,
  status: "pending",
  role: "member",
  createdAt: new Date(),
  updatedAt: new Date(),
};

test("year labels read Year 1 to Year 4, or Year not set", () => {
  assert.equal(yearLabel(2), "Year 2");
  assert.equal(yearLabel(4), "Year 4");
  assert.equal(yearLabel(null), "Year not set");
});

test("projectStudent carries the study year to the friend view", () => {
  assert.equal(projectStudent({ ...member, year: 4 }, null).year, 4);
  assert.equal(projectStudent({ ...member, year: null }, null).year, null);
});
