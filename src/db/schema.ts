import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  date,
  integer,
  smallint,
  time,
  check,
  customType,
  jsonb,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
/** Classes saved in the timetable upload flow, kept for the rollback image only. */
export type SubmittedClasses = {
  entries: { name: string; code: string; section: string; room: string; day: number; start: string; end: string; edited: boolean }[];
  removed: number;
};
export const approvalStatus = pgEnum("approval_status", [
  "pending",
  "approved",
  "suspended",
]);
export const memberRole = pgEnum("member_role", ["member", "admin"]);
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
export const members = pgTable(
  "members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    issuer: text("oidc_issuer"),
    subject: text("oidc_subject"),
    displayName: text("display_name").notNull(),
    email: text("verified_email"),
    nickname: text("nickname").notNull().default(""),
    thaiName: text("thai_name").notNull().default(""),
    department: text("department").notNull().default(""),
    year: smallint("study_year"),
    profileCompletedAt: timestamp("profile_completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    policyVersion: text("policy_version"),
    policyAcceptedAt: timestamp("policy_accepted_at", {
      withTimezone: true,
      mode: "date",
    }),
    adminScheduleOptInAt: timestamp("admin_schedule_opt_in_at", { withTimezone: true, mode: "date" }),
    status: approvalStatus("status").notNull().default("pending"),
    role: memberRole("role").notNull().default("member"),
    /** Semester whose timetable document an administrator last approved. */
    verifiedTermId: uuid("verified_term_id"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    lastLoginAt: timestamp("last_login_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("members_oidc_identity").on(t.issuer, t.subject),
    uniqueIndex("members_manual_name").on(sql`lower(${t.displayName})`, sql`lower(${t.nickname})`).where(sql`${t.issuer} IS NULL`),
    check("members_identity_kind", sql`(${t.issuer} IS NOT NULL AND ${t.subject} IS NOT NULL) OR (${t.issuer} IS NULL AND ${t.subject} IS NULL AND ${t.email} IS NULL AND ${t.role} = 'member' AND ${t.policyAcceptedAt} IS NULL AND ${t.adminScheduleOptInAt} IS NULL)`),
    check("members_study_year", sql`${t.year} IS NULL OR ${t.year} BETWEEN 1 AND 4`),
  ],
).enableRLS();

// One current weekly timetable per student. Historic terms are not overwritten
// by a background integration; changing dates is an explicit owner action.
export const studentTimetables = pgTable("student_timetables", {
  memberId: uuid("member_id").primaryKey().references(() => members.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  revision: integer("revision").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, t => [
  check("timetable_dates", sql`${t.startDate} <= ${t.endDate}`),
  check("timetable_name", sql`length(btrim(${t.name})) BETWEEN 1 AND 100`),
  check("timetable_revision", sql`${t.revision} >= 0`),
]).enableRLS();
export const timetableEntries = pgTable("timetable_entries", {
  id: uuid("id").defaultRandom().primaryKey(),
  memberId: uuid("member_id").notNull().references(() => studentTimetables.memberId, { onDelete: "cascade" }),
  courseName: text("course_name").notNull(),
  courseCode: text("course_code").notNull().default(""),
  section: text("section").notNull().default(""),
  day: smallint("day").notNull(),
  start: time("start_time", { precision: 0 }).notNull(),
  end: time("end_time", { precision: 0 }).notNull(),
  room: text("room").notNull().default(""),
  /** Set for a one-off class that applies to this date only; null for a weekly class. */
  onDate: date("on_date"),
}, t => [
  index("timetable_entries_owner").on(t.memberId),
  // The database index is NULLS NOT DISTINCT (migration 0009); this builder cannot express that.
  uniqueIndex("timetable_entries_duplicate").on(t.memberId, t.courseName, t.courseCode, t.section, t.day, t.start, t.end, t.room, t.onDate),
  check("entry_on_date_weekday", sql`${t.onDate} IS NULL OR extract(dow from ${t.onDate}) = ${t.day}`),
  check("entry_name", sql`length(btrim(${t.courseName})) BETWEEN 1 AND 240`),
  check("entry_optional_lengths", sql`length(${t.courseCode}) <= 64 AND length(${t.section}) <= 24 AND length(${t.room}) <= 160`),
  check("entry_weekday", sql`${t.day} BETWEEN 0 AND 6`),
  check("entry_times", sql`${t.start} < ${t.end} AND ${t.end} < time '24:00' AND extract(second from ${t.start}) = 0 AND extract(second from ${t.end}) = 0`),
]).enableRLS();
/** Derived by a trigger on timetable_entries: how many classes each student has. Only its
 * owner's row is readable by the runtime; policies use timetable_has_classes() instead. */
export const timetableOwners = pgTable("timetable_owners", {
  memberId: uuid("member_id").primaryKey().references(() => members.id, { onDelete: "cascade" }),
  classes: integer("classes").notNull().default(0),
}, t => [
  check("owner_classes", sql`${t.classes} >= 0`),
]).enableRLS();
/** Semesters opened by an administrator. The most recently opened is current. */
export const terms = pgTable("terms", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  openedAt: timestamp("opened_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, t => [
  check("term_dates", sql`${t.startDate} <= ${t.endDate}`),
  check("term_name", sql`length(btrim(${t.name})) BETWEEN 1 AND 100`),
]).enableRLS();
/** One review request per student. The PDF exists only while it is pending. */
export const timetableSubmissions = pgTable("timetable_submissions", {
  memberId: uuid("member_id").primaryKey().references(() => members.id, { onDelete: "cascade" }),
  termId: uuid("term_id").notNull().references(() => terms.id),
  status: text("status").$type<"pending" | "approved" | "rejected">().notNull(),
  file: bytea("file"),
  classes: jsonb("classes").$type<SubmittedClasses>().notNull(),
  reason: text("reason").notNull().default(""),
  submittedAt: timestamp("submitted_at", { withTimezone: true, mode: "date", precision: 3 }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true, mode: "date" }),
  decidedBy: uuid("decided_by").references(() => members.id, { onDelete: "set null" }),
}, t => [
  check("submission_status", sql`${t.status} IN ('pending','approved','rejected')`),
  check("submission_file", sql`(${t.status} = 'pending') = (${t.file} IS NOT NULL)`),
  check("submission_file_size", sql`octet_length(${t.file}) <= 5242880`),
  check("submission_reason", sql`length(${t.reason}) <= 300`),
]).enableRLS();
/** Revocation records augment encrypted JWTs; no provider tokens are persisted. */
export const applicationSessions = pgTable(
  "application_sessions",
  {
    id: uuid("id").primaryKey(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("application_sessions_member").on(t.memberId)],
).enableRLS();


// Durable administrative events: IDs and field names, never prior/new values.
export const adminAuditEvents = pgTable("admin_audit_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: uuid("actor_id").notNull(),
  targetId: uuid("target_id").notNull(),
  action: text("action").notNull(),
  changedFields: jsonb("changed_fields").$type<string[]>().notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}).enableRLS();
