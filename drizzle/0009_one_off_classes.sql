-- One-off classes: an entry with on_date applies only to that date. Weekly entries keep it NULL.
-- The weekday must match the date (0 = Sunday, as in timetable_entries.day).
ALTER TABLE "timetable_entries" ADD COLUMN "on_date" date;--> statement-breakpoint
ALTER TABLE "timetable_entries" ADD CONSTRAINT "entry_on_date_weekday" CHECK ("timetable_entries"."on_date" IS NULL OR extract(dow from "timetable_entries"."on_date") = "timetable_entries"."day");--> statement-breakpoint
DROP INDEX "timetable_entries_duplicate";--> statement-breakpoint
CREATE UNIQUE INDEX "timetable_entries_duplicate" ON "timetable_entries" USING btree ("member_id","course_name","course_code","section","day","start_time","end_time","room","on_date") NULLS NOT DISTINCT;--> statement-breakpoint
GRANT UPDATE("on_date") ON public."timetable_entries" TO koonpinai_runtime;
