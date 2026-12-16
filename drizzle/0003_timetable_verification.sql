CREATE TABLE "terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "term_dates" CHECK ("terms"."start_date" <= "terms"."end_date"),
	CONSTRAINT "term_name" CHECK (length(btrim("terms"."name")) BETWEEN 1 AND 100)
);
--> statement-breakpoint
ALTER TABLE "terms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "timetable_submissions" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"term_id" uuid NOT NULL,
	"status" text NOT NULL,
	"file" "bytea",
	"classes" jsonb NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"submitted_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	CONSTRAINT "submission_status" CHECK ("timetable_submissions"."status" IN ('pending','approved','rejected')),
	CONSTRAINT "submission_file" CHECK (("timetable_submissions"."status" = 'pending') = ("timetable_submissions"."file" IS NOT NULL)),
	CONSTRAINT "submission_file_size" CHECK (octet_length("timetable_submissions"."file") <= 5242880),
	CONSTRAINT "submission_reason" CHECK (length("timetable_submissions"."reason") <= 300)
);
--> statement-breakpoint
ALTER TABLE "timetable_submissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "verified_term_id" uuid;--> statement-breakpoint
ALTER TABLE "timetable_submissions" ADD CONSTRAINT "timetable_submissions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_submissions" ADD CONSTRAINT "timetable_submissions_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_submissions" ADD CONSTRAINT "timetable_submissions_decided_by_members_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
REVOKE ALL ON public.terms, public.timetable_submissions FROM PUBLIC;
DO $$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP IF EXISTS(SELECT FROM pg_roles WHERE rolname=r) THEN EXECUTE format('REVOKE ALL ON public.terms, public.timetable_submissions FROM %I',r); END IF; END LOOP; END $$;
GRANT SELECT, INSERT ON public.terms, public.timetable_submissions TO koonpinai_runtime;
GRANT UPDATE(term_id,status,file,classes,reason,submitted_at,decided_at,decided_by) ON public.timetable_submissions TO koonpinai_runtime;
GRANT UPDATE(verified_term_id) ON public.members TO koonpinai_runtime;
ALTER TABLE public.terms FORCE ROW LEVEL SECURITY;
CREATE POLICY terms_read ON public.terms FOR SELECT TO koonpinai_runtime USING (true);
CREATE POLICY terms_open ON public.terms FOR INSERT TO koonpinai_runtime WITH CHECK (EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved'));
ALTER TABLE public.timetable_submissions FORCE ROW LEVEL SECURITY;
CREATE POLICY submissions_read ON public.timetable_submissions FOR SELECT TO koonpinai_runtime USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid OR EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved'));
CREATE POLICY submissions_create ON public.timetable_submissions FOR INSERT TO koonpinai_runtime WITH CHECK (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid AND status='pending');
CREATE POLICY submissions_change ON public.timetable_submissions FOR UPDATE TO koonpinai_runtime USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid OR EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved')) WITH CHECK ((member_id=NULLIF(current_setting('app.member_id',true),'')::uuid AND status='pending') OR EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved'));
CREATE POLICY student_timetables_verified ON public.student_timetables AS RESTRICTIVE FOR SELECT TO koonpinai_runtime USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid OR NOT EXISTS (SELECT 1 FROM public.terms) OR EXISTS (SELECT 1 FROM public.members v WHERE v.id=member_id AND v.verified_term_id=(SELECT t.id FROM public.terms t ORDER BY t.opened_at DESC, t.id DESC LIMIT 1)));
CREATE POLICY timetable_entries_verified ON public.timetable_entries AS RESTRICTIVE FOR SELECT TO koonpinai_runtime USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid OR NOT EXISTS (SELECT 1 FROM public.terms) OR EXISTS (SELECT 1 FROM public.members v WHERE v.id=member_id AND v.verified_term_id=(SELECT t.id FROM public.terms t ORDER BY t.opened_at DESC, t.id DESC LIMIT 1)));
GRANT DELETE ON public.timetable_submissions, public.student_timetables TO koonpinai_runtime;
CREATE POLICY submissions_clear ON public.timetable_submissions FOR DELETE TO koonpinai_runtime USING (EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved'));
CREATE POLICY student_timetables_clear ON public.student_timetables FOR DELETE TO koonpinai_runtime USING (EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved'));
