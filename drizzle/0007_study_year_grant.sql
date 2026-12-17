-- 0006 added members.study_year without letting the runtime role write it, so saving
-- a profile or a year failed. GRANT is idempotent: safe where it was applied by hand.
GRANT UPDATE(study_year) ON public.members TO koonpinai_runtime;
