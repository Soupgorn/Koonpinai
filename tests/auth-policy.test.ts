import test from "node:test";
import assert from "node:assert/strict";
import {
  memberGate,
  POLICY_VERSION,
  profileInput,
  type Member,
} from "../src/lib/auth/domain";
import { EXPECTED_ENDPOINTS } from "../src/lib/auth/domain";
import { PROGRAMMES } from "../src/lib/programme";
import { validateDiscovery, kmitlTransport } from "../src/lib/auth/discovery";
export const metadata = {
  ...EXPECTED_ENDPOINTS,
  response_types_supported: ["code"],
  code_challenge_methods_supported: ["S256"],
  id_token_signing_alg_values_supported: ["RS256"],
  token_endpoint_auth_methods_supported: ["client_secret_basic"],
};
const member: Member = {
  id: "fixture",
  issuer: EXPECTED_ENDPOINTS.issuer,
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
test("discovery matches every supplied endpoint and rejects downgrade/mismatched metadata", () => {
  assert.equal(validateDiscovery(metadata).issuer, EXPECTED_ENDPOINTS.issuer);
  for (const key of Object.keys(EXPECTED_ENDPOINTS))
    assert.throws(() =>
      validateDiscovery({ ...metadata, [key]: "https://untrusted.example" }),
    );
  assert.throws(() =>
    validateDiscovery({
      ...metadata,
      code_challenge_methods_supported: ["plain"],
    }),
  );
  assert.throws(() =>
    validateDiscovery({ ...metadata, response_types_supported: ["token"] }),
  );
});
test("discovery transport rejects unexpected destinations and redirects", async () => {
  let redirect: RequestRedirect | undefined;
  const transport = kmitlTransport(async (_url, init) => {
    redirect = init?.redirect;
    return Response.json(metadata);
  });
  await transport.discovery();
  assert.equal(redirect, "error");
  await assert.rejects(transport.fetch("https://untrusted.example/token"));
});
test("shared timetable access requires profile, current policy and fresh approved status", () => {
  assert.equal(memberGate(member), "profile");
  const profiled = { ...member, profileCompletedAt: new Date() };
  assert.equal(memberGate(profiled), "policy");
  const policy = {
    ...profiled,
    policyVersion: POLICY_VERSION,
    policyAcceptedAt: new Date(),
  };
  assert.equal(memberGate(policy), "pending");
  assert.equal(memberGate({ ...policy, status: "approved" }), "allowed");
  assert.equal(memberGate({ ...policy, status: "suspended" }), "suspended");
  assert.equal(
    memberGate({ ...policy, status: "approved", policyVersion: "obsolete" }),
    "policy",
  );
  assert.equal(memberGate({ ...member, role: "admin" }), "profile");
  assert.equal(
    memberGate({ ...policy, role: "admin", status: "approved", policyVersion: "obsolete" }),
    "policy",
  );
});
test("profile validation rejects missing/oversized values without accepting identity/role fields", () => {
  assert.equal(
    profileInput.safeParse({
      nickname: " ",
      thaiName: "",
      department: "Computer Engineering",
      year: "1",
    }).success,
    false,
  );
  const value = profileInput.parse({
    nickname: " Mild ",
    thaiName: "มายด์",
    department: "Computer Engineering",
    year: "1",
    subject: "forged",
    role: "admin",
    status: "approved",
  });
  assert.equal(value.nickname, "Mild");
  assert.equal("role" in value, false);
  assert.equal("status" in value, false);
  assert.equal("subject" in value, false);
});
test("programme must be one of the fixed list", () => {
  const base = { nickname: "Mild", thaiName: "", year: "1" };
  for (const department of PROGRAMMES)
    assert.equal(profileInput.parse({ ...base, department }).department, department);
  for (const department of ["Engineering", ""])
    assert.equal(
      profileInput.safeParse({ ...base, department }).success,
      false,
      `programme ${JSON.stringify(department)} must be rejected`,
    );
});
test("study year is required and must be an integer from 1 to 4", () => {
  const valid = { nickname: "Mild", thaiName: "", department: "Computer Engineering" };
  assert.equal(profileInput.parse({ ...valid, year: "3" }).year, 3);
  for (const year of ["", "0", "5", "2.5", "abc"])
    assert.equal(
      profileInput.safeParse({ ...valid, year }).success,
      false,
      `year ${JSON.stringify(year)} must be rejected`,
    );
});
