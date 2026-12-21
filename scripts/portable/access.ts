import type {PoolClient} from 'pg';
const managedRoutines = [
 'public.is_member_admin()',
 'public.can_manage_member_timetable(uuid)',
 'public.set_managed_member_role(uuid,public.member_role)',
] as const;
/** Scoped ownership/grants after a no-owner/no-acl restore. Never recreates
 * provider roles, rewrites policies or changes account records. */
export async function configureAccess(c:PoolClient){
 await c.query("BEGIN; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'");
 try{
  const roles=(await c.query("SELECT rolname,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication FROM pg_roles WHERE rolname IN ('koonpinai_runtime','koonpinai_migrator')")).rows;
  if(roles.length!==2||roles.some(r=>r.rolsuper||r.rolbypassrls||r.rolcreatedb||r.rolcreaterole||r.rolreplication))throw Error('SELF_HOSTED_ROLE_MISMATCH');
  // CONNECT/CREATE and default ACLs are database-local. Restoring into another
  // new database must repeat them; cluster-wide role creation is insufficient.
  await c.query("DO $$ BEGIN EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC',current_database()); EXECUTE format('GRANT CONNECT,CREATE ON DATABASE %I TO koonpinai_migrator',current_database()); EXECUTE format('GRANT CONNECT ON DATABASE %I TO koonpinai_runtime',current_database()); END $$");
  await c.query('ALTER DEFAULT PRIVILEGES FOR ROLE koonpinai_migrator IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC; ALTER DEFAULT PRIVILEGES FOR ROLE koonpinai_migrator IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC; ALTER DEFAULT PRIVILEGES FOR ROLE koonpinai_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC');
  await c.query("DO $$ DECLARE item record; BEGIN FOR item IN SELECT n.nspname,c.relname,attr.attname FROM pg_attribute attr JOIN pg_class c ON c.oid=attr.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN('members','application_sessions','student_timetables','timetable_entries','timetable_owners','terms','timetable_submissions','admin_audit_events') AND attr.attnum>0 AND NOT attr.attisdropped LOOP EXECUTE format('REVOKE ALL (%I) ON TABLE %I.%I FROM koonpinai_runtime',item.attname,item.nspname,item.relname); END LOOP; END $$");
  const objects=(await c.query("SELECT n.nspname,c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' AND c.relname IN ('members','application_sessions','student_timetables','timetable_entries','timetable_owners','terms','timetable_submissions','admin_audit_events')) OR (n.nspname='drizzle' AND c.relname IN ('__drizzle_migrations','__drizzle_migrations_id_seq')) ORDER BY CASE WHEN c.relkind='S' THEN 1 ELSE 0 END,c.relname")).rows;
  for(const o of objects){if(!['r','S'].includes(o.relkind))throw Error('SELF_HOSTED_OBJECT_KIND_MISMATCH');await c.query(`ALTER ${o.relkind==='S'?'SEQUENCE':'TABLE'} "${o.nspname}"."${o.relname}" OWNER TO koonpinai_migrator`);}
  for(const name of ['member_role','approval_status'])await c.query(`ALTER TYPE public.${name} OWNER TO koonpinai_migrator`);
  await c.query('ALTER SCHEMA public OWNER TO koonpinai_migrator; ALTER SCHEMA drizzle OWNER TO koonpinai_migrator; REVOKE ALL ON SCHEMA public,drizzle FROM PUBLIC; REVOKE ALL ON SCHEMA drizzle FROM koonpinai_runtime; GRANT USAGE ON SCHEMA public TO koonpinai_runtime; GRANT USAGE ON TYPE public.member_role,public.approval_status TO koonpinai_runtime');
  await c.query('REVOKE ALL ON public.members,public.application_sessions FROM PUBLIC,koonpinai_runtime; GRANT SELECT,INSERT ON public.members,public.application_sessions TO koonpinai_runtime; GRANT UPDATE(display_name,verified_email,last_login_at,updated_at,nickname,thai_name,department,profile_completed_at,policy_version,policy_accepted_at,status) ON public.members TO koonpinai_runtime; GRANT UPDATE(revoked_at) ON public.application_sessions TO koonpinai_runtime');
  if((await c.query("SELECT 1 FROM pg_attribute WHERE attrelid='public.members'::regclass AND attname='study_year' AND NOT attisdropped")).rowCount)await c.query('GRANT UPDATE(study_year) ON public.members TO koonpinai_runtime');
  // Restore retains these six reviewed account policies. A freshly migrated
  // empty database needs them once; never overwrite an unexpected policy.
  for(const [table,kind,suffix,expression] of [['members','SELECT','select','USING (true)'],['members','INSERT','insert',"WITH CHECK (role='member' AND status='pending')"],['members','UPDATE','update','USING (true) WITH CHECK (true)'],['application_sessions','SELECT','select','USING (true)'],['application_sessions','INSERT','insert','WITH CHECK (true)'],['application_sessions','UPDATE','update','USING (true) WITH CHECK (true)']]){
   const name=`koonpinai_runtime_${table==='members'?'members':'sessions'}_${suffix}`;
   if(!(await c.query('SELECT 1 FROM pg_policy WHERE polrelid=$1::regclass AND polname=$2',['public.'+table,name])).rowCount)await c.query(`CREATE POLICY ${name} ON public.${table} FOR ${kind} TO koonpinai_runtime ${expression}`);
  }
  if(objects.some(o=>o.relname==='student_timetables'))await c.query('REVOKE ALL ON public.student_timetables,public.timetable_entries FROM PUBLIC,koonpinai_runtime; GRANT SELECT,INSERT ON public.student_timetables,public.timetable_entries TO koonpinai_runtime; GRANT UPDATE(name,start_date,end_date,revision,updated_at) ON public.student_timetables TO koonpinai_runtime; GRANT UPDATE(course_name,course_code,section,day,start_time,end_time,room,on_date) ON public.timetable_entries TO koonpinai_runtime; GRANT DELETE ON public.timetable_entries TO koonpinai_runtime');
  if(objects.some(o=>o.relname==='admin_audit_events')){
   await c.query('REVOKE ALL ON public.admin_audit_events FROM PUBLIC,koonpinai_runtime; GRANT INSERT(actor_id,target_id,action,changed_fields) ON public.admin_audit_events TO koonpinai_runtime; GRANT UPDATE(admin_schedule_opt_in_at) ON public.members TO koonpinai_runtime');
   for(const routine of managedRoutines)await c.query(`ALTER FUNCTION ${routine} OWNER TO koonpinai_migrator; REVOKE ALL ON FUNCTION ${routine} FROM PUBLIC; GRANT EXECUTE ON FUNCTION ${routine} TO koonpinai_runtime`);
  }
  // Derived class counts: the runtime reads its own row only; triggers and definer functions write it.
  if(objects.some(o=>o.relname==='timetable_owners'))await c.query('REVOKE ALL ON public.timetable_owners FROM PUBLIC,koonpinai_runtime; GRANT SELECT ON public.timetable_owners TO koonpinai_runtime');
  if(objects.some(o=>o.relname==='timetable_submissions'))await c.query('REVOKE ALL ON public.terms,public.timetable_submissions FROM PUBLIC,koonpinai_runtime; GRANT SELECT,INSERT ON public.terms,public.timetable_submissions TO koonpinai_runtime; GRANT UPDATE(term_id,status,file,classes,reason,submitted_at,decided_at,decided_by) ON public.timetable_submissions TO koonpinai_runtime; GRANT UPDATE(verified_term_id) ON public.members TO koonpinai_runtime; GRANT DELETE ON public.timetable_submissions,public.student_timetables TO koonpinai_runtime; GRANT UPDATE(name,start_date,end_date) ON public.terms TO koonpinai_runtime');
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}
}
export async function verifyAccess(c:PoolClient){
 const unsafe=(await c.query("SELECT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname='koonpinai_runtime' AND (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)) OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member='koonpinai_runtime'::regrole) OR EXISTS(SELECT 1 FROM pg_class WHERE relowner='koonpinai_runtime'::regrole) OR has_schema_privilege('koonpinai_runtime','public','CREATE') OR has_schema_privilege('koonpinai_runtime','drizzle','USAGE') OR has_table_privilege('koonpinai_runtime','public.members','DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN') OR has_table_privilege('koonpinai_runtime','public.application_sessions','DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN') OR has_column_privilege('koonpinai_runtime','public.members','role','UPDATE') AS unsafe")).rows[0].unsafe;
 if(unsafe)throw Error('SELF_HOSTED_PRIVILEGES_UNSAFE');
 const allowed:Record<string,string[]>={members:['display_name','verified_email','last_login_at','updated_at','nickname','thai_name','department','profile_completed_at','policy_version','policy_accepted_at','status','verified_term_id','study_year','admin_schedule_opt_in_at'],application_sessions:['revoked_at'],student_timetables:['name','start_date','end_date','revision','updated_at'],timetable_entries:['course_name','course_code','section','day','start_time','end_time','room','on_date'],timetable_owners:[],terms:['name','start_date','end_date'],timetable_submissions:['term_id','status','file','classes','reason','submitted_at','decided_at','decided_by']};
 for(const [table,columns] of Object.entries(allowed)){
  if(!(await c.query('SELECT to_regclass($1) present',['public.'+table])).rows[0].present)continue;
  const mismatch=(await c.query("SELECT EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=$1::regclass AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege('koonpinai_runtime',a.attrelid,a.attnum,'UPDATE') IS DISTINCT FROM (a.attname=ANY($2::text[]))) mismatch",['public.'+table,columns])).rows[0].mismatch;
  if(mismatch)throw Error('SELF_HOSTED_COLUMN_PRIVILEGES_UNSAFE');
 }
 if(await c.query("SELECT to_regclass('public.timetable_owners') IS NOT NULL present").then(r=>r.rows[0].present)){
  // The runtime must not write class counts; only the trigger and definer functions can.
  if((await c.query("SELECT has_table_privilege('koonpinai_runtime','public.timetable_owners','INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN') unsafe")).rows[0].unsafe)throw Error('SELF_HOSTED_PRIVILEGES_UNSAFE');
 }
 if((await c.query("SELECT to_regclass('public.admin_audit_events') IS NOT NULL present")).rows[0].present){
  for(const routine of managedRoutines){
   const {rows} = await c.query("SELECT p.proowner='koonpinai_migrator'::regrole AND has_function_privilege('koonpinai_runtime',p.oid,'EXECUTE') AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS safe FROM pg_proc p WHERE p.oid=to_regprocedure($1)",[routine]);
   if(!rows[0]?.safe)throw Error('SELF_HOSTED_ADMIN_ROUTINE_PRIVILEGES_UNSAFE');
  }
 }
 return {runtimeSafe:true,migrationCredentialsSeparate:true};
}
