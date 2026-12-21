CREATE TABLE "admin_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"action" text NOT NULL,
	"changed_fields" jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "members" ALTER COLUMN "oidc_issuer" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "members" ALTER COLUMN "oidc_subject" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "admin_schedule_opt_in_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "members_manual_name" ON "members" USING btree (lower("display_name"),lower("nickname")) WHERE "members"."oidc_issuer" IS NULL;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_identity_kind" CHECK (("members"."oidc_issuer" IS NOT NULL AND "members"."oidc_subject" IS NOT NULL) OR ("members"."oidc_issuer" IS NULL AND "members"."oidc_subject" IS NULL AND "members"."verified_email" IS NULL AND "members"."role" = 'member' AND "members"."policy_accepted_at" IS NULL AND "members"."admin_schedule_opt_in_at" IS NULL));
--> statement-breakpoint
GRANT UPDATE (admin_schedule_opt_in_at) ON public.members TO koonpinai_runtime;
GRANT INSERT (actor_id, target_id, action, changed_fields) ON public.admin_audit_events TO koonpinai_runtime;
REVOKE ALL ON public.admin_audit_events FROM PUBLIC;
--> statement-breakpoint
-- A runtime request must still bind this context to its authenticated actor.
CREATE FUNCTION public.is_member_admin() RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM public.members a
    WHERE a.id = NULLIF(current_setting('app.member_id', true), '')::uuid
      AND a.oidc_issuer IS NOT NULL AND a.role = 'admin' AND a.status = 'approved'
      AND a.profile_completed_at IS NOT NULL AND a.policy_accepted_at IS NOT NULL
      AND a.policy_version = NULLIF(current_setting('app.policy_version', true), '')
  )
$$;
REVOKE ALL ON FUNCTION public.is_member_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_member_admin() TO koonpinai_runtime;
--> statement-breakpoint
CREATE POLICY audit_admin_insert ON public.admin_audit_events FOR INSERT TO koonpinai_runtime
  WITH CHECK (actor_id = NULLIF(current_setting('app.member_id', true), '')::uuid AND public.is_member_admin());
CREATE POLICY manual_member_insert ON public.members FOR INSERT TO koonpinai_runtime
  WITH CHECK (oidc_issuer IS NULL AND oidc_subject IS NULL AND verified_email IS NULL
    AND role = 'member' AND public.is_member_admin());
--> statement-breakpoint
-- Keep direct UPDATE(role) unavailable to the runtime.
CREATE FUNCTION public.set_managed_member_role(target uuid, new_role public.member_role) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE actor uuid := NULLIF(current_setting('app.member_id', true), '')::uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('koonpinai.member_admin', 0));
  IF actor IS NULL OR target = actor OR NOT public.is_member_admin() THEN
    RAISE EXCEPTION 'Member role change not permitted' USING ERRCODE = '42501';
  END IF;
  UPDATE public.members SET role = new_role, updated_at = now()
  WHERE id = target AND oidc_issuer IS NOT NULL
    AND (new_role = 'member' OR (
      status = 'approved' AND profile_completed_at IS NOT NULL AND policy_accepted_at IS NOT NULL
      AND policy_version = NULLIF(current_setting('app.policy_version', true), '')
    ));
  IF NOT FOUND THEN RAISE EXCEPTION 'Member role change not permitted' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.admin_audit_events(actor_id, target_id, action, changed_fields)
    VALUES (actor, target, 'member.role', '["role"]'::jsonb);
END
$$;
REVOKE ALL ON FUNCTION public.set_managed_member_role(uuid, public.member_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_managed_member_role(uuid, public.member_role) TO koonpinai_runtime;
--> statement-breakpoint
CREATE FUNCTION public.can_manage_member_timetable(target uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT target = NULLIF(current_setting('app.admin_target_id', true), '')::uuid
    AND public.is_member_admin()
    AND EXISTS (
      SELECT FROM public.members m WHERE m.id = target AND m.status <> 'suspended'
        AND (m.oidc_issuer IS NULL OR m.admin_schedule_opt_in_at IS NOT NULL)
    )
$$;
REVOKE ALL ON FUNCTION public.can_manage_member_timetable(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_member_timetable(uuid) TO koonpinai_runtime;
--> statement-breakpoint
-- Shared reads keep the existing viewer gate. Manual members require recorded
-- sharing consent (a current policy version), not a fabricated acknowledgement.
DO $$
DECLARE t text; p record; statement text;
BEGIN
  FOREACH t IN ARRAY ARRAY['student_timetables','timetable_entries'] LOOP
    FOR p IN SELECT policyname, cmd, qual, with_check FROM pg_catalog.pg_policies
      WHERE schemaname='public' AND tablename=t AND policyname IN
        (t||'_read', t||'_open', t||'_create', t||'_edit', t||'_delete')
    LOOP
      IF p.policyname=t||'_read' THEN
        p.qual := replace(p.qual, '(target.policy_accepted_at IS NOT NULL)', '((target.policy_accepted_at IS NOT NULL) OR (target.oidc_issuer IS NULL))');
      END IF;
      statement := format('ALTER POLICY %I ON public.%I', p.policyname, t);
      IF p.qual IS NOT NULL THEN
        statement := statement || format(' USING ((%s) OR public.can_manage_member_timetable(member_id))', p.qual);
      END IF;
      IF p.with_check IS NOT NULL THEN
        statement := statement || format(' WITH CHECK ((%s) OR public.can_manage_member_timetable(member_id))', p.with_check);
      END IF;
      EXECUTE statement;
    END LOOP;
  END LOOP;
END
$$;
