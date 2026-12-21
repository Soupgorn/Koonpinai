import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

type Tx = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];

export function recordAdminChange(tx: Tx, actorId: string, targetId: string, action: string, changedFields: string[]) {
  // Only the four client-supplied columns are granted to the runtime. PostgreSQL
  // supplies the immutable event identifier and timestamp.
  return tx.execute(sql`insert into public.admin_audit_events (actor_id, target_id, action, changed_fields)
    values (${actorId}::uuid, ${targetId}::uuid, ${action}, ${JSON.stringify(changedFields)}::jsonb)`);
}
