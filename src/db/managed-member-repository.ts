import { and, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { applicationSessions, members } from "./schema";
import { POLICY_VERSION } from "../lib/auth/domain";
import { adminAllowed, managedAccessInput, managedProfileInput, manualMemberInput, memberIdInput } from "../lib/auth/managed-member";
import { memberGate } from "../lib/auth/domain";
import { recordAdminChange } from "./admin-audit";

type Tx = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];

export class ManagedMemberError extends Error {}

export function createManagedMemberRepository(db: NodePgDatabase) {
  async function asAdmin<T>(actorId: string, work: (tx: Tx) => Promise<T>) {
    return db.transaction(async tx => {
      // Prevent concurrent demotions/deactivations from locking out all admins.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('koonpinai.member_admin', 0))`);
      await tx.execute(sql`select set_config('app.member_id', ${actorId}, true), set_config('app.policy_version', ${POLICY_VERSION}, true)`);
      const [actor] = await tx.select().from(members).where(eq(members.id, actorId)).for("share");
      if (!actor || !adminAllowed(actor)) throw new ManagedMemberError("Not allowed to manage members.");
      return work(tx);
    });
  }
  return {
    async setScheduleConsent(actorId: string, allowed: boolean) {
      await db.update(members).set({ adminScheduleOptInAt: allowed ? new Date() : null, updatedAt: new Date() })
        .where(eq(members.id, actorId));
    },
    create(actorId: string, input: unknown) {
      const { status, sharingConfirmed, ...profile } = manualMemberInput.parse(input);
      return asAdmin(actorId, async tx => {
        // Use our ID so the audit is not dependent on RETURNING visibility.
        const id = globalThis.crypto.randomUUID();
        const inserted = await tx.insert(members).values({
          id, ...profile, status,
          profileCompletedAt: new Date(),
          policyVersion: sharingConfirmed && status === "approved" ? POLICY_VERSION : null,
        }).onConflictDoNothing().returning({ id: members.id });
        if (!inserted.length) throw new ManagedMemberError("A manual member with this display name and nickname already exists.");
        await recordAdminChange(tx, actorId, id, "member.create", [...Object.keys(profile), "status", ...(sharingConfirmed && status === "approved" ? ["policyVersion"] : [])]);
        return id;
      });
    },
    saveProfile(actorId: string, targetId: string, input: unknown) {
      const id = memberIdInput.parse(targetId);
      const data = managedProfileInput.parse(input);
      return asAdmin(actorId, async tx => {
        const [target] = await tx.select().from(members).where(eq(members.id, id)).for("update");
        if (!target) throw new ManagedMemberError("Member not found.");
        const keys = Object.keys(data) as Array<keyof typeof data>;
        const changed = keys.filter(key => target[key] !== data[key]);
        if (!changed.length) return;
        await tx.update(members).set({ ...data, updatedAt: new Date() }).where(eq(members.id, id));
        // Profile edits do not bypass self-onboarding or policy acknowledgement.
        await recordAdminChange(tx, actorId, id, "member.profile", changed);
      });
    },
    saveAccess(actorId: string, targetId: string, input: unknown) {
      const id = memberIdInput.parse(targetId);
      const data = managedAccessInput.parse(input);
      if (id === actorId) throw new ManagedMemberError("You cannot change your own role or account status.");
      return asAdmin(actorId, async tx => {
        const [target] = await tx.select().from(members).where(eq(members.id, id)).for("update");
        if (!target) throw new ManagedMemberError("Member not found.");
        if (target.issuer === null && data.role !== "member")
          throw new ManagedMemberError("Manual members cannot become administrators.");
        const policyVersion = target.issuer === null
          ? data.status === "approved" && data.sharingConfirmed ? POLICY_VERSION : target.policyVersion
          : target.policyVersion;
        if (target.issuer === null && data.status === "approved" && policyVersion !== POLICY_VERSION)
          throw new ManagedMemberError("Confirm sharing consent before activating a manual member.");
        if (target.status !== data.status || target.policyVersion !== policyVersion) {
          const now = new Date();
          await tx.update(members).set({ status: data.status, policyVersion, updatedAt: now }).where(eq(members.id, id));
          if (data.status === "suspended")
            await tx.update(applicationSessions).set({ revokedAt: now }).where(and(eq(applicationSessions.memberId, id), isNull(applicationSessions.revokedAt)));
          await recordAdminChange(tx, actorId, id, data.status === "suspended" ? "member.deactivate" : "member.access",
            [...(target.status !== data.status ? ["status"] : []), ...(target.policyVersion !== policyVersion ? ["policyVersion"] : [])]);
        }
        if (target.role !== data.role)
          await tx.execute(sql`select public.set_managed_member_role(${id}::uuid, ${data.role}::public.member_role)`);
      });
    },
    grantAdmin(actorId: string, targetId: string) {
      const id = memberIdInput.parse(targetId);
      if (id === actorId) throw new ManagedMemberError("You cannot grant administrator access to yourself.");
      return asAdmin(actorId, async tx => {
        const [target] = await tx.select().from(members).where(eq(members.id, id)).for("update");
        if (!target || target.issuer === null || target.role !== "member" || memberGate(target) !== "allowed")
          throw new ManagedMemberError("This member is not eligible for administrator access.");
        await tx.execute(sql`select public.set_managed_member_role(${id}::uuid, 'admin'::public.member_role)`);
      });
    },
  };
}
