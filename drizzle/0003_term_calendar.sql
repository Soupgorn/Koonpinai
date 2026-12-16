CREATE TABLE "academic_term" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"term_key" text NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"revision" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_term_single" CHECK ("academic_term"."id" = 1),
	CONSTRAINT "academic_term_dates" CHECK ("academic_term"."start_date" <= "academic_term"."end_date"),
	CONSTRAINT "academic_term_name" CHECK (length(btrim("academic_term"."name")) BETWEEN 1 AND 100)
);
--> statement-breakpoint
ALTER TABLE "academic_term" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "term_source" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"attempted_at" timestamp with time zone,
	"succeeded_at" timestamp with time zone,
	"error" text,
	CONSTRAINT "term_source_single" CHECK ("term_source"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "term_source" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.academic_term, public.term_source FROM PUBLIC;
--> statement-breakpoint
DO $$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP IF EXISTS(SELECT FROM pg_roles WHERE rolname=r) THEN EXECUTE format('REVOKE ALL ON public.academic_term, public.term_source FROM %I',r); END IF; END LOOP; END $$;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.academic_term, public.term_source TO koonpinai_runtime;
--> statement-breakpoint
GRANT UPDATE(term_key,name,start_date,end_date,revision,updated_at) ON public.academic_term TO koonpinai_runtime;
--> statement-breakpoint
GRANT UPDATE(terms,attempted_at,succeeded_at,error) ON public.term_source TO koonpinai_runtime;
--> statement-breakpoint
GRANT DELETE ON public.student_timetables TO koonpinai_runtime;
--> statement-breakpoint
ALTER TABLE public.academic_term FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.term_source FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY academic_term_read ON public.academic_term FOR SELECT TO koonpinai_runtime USING (true);
--> statement-breakpoint
CREATE POLICY academic_term_create ON public.academic_term FOR INSERT TO koonpinai_runtime WITH CHECK (EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved' AND a.profile_completed_at IS NOT NULL AND a.policy_accepted_at IS NOT NULL AND a.policy_version=NULLIF(current_setting('app.policy_version',true),'')));
--> statement-breakpoint
CREATE POLICY academic_term_edit ON public.academic_term FOR UPDATE TO koonpinai_runtime USING (EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved' AND a.profile_completed_at IS NOT NULL AND a.policy_accepted_at IS NOT NULL AND a.policy_version=NULLIF(current_setting('app.policy_version',true),''))) WITH CHECK (EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved' AND a.profile_completed_at IS NOT NULL AND a.policy_accepted_at IS NOT NULL AND a.policy_version=NULLIF(current_setting('app.policy_version',true),'')));
--> statement-breakpoint
CREATE POLICY term_source_read ON public.term_source FOR SELECT TO koonpinai_runtime USING (true);
--> statement-breakpoint
CREATE POLICY term_source_create ON public.term_source FOR INSERT TO koonpinai_runtime WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY term_source_edit ON public.term_source FOR UPDATE TO koonpinai_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
-- Semester rollover only: the flag is transaction-local and set by the term repository.
CREATE POLICY student_timetables_rollover_read ON public.student_timetables FOR SELECT TO koonpinai_runtime USING (current_setting('app.term_rollover',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved' AND a.profile_completed_at IS NOT NULL AND a.policy_accepted_at IS NOT NULL AND a.policy_version=NULLIF(current_setting('app.policy_version',true),'')));
--> statement-breakpoint
CREATE POLICY timetable_entries_rollover_read ON public.timetable_entries FOR SELECT TO koonpinai_runtime USING (current_setting('app.term_rollover',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved' AND a.profile_completed_at IS NOT NULL AND a.policy_accepted_at IS NOT NULL AND a.policy_version=NULLIF(current_setting('app.policy_version',true),'')));
--> statement-breakpoint
CREATE POLICY student_timetables_rollover_delete ON public.student_timetables FOR DELETE TO koonpinai_runtime USING (current_setting('app.term_rollover',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved' AND a.profile_completed_at IS NOT NULL AND a.policy_accepted_at IS NOT NULL AND a.policy_version=NULLIF(current_setting('app.policy_version',true),'')));
