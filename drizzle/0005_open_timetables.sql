-- Open timetables: no admin review. A student sees other students' timetables only
-- while they have at least one class of their own. Replaces the *_verified policies
-- from 0003/0004. timetable_submissions and members.verified_term_id are kept so the
-- previous image can still run against this schema.
DO $$ BEGIN
 IF to_regclass('public.timetable_owners') IS NOT NULL
 OR NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='student_timetables' AND policyname='student_timetables_verified')
 OR NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='timetable_entries' AND policyname='timetable_entries_verified')
 THEN RAISE EXCEPTION 'Open timetables migration precondition mismatch'; END IF;
END $$;
--> statement-breakpoint
CREATE TABLE "timetable_owners" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"classes" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "owner_classes" CHECK ("timetable_owners"."classes" >= 0)
);
--> statement-breakpoint
ALTER TABLE "timetable_owners" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "timetable_owners" ADD CONSTRAINT "timetable_owners_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
REVOKE ALL ON public.timetable_owners FROM PUBLIC;
DO $$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP IF EXISTS(SELECT FROM pg_roles WHERE rolname=r) THEN EXECUTE format('REVOKE ALL ON public.timetable_owners FROM %I',r); END IF; END LOOP; END $$;
--> statement-breakpoint
GRANT SELECT ON public.timetable_owners TO koonpinai_runtime;
--> statement-breakpoint
-- Backfill as the migrator. FORCE RLS would hide existing rows from the migrator,
-- so it is lifted for this statement only and restored below.
ALTER TABLE public.timetable_entries NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO public.timetable_owners (member_id, classes) SELECT member_id, count(*)::int FROM public.timetable_entries GROUP BY member_id;
--> statement-breakpoint
ALTER TABLE public.timetable_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Counts follow every insert and delete, including ON DELETE CASCADE from timetables and members.
CREATE FUNCTION public.timetable_owner_count() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
 IF TG_OP = 'INSERT' THEN
  INSERT INTO public.timetable_owners AS o (member_id, classes) VALUES (NEW.member_id, 1) ON CONFLICT (member_id) DO UPDATE SET classes = o.classes + 1;
 ELSE
  UPDATE public.timetable_owners SET classes = classes - 1 WHERE member_id = OLD.member_id;
 END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.timetable_owner_count() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER timetable_entries_owner_count AFTER INSERT OR DELETE ON public.timetable_entries FOR EACH ROW EXECUTE FUNCTION public.timetable_owner_count();
--> statement-breakpoint
-- Policies call this definer function instead of reading timetable_owners directly,
-- because that table only lets each student read their own count. Using a table
-- query inside the policy would also recurse back into timetable_entries policies.
CREATE FUNCTION public.timetable_has_classes(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
 SELECT EXISTS (SELECT 1 FROM public.timetable_owners o WHERE o.member_id = target AND o.classes > 0)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.timetable_has_classes(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.timetable_has_classes(uuid) TO koonpinai_runtime;
--> statement-breakpoint
-- Not FORCEd: the definer functions above run as the table owner and must read every count.
CREATE POLICY timetable_owners_read ON public.timetable_owners FOR SELECT TO koonpinai_runtime USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid);
--> statement-breakpoint
DROP POLICY student_timetables_verified ON public.student_timetables;
--> statement-breakpoint
DROP POLICY timetable_entries_verified ON public.timetable_entries;
--> statement-breakpoint
CREATE POLICY student_timetables_open ON public.student_timetables AS RESTRICTIVE FOR SELECT TO koonpinai_runtime USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid OR (current_setting('app.term_count',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved')) OR (public.timetable_has_classes(NULLIF(current_setting('app.member_id',true),'')::uuid) AND public.timetable_has_classes(member_id)));
--> statement-breakpoint
CREATE POLICY timetable_entries_open ON public.timetable_entries AS RESTRICTIVE FOR SELECT TO koonpinai_runtime USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid OR (current_setting('app.term_count',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved')) OR (public.timetable_has_classes(NULLIF(current_setting('app.member_id',true),'')::uuid) AND public.timetable_has_classes(member_id)));
