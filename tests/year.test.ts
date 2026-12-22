import test from "node:test";
import assert from "node:assert/strict";
import { academicYear, byYear, yearBadge, yearFromEmail, yearLabel } from "../src/lib/year";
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

test("study year is guessed from the student-ID email and the academic year", () => {
  const dec2026 = new Date("2026-12-18T00:00:00Z"), mar2027 = new Date("2027-03-01T00:00:00Z"), aug2027 = new Date("2027-08-01T00:00:00Z");
  assert.equal(academicYear(dec2026), 2569);
  assert.equal(academicYear(mar2027), 2569);
  assert.equal(academicYear(aug2027), 2570);
  assert.equal(yearFromEmail("68011528@kmitl.ac.th", dec2026), 2);
  assert.equal(yearFromEmail("68011528@KMITL.ac.th", mar2027), 2);
  assert.equal(yearFromEmail("68011528@kmitl.ac.th", aug2027), 3);
  assert.equal(yearFromEmail("69011528@kmitl.ac.th", dec2026), 1);
  for (const email of [null, "", "someone@gmail.com", "6801152@kmitl.ac.th", "68011528@kmitl.ac.th.evil.com", "65011528@kmitl.ac.th", "70011528@kmitl.ac.th"])
    assert.equal(yearFromEmail(email, dec2026), null, String(email));
});

test("avatar badge is the year followed by D, or ? before a year is set", () => {
  assert.deepEqual([1, 2, 3, 4, null].map(yearBadge), ["1D", "2D", "3D", "4D", "?"]);
});

test("people are ordered by year, then nickname, with no year last", () => {
  const people = [["Peak", null], ["Ton", 3], ["Nam", 1], ["Earth", 4], ["Bean", 1], ["Mild", 2]] as const;
  assert.deepEqual(people.map(([nickname, year]) => ({ nickname, year })).sort(byYear).map(p => p.nickname),
    ["Bean", "Nam", "Mild", "Ton", "Earth", "Peak"]);
});
