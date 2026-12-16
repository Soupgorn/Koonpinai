GRANT UPDATE(name,start_date,end_date) ON public.terms TO koonpinai_runtime;
--> statement-breakpoint
CREATE POLICY terms_edit ON public.terms FOR UPDATE TO koonpinai_runtime USING (EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved')) WITH CHECK (EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved'));
--> statement-breakpoint
-- The flag is transaction-local, set only while counting what a new semester would delete.
--> statement-breakpoint
CREATE POLICY student_timetables_count ON public.student_timetables FOR SELECT TO koonpinai_runtime USING (current_setting('app.term_count',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved'));
--> statement-breakpoint
ALTER POLICY student_timetables_verified ON public.student_timetables USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid OR NOT EXISTS (SELECT 1 FROM public.terms) OR EXISTS (SELECT 1 FROM public.members v WHERE v.id=member_id AND v.verified_term_id=(SELECT t.id FROM public.terms t ORDER BY t.opened_at DESC, t.id DESC LIMIT 1)) OR (current_setting('app.term_count',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved')));
--> statement-breakpoint
CREATE POLICY timetable_entries_count ON public.timetable_entries FOR SELECT TO koonpinai_runtime USING (current_setting('app.term_count',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved'));
--> statement-breakpoint
ALTER POLICY timetable_entries_verified ON public.timetable_entries USING (member_id=NULLIF(current_setting('app.member_id',true),'')::uuid OR NOT EXISTS (SELECT 1 FROM public.terms) OR EXISTS (SELECT 1 FROM public.members v WHERE v.id=member_id AND v.verified_term_id=(SELECT t.id FROM public.terms t ORDER BY t.opened_at DESC, t.id DESC LIMIT 1)) OR (current_setting('app.term_count',true)='on' AND EXISTS (SELECT 1 FROM public.members a WHERE a.id=NULLIF(current_setting('app.member_id',true),'')::uuid AND a.role='admin' AND a.status='approved')));
