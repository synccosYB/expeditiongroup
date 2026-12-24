import { sql, relations } from "drizzle-orm";
import {
  index,
  jsonb,
  pgTable,
  timestamp,
  varchar,
  text,
  integer,
  pgEnum,
  boolean,
  check,
  foreignKey,
  unique,
  uniqueIndex,
  uuid,
  date,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { permitTypeSchema } from "./municipal-permits";
import { checkSignatureSchema } from "./checkwriter";

// Enums
export const userRoleEnum = pgEnum("user_role", ["super_admin", "admin", "client"]);
export const clientTypeEnum = pgEnum("client_type", ["homeowner", "contractor", "other"]);
export const clientStatusEnum = pgEnum("client_status", ["active", "inactive", "archived"]);
export const taskStatusEnum = pgEnum("task_status", ["todo", "in_progress", "waiting", "done", "cancelled"]);
export const taskTypeEnum = pgEnum("task_type", ["phone_call", "email", "filing", "research", "site_visit", "document_prep", "other"]);
export const taskLocationEnum = pgEnum("task_location", ["office", "road"]);
export const taskPriorityEnum = pgEnum("task_priority", ["low", "normal", "high", "urgent"]);
export const projectStatusEnum = pgEnum("project_status", ["intake", "in_progress", "waiting_on_client", "with_dob", "completed", "on_hold", "cancelled", "archived"]);
export const projectTypeEnum = pgEnum("project_type", ["violation_removal", "permit", "co", "blue_roof", "survey", "other"]);
export const projectPriorityEnum = pgEnum("project_priority", ["low", "normal", "high", "urgent"]);
export const associateTypeEnum = pgEnum("associate_type", ["engineer", "architect", "surveyor", "lawyer", "contractor", "dob_contact", "village_contact", "consultant", "other", "municipality"]);
export const documentCategoryEnum = pgEnum("document_category", ["plan", "permit", "survey", "dob_letter", "correspondence", "legal", "photo", "inspection", "other"]);
export const reminderChannelEnum = pgEnum("reminder_channel", ["email", "sms", "whatsapp"]);
export const reminderStatusEnum = pgEnum("reminder_status", ["pending", "sent", "failed", "cancelled", "done", "postponed"]);
export const invoiceStatusEnum = pgEnum("invoice_status", ["draft", "sent", "paid", "cancelled"]);

// Sales Pipeline enums
export const serviceCategoryEnum = pgEnum("service_category", ["accounting", "write_up", "bookkeeping", "cfo"]);
export const proposalStatusEnum = pgEnum("proposal_status", ["draft", "sent", "accepted", "rejected", "expired"]);
export const pipelineStageEnum = pgEnum("pipeline_stage", ["lead", "qualified", "meeting", "proposal", "won", "lost"]);
export const leadSourceEnum = pgEnum("lead_source", ["referral", "website", "cold_call", "email", "social_media", "event", "other"]);

// Bookkeeping enums
export const accountTypeEnum = pgEnum("account_type", ["asset", "liability", "equity", "revenue", "expense"]);
export const accountSubtypeEnum = pgEnum("account_subtype", [
  "cash", "bank", "accounts_receivable", "other_current_asset", "fixed_asset",
  "accounts_payable", "credit_card", "other_current_liability", "long_term_liability",
  "owner_equity", "retained_earnings",
  "service_revenue", "other_income",
  "cost_of_goods", "operating_expense", "payroll_expense", "other_expense"
]);
export const bankAccountTypeEnum = pgEnum("bank_account_type", ["checking", "savings", "credit_card", "cash", "other"]);
export const transactionTypeEnum = pgEnum("transaction_type", ["deposit", "withdrawal", "transfer", "check", "payment", "refund"]);
export const expenseStatusEnum = pgEnum("expense_status", ["pending", "paid", "void"]);
export const expensePaymentTypeEnum = pgEnum("expense_payment_type", ["expense", "pay_bill", "check", "transfer", "other"]);
export const billStatusEnum = pgEnum("bill_status", ["draft", "pending", "partial", "paid", "void"]);
export const reconciliationStatusEnum = pgEnum("reconciliation_status", ["in_progress", "completed"]);
export const journalEntryStatusEnum = pgEnum("journal_entry_status", ["draft", "posted", "void"]);

// Client Portal enums
export const documentStatusEnum = pgEnum("document_status", ["uploaded", "under_review", "accepted", "rejected"]);
export const auditActionEnum = pgEnum("audit_action", ["login", "logout", "upload", "download", "view", "create", "update", "delete", "status_change", "document_uploaded", "document_reviewed", "document_accepted", "document_rejected"]);

// Account audit log enums
export const accountAuditActionEnum = pgEnum("account_audit_action", [
  "role_change",
  "client_link_change",
  "account_deleted",
  "account_restored",
]);

// Account Audit Logs table — tracks sensitive account mutations
export const accountAuditLogs = pgTable("account_audit_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  actorUserId: varchar("actor_user_id"),
  actorEmail: varchar("actor_email", { length: 255 }),
  targetUserId: varchar("target_user_id"),
  targetEmail: varchar("target_email", { length: 255 }),
  action: accountAuditActionEnum("action").notNull(),
  beforeRole: varchar("before_role", { length: 32 }),
  afterRole: varchar("after_role", { length: 32 }),
  beforeClientId: integer("before_client_id"),
  afterClientId: integer("after_client_id"),
  reason: text("reason"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_account_audit_target").on(table.targetUserId),
  index("idx_account_audit_created").on(table.createdAt),
]);

// Session storage table (IMPORTANT: mandatory for Replit Auth)
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// Password reset tokens table
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Password reset requests table (for admin to handle)
export const passwordResetRequestStatusEnum = pgEnum("password_reset_request_status", ["pending", "completed", "expired"]);

export const passwordResetRequests = pgTable("password_reset_requests", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  email: varchar("email").notNull(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  status: passwordResetRequestStatusEnum("status").default("pending").notNull(),
  handledBy: varchar("handled_by").references(() => users.id),
  handledAt: timestamp("handled_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Users table
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").unique().notNull(),
  passwordHash: varchar("password_hash"),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  role: userRoleEnum("role").default("client").notNull(),
  clientId: integer("client_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Clients table
export const clients = pgTable("clients", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull(),
  company: varchar("company", { length: 255 }),
  clientType: clientTypeEnum("client_type").default("homeowner"),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 50 }),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 50 }),
  zip: varchar("zip", { length: 20 }),
  county: varchar("county", { length: 100 }),
  billingAddress: text("billing_address"),
  billingCity: varchar("billing_city", { length: 100 }),
  billingState: varchar("billing_state", { length: 50 }),
  billingZip: varchar("billing_zip", { length: 20 }),
  notes: text("notes"),
  status: clientStatusEnum("status").default("active"),
  hourlyRate: varchar("hourly_rate", { length: 20 }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Projects table (central object - also called Jobs)
export const projects = pgTable("projects", {
  // Drizzle checks the first selected column for missing LEFT JOIN rows.
  // Keep the non-null key first so root projects survive invoice joins.
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  parentProjectId: integer("parent_project_id"),
  // Only top-level rows expose a target for the composite foreign key.
  rootProjectId: integer("root_project_id").generatedAlwaysAs(sql`CASE WHEN parent_project_id IS NULL THEN id END`),
  clientId: integer("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 50 }),
  zip: varchar("zip", { length: 20 }),
  county: varchar("county", { length: 100 }),
  jurisdiction: varchar("jurisdiction", { length: 255 }),
  jurisdictionAddress: text("jurisdiction_address"),
  municipality: varchar("municipality", { length: 255 }),
  municipalityId: integer("municipality_id").references((): AnyPgColumn => associates.id),
  permitType: varchar("permit_type", { length: 100 }),
  jobType: projectTypeEnum("job_type").default("other"),
  status: projectStatusEnum("status").default("intake").notNull(),
  priority: projectPriorityEnum("priority").default("normal"),
  isVisibleToClient: boolean("is_visible_to_client").default(true),
  internalCode: varchar("internal_code", { length: 50 }),
  assignedAdminId: varchar("assigned_admin_id").references(() => users.id),
  startDate: timestamp("start_date"),
  targetEndDate: timestamp("target_end_date"),
  actualEndDate: timestamp("actual_end_date"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  unique("projects_id_client_id_key").on(table.id, table.clientId),
  unique("projects_root_client_key").on(table.rootProjectId, table.clientId),
  index("projects_parent_idx").on(table.parentProjectId),
  foreignKey({
    name: "projects_parent_fk",
    columns: [table.parentProjectId, table.clientId],
    foreignColumns: [table.rootProjectId, table.clientId],
  }),
  check("projects_child_address", sql`${table.parentProjectId} IS NULL OR length(trim(coalesce(${table.address}, ''))) > 0`),
]);

// Tasks table (with self-reference for subtasks)
export const tasks = pgTable("tasks", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  parentTaskId: integer("parent_task_id"),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  type: taskTypeEnum("type").default("other").notNull(),
  status: taskStatusEnum("status").default("todo").notNull(),
  priority: taskPriorityEnum("priority").default("normal"),
  locationType: taskLocationEnum("location_type").default("office"),
  assigneeId: varchar("assignee_id").references(() => users.id),
  relatedClientId: integer("related_client_id").references(() => clients.id),
  relatedAssociateId: integer("related_associate_id").references(() => associates.id),
  associateId: integer("associate_id").references(() => associates.id),
  dueDate: timestamp("due_date"),
  completedAt: timestamp("completed_at"),
  internalNotes: text("internal_notes"),
  requiresClientUpload: boolean("requires_client_upload").default(false),
  requestedDocumentType: varchar("requested_document_type", { length: 100 }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Notes table - can be linked to project, task, associate, or client
export const notes = pgTable("notes", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  taskId: integer("task_id").references(() => tasks.id, { onDelete: "cascade" }),
  associateId: integer("associate_id").references(() => associates.id, { onDelete: "cascade" }),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "cascade" }),
  userId: varchar("user_id").references(() => users.id),
  content: text("content").notNull(),
  isVisibleToClient: boolean("is_visible_to_client").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Time Entries table (linked to tasks)
export const timeEntries = pgTable("time_entries", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  taskId: integer("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id),
  date: timestamp("date").notNull(),
  startTime: varchar("start_time", { length: 10 }),
  endTime: varchar("end_time", { length: 10 }),
  totalMinutes: integer("total_minutes").notNull(),
  isBillable: boolean("is_billable").default(true),
  notes: text("notes"),
  invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow(),
});

// Legacy Time Logs table (kept for backward compatibility)
export const timeLogs = pgTable("time_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id),
  date: timestamp("date").notNull(),
  taskDescription: text("task_description").notNull(),
  startTime: varchar("start_time", { length: 10 }),
  endTime: varchar("end_time", { length: 10 }),
  totalHours: varchar("total_hours", { length: 10 }).notNull(),
  type: taskLocationEnum("type").default("office").notNull(),
  notes: text("notes"),
  invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow(),
});

// Daily Activity Logs table
export const dailyActivityLogs = pgTable("daily_activity_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: varchar("user_id").notNull().references(() => users.id),
  date: timestamp("date").notNull(),
  summary: text("summary").notNull(),
  details: text("details"),
  hoursWorked: varchar("hours_worked", { length: 10 }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Associates table
export const associates = pgTable("associates", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull(),
  type: associateTypeEnum("type").notNull(),
  parentAssociateId: integer("parent_associate_id").references((): AnyPgColumn => associates.id),
  company: varchar("company", { length: 255 }),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 50 }),
  address: text("address"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Project-Associate junction table
export const projectAssociates = pgTable("project_associates", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  associateId: integer("associate_id").notNull().references(() => associates.id, { onDelete: "cascade" }),
  role: varchar("role", { length: 100 }),
  createdAt: timestamp("created_at").defaultNow(),
});

// Folders table
export const folders = pgTable("folders", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  associateId: integer("associate_id").references(() => associates.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Documents table
export const documents = pgTable("documents", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  associateId: integer("associate_id").references(() => associates.id, { onDelete: "cascade" }),
  folderId: integer("folder_id").references(() => folders.id, { onDelete: "set null" }),
  uploadedByUserId: varchar("uploaded_by_user_id").references(() => users.id),
  uploadedByClientId: integer("uploaded_by_client_id").references(() => clients.id),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  storagePath: text("storage_path").notNull(),
  fileType: varchar("file_type", { length: 100 }),
  fileSize: integer("file_size"),
  category: documentCategoryEnum("category").default("other"),
  tags: text("tags"),
  isVisibleToClient: boolean("is_visible_to_client").default(false),
  documentStatus: documentStatusEnum("document_status").default("uploaded"),
  rejectionReason: text("rejection_reason"),
  reviewedByUserId: varchar("reviewed_by_user_id").references(() => users.id),
  reviewedAt: timestamp("reviewed_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Folder Templates table
export const folderTemplates = pgTable("folder_templates", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull(),
  entityType: varchar("entity_type", { length: 20 }).notNull(),
  folderNames: jsonb("folder_names").notNull().default([]),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Private per-account preferences reference the existing shared template catalog.
export const userProjectFolderDefaults = pgTable("user_project_folder_defaults", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  templateId: integer("template_id").notNull().references(() => folderTemplates.id, { onDelete: "cascade" }),
});

// Dedicated login activity avoids exposing timestamps through project/client user relations.
export const userLoginActivity = pgTable("user_login_activity", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }).notNull(),
});

// Checklist Templates table
export const checklistTemplates = pgTable("checklist_templates", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  municipalityId: integer("municipality_id").references(() => associates.id),
  permitType: varchar("permit_type", { length: 100 }),
  items: jsonb("items").notNull().default([]),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  check("checklist_templates_municipal_default_pair", sql`(${table.municipalityId} IS NULL) = (${table.permitType} IS NULL)`),
  uniqueIndex("checklist_templates_municipal_default_idx")
    .on(table.municipalityId, sql`lower(${table.permitType})`)
    .where(sql`${table.municipalityId} IS NOT NULL`),
]);

// Checklist Instances table (per project)
export const checklistInstances = pgTable("checklist_instances", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  templateId: integer("template_id").references(() => checklistTemplates.id, { onDelete: "set null" }),
  name: varchar("name", { length: 255 }).notNull(),
  items: jsonb("items").notNull().default([]),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Task Reminders table
export const taskReminders = pgTable("task_reminders", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  taskId: integer("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  channel: reminderChannelEnum("channel").notNull(),
  recipientEmail: varchar("recipient_email", { length: 255 }),
  recipientPhone: varchar("recipient_phone", { length: 50 }),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  message: text("message"),
  status: reminderStatusEnum("status").default("pending").notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  errorMessage: text("error_message"),
  actionNote: text("action_note"),
  actionAt: timestamp("action_at", { withTimezone: true }),
  isRead: boolean("is_read").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// Newsletter Subscribers table
export const newsletterSubscribers = pgTable("newsletter_subscribers", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Invoices table
export const invoices = pgTable("invoices", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  invoiceNumber: varchar("invoice_number", { length: 50 }).notNull(),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  status: invoiceStatusEnum("status").default("draft").notNull(),
  hourlyRate: varchar("hourly_rate", { length: 20 }),
  subtotal: varchar("subtotal", { length: 20 }).notNull(),
  tax: varchar("tax", { length: 20 }),
  total: varchar("total", { length: 20 }).notNull(),
  notes: text("notes"),
  dueDate: timestamp("due_date"),
  paidAt: timestamp("paid_at"),
  isVisibleToClient: boolean("is_visible_to_client").default(true),
  recipientName: varchar("recipient_name", { length: 255 }),
  recipientEmail: varchar("recipient_email", { length: 255 }),
  recipientAddress: text("recipient_address"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Reusable billable services. Changes to this catalog never reprice prior invoice lines.
export const billingCatalogItems = pgTable("billing_catalog_items", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull().unique(),
  description: text("description"),
  unit: varchar("unit", { length: 20 }).notNull().default("hour"),
  defaultRate: varchar("default_rate", { length: 20 }).notNull().default("0"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  check("billing_catalog_items_unit_check", sql`${table.unit} IN ('hour', 'each', 'flat')`),
]);

// Invoice Items table
export const invoiceItems = pgTable("invoice_items", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  invoiceId: integer("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  catalogItemId: integer("catalog_item_id").references(() => billingCatalogItems.id, { onDelete: "set null" }),
  description: text("description").notNull(),
  quantity: varchar("quantity", { length: 20 }).notNull(),
  unitPrice: varchar("unit_price", { length: 20 }).notNull(),
  amount: varchar("amount", { length: 20 }).notNull(),
  timeLogId: integer("time_log_id").references(() => timeLogs.id, { onDelete: "set null" }),
  timeEntryId: integer("time_entry_id").references(() => timeEntries.id, { onDelete: "set null" }),
  isCustom: boolean("is_custom").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

// Client Portal Settings table - controls what each client can see
export const clientPortalSettings = pgTable("client_portal_settings", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  clientId: integer("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }).unique(),
  showProjects: boolean("show_projects").default(true),
  showDocuments: boolean("show_documents").default(true),
  showInvoices: boolean("show_invoices").default(true),
  showMessages: boolean("show_messages").default(true),
  showMilestones: boolean("show_milestones").default(true),
  showTimeline: boolean("show_timeline").default(true),
  allowDocumentUpload: boolean("allow_document_upload").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Project Milestones table - for progress tracking
export const projectMilestones = pgTable("project_milestones", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  isCompleted: boolean("is_completed").default(false),
  completedAt: timestamp("completed_at"),
  dueDate: timestamp("due_date"),
  orderIndex: integer("order_index").default(0),
  isVisibleToClient: boolean("is_visible_to_client").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Document Requests table - for requesting specific documents from clients
export const documentRequests = pgTable("document_requests", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  clientId: integer("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  requestedByUserId: varchar("requested_by_user_id").references(() => users.id),
  documentType: varchar("document_type", { length: 100 }).notNull(),
  description: text("description"),
  isRequired: boolean("is_required").default(true),
  isFulfilled: boolean("is_fulfilled").default(false),
  fulfilledDocumentId: integer("fulfilled_document_id").references(() => documents.id),
  dueDate: timestamp("due_date"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Audit Logs table - for tracking all actions
export const auditLogs = pgTable("audit_logs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  userId: varchar("user_id").references(() => users.id),
  clientId: integer("client_id").references(() => clients.id),
  action: auditActionEnum("action").notNull(),
  entityType: varchar("entity_type", { length: 50 }).notNull(),
  entityId: varchar("entity_id", { length: 100 }),
  description: text("description"),
  metadata: jsonb("metadata"),
  ipAddress: varchar("ip_address", { length: 50 }),
  userAgent: text("user_agent"),
  isVisibleToClient: boolean("is_visible_to_client").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

// Intake Application Status enum
export const intakeStatusEnum = pgEnum("intake_status", ["draft", "submitted", "under_review", "approved", "rejected"]);

// Intake Applications table - for planning/permit intake process
export const intakeApplications = pgTable("intake_applications", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  
  // Applicant Information - Owner 1
  ownerName: varchar("owner_name", { length: 255 }),
  hasSecondOwner: boolean("has_second_owner").default(false),
  secondOwnerName: varchar("second_owner_name", { length: 255 }),
  businessName: varchar("business_name", { length: 255 }),
  homeNumber: varchar("home_number", { length: 50 }),
  cellNumber: varchar("cell_number", { length: 50 }),
  email: varchar("email", { length: 255 }),
  alternateEmail: varchar("alternate_email", { length: 255 }),
  currentAddress: text("current_address"),
  mailingAddress: text("mailing_address"),
  mailingAddressSameAsCurrent: boolean("mailing_address_same_as_current").default(false),
  dateOfBirth: varchar("date_of_birth", { length: 20 }),
  ssOrFid: varchar("ss_or_fid", { length: 50 }),
  
  // Second Owner Information (if applicable)
  secondOwnerBusinessName: varchar("second_owner_business_name", { length: 255 }),
  secondOwnerHomeNumber: varchar("second_owner_home_number", { length: 50 }),
  secondOwnerCellNumber: varchar("second_owner_cell_number", { length: 50 }),
  secondOwnerEmail: varchar("second_owner_email", { length: 255 }),
  secondOwnerAlternateEmail: varchar("second_owner_alternate_email", { length: 255 }),
  secondOwnerCurrentAddress: text("second_owner_current_address"),
  secondOwnerMailingAddress: text("second_owner_mailing_address"),
  secondOwnerMailingAddressSameAsCurrent: boolean("second_owner_mailing_address_same_as_current").default(false),
  secondOwnerDateOfBirth: varchar("second_owner_date_of_birth", { length: 20 }),
  secondOwnerSsOrFid: varchar("second_owner_ss_or_fid", { length: 50 }),
  
  // Project Information
  projectName: varchar("project_name", { length: 255 }),
  section: varchar("section", { length: 50 }),
  block: varchar("block", { length: 50 }),
  lot: varchar("lot", { length: 50 }),
  currentZoning: varchar("current_zoning", { length: 100 }),
  
  // Location
  locationSide: varchar("location_side", { length: 100 }),
  locationStreet: varchar("location_street", { length: 255 }),
  locationFeet: varchar("location_feet", { length: 50 }),
  locationOf: varchar("location_of", { length: 255 }),
  locationTown: varchar("location_town", { length: 100 }),
  locationVillage: varchar("location_village", { length: 100 }),
  
  // Districts
  acreageOfParcel: varchar("acreage_of_parcel", { length: 50 }),
  zoningDistrict: varchar("zoning_district", { length: 100 }),
  schoolDistrict: varchar("school_district", { length: 100 }),
  postalDistrict: varchar("postal_district", { length: 100 }),
  fireDistrict: varchar("fire_district", { length: 100 }),
  ambulanceDistrict: varchar("ambulance_district", { length: 100 }),
  waterDistrict: varchar("water_district", { length: 100 }),
  sewerDistrict: varchar("sewer_district", { length: 100 }),
  
  // Project Description
  projectDetails: text("project_details"),
  
  // Project Description (yes/no/na questions)
  needDemolishHouse: varchar("need_demolish_house", { length: 10 }),
  wellBeingDone: varchar("well_being_done", { length: 10 }),
  temporaryElectricGasNeeded: varchar("temporary_electric_gas_needed", { length: 10 }),
  
  // Subdivision Questions
  varianceFromSubdivision: text("variance_from_subdivision"),
  openSpaceOffered: varchar("open_space_offered", { length: 10 }),
  openSpaceAmount: varchar("open_space_amount", { length: 100 }),
  subdivisionType: varchar("subdivision_type", { length: 100 }),
  
  // Site Plan Questions
  totalBuildingSize: varchar("total_building_size", { length: 100 }),
  proposedAddition: varchar("proposed_addition", { length: 255 }),
  numberOfDwellingUnits: varchar("number_of_dwelling_units", { length: 50 }),
  
  // Special Permit Questions
  specialPermitUse: text("special_permit_use"),
  
  // Site Characteristics (yes/no/na questions)
  hasSlopesGreaterThan25: varchar("has_slopes_greater_than_25", { length: 10 }),
  slopesDetails: text("slopes_details"),
  hasStreams: varchar("has_streams", { length: 10 }),
  streamsNames: text("streams_names"),
  hasWetlands: varchar("has_wetlands", { length: 10 }),
  wetlandsDetails: text("wetlands_details"),
  
  // Project History (yes/no/na questions)
  hasBeenReviewedBefore: varchar("has_been_reviewed_before", { length: 10 }),
  projectHistoryNarrative: text("project_history_narrative"),
  abuttingPropertiesTaxMap: text("abutting_properties_tax_map"),
  
  // Proximity to Features (stored as JSON array of selected options)
  proximityFeatures: jsonb("proximity_features").default([]),
  
  // Referral Agencies (stored as JSON array of selected agencies)
  referralAgencies: jsonb("referral_agencies").default([]),
  adjacentMunicipality: varchar("adjacent_municipality", { length: 255 }),
  
  // Boards / Approvals Needed (stored as JSON)
  boardsApprovals: jsonb("boards_approvals").default({}),
  numberOfLots: varchar("number_of_lots", { length: 50 }),
  
  // DEC/USACOA applications (yes/no/na questions)
  nydecApplicationNeeded: varchar("nydec_application_needed", { length: 10 }),
  usacoaApplicationNeeded: varchar("usacoa_application_needed", { length: 10 }),
  
  // Status and metadata
  status: intakeStatusEnum("status").default("draft").notNull(),
  submittedAt: timestamp("submitted_at"),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  
  // Linkage to CRM entities (single source of truth)
  linkedClientId: integer("linked_client_id").references(() => clients.id),
  linkedProjectId: integer("linked_project_id").references(() => projects.id),
  convertedAt: timestamp("converted_at"),
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Sales Contacts table (leads/contacts for sales pipeline)
export const salesContacts = pgTable("sales_contacts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull(),
  company: varchar("company", { length: 255 }),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 50 }),
  title: varchar("title", { length: 255 }),
  source: leadSourceEnum("source").default("other"),
  stage: pipelineStageEnum("stage").default("lead").notNull(),
  estimatedValue: varchar("estimated_value", { length: 20 }),
  notes: text("notes"),
  lastContactedAt: timestamp("last_contacted_at"),
  nextFollowUpAt: timestamp("next_follow_up_at"),
  proposalId: integer("proposal_id").references(() => proposals.id, { onDelete: "set null" }),
  convertedToClientId: integer("converted_to_client_id").references(() => clients.id, { onDelete: "set null" }),
  assignedToUserId: varchar("assigned_to_user_id").references(() => users.id),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Services table (for proposals)
export const services = pgTable("services", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  category: serviceCategoryEnum("category").notNull(),
  defaultPrice: varchar("default_price", { length: 20 }),
  isActive: boolean("is_active").default(true).notNull(),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Proposals table (sales pipeline)
export const proposals = pgTable("proposals", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  proposalNumber: varchar("proposal_number", { length: 50 }).notNull(),
  clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
  clientName: varchar("client_name", { length: 255 }).notNull(),
  clientEmail: varchar("client_email", { length: 255 }),
  clientPhone: varchar("client_phone", { length: 50 }),
  clientCompany: varchar("client_company", { length: 255 }),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  status: proposalStatusEnum("status").default("draft").notNull(),
  subtotal: varchar("subtotal", { length: 20 }).default("0"),
  discount: varchar("discount", { length: 20 }).default("0"),
  tax: varchar("tax", { length: 20 }).default("0"),
  total: varchar("total", { length: 20 }).default("0"),
  notes: text("notes"),
  validUntil: timestamp("valid_until"),
  sentAt: timestamp("sent_at"),
  acceptedAt: timestamp("accepted_at"),
  rejectedAt: timestamp("rejected_at"),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Proposal Items table (services in a proposal)
export const proposalItems = pgTable("proposal_items", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  proposalId: integer("proposal_id").notNull().references(() => proposals.id, { onDelete: "cascade" }),
  serviceId: integer("service_id").references(() => services.id, { onDelete: "set null" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  category: serviceCategoryEnum("category"),
  quantity: varchar("quantity", { length: 20 }).default("1"),
  unitPrice: varchar("unit_price", { length: 20 }).notNull(),
  amount: varchar("amount", { length: 20 }).notNull(),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

// ==================== BOOKKEEPING SYSTEM ====================

// Chart of Accounts
export const accounts = pgTable("accounts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  accountType: accountTypeEnum("account_type").notNull(),
  accountSubtype: accountSubtypeEnum("account_subtype"),
  parentAccountId: integer("parent_account_id"),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Vendors (payees)
export const vendors = pgTable("vendors", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull(),
  company: varchar("company", { length: 255 }),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 50 }),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 50 }),
  zip: varchar("zip", { length: 20 }),
  taxId: varchar("tax_id", { length: 50 }),
  notes: text("notes"),
  defaultExpenseAccountId: integer("default_expense_account_id").references(() => accounts.id),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Bank Accounts
export const bankAccounts = pgTable("bank_accounts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: varchar("name", { length: 255 }).notNull(),
  accountType: bankAccountTypeEnum("account_type").notNull(),
  accountNumber: varchar("account_number", { length: 50 }),
  routingNumber: varchar("routing_number", { length: 50 }),
  bankName: varchar("bank_name", { length: 255 }),
  checkCompanyName: varchar("check_company_name", { length: 255 }),
  checkCompanyAddress: text("check_company_address"),
  checkSignature: text("check_signature"),
  nextCheckNumber: integer("next_check_number").default(1),
  openingBalance: varchar("opening_balance", { length: 20 }).default("0"),
  currentBalance: varchar("current_balance", { length: 20 }).default("0"),
  linkedAccountId: integer("linked_account_id").references(() => accounts.id),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Bank Transactions (Register entries)
export const bankTransactions = pgTable("bank_transactions", {
  journalEntryLineId: integer("journal_entry_line_id").unique().references((): AnyPgColumn => journalEntryLines.id),
  checkDetails: jsonb("check_details").$type<import("./checkwriter").CheckDetails>(),
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  bankAccountId: integer("bank_account_id").notNull().references(() => bankAccounts.id, { onDelete: "cascade" }),
  transactionDate: timestamp("transaction_date").notNull(),
  transactionType: transactionTypeEnum("transaction_type").notNull(),
  payee: varchar("payee", { length: 255 }),
  vendorId: integer("vendor_id").references(() => vendors.id),
  description: text("description"),
  reference: varchar("reference", { length: 100 }),
  checkNumber: varchar("check_number", { length: 20 }),
  amount: varchar("amount", { length: 20 }).notNull(),
  accountId: integer("account_id").references(() => accounts.id),
  isCleared: boolean("is_cleared").default(false),
  isReconciled: boolean("is_reconciled").default(false),
  reconciliationId: integer("reconciliation_id"),
  transferToBankAccountId: integer("transfer_to_bank_account_id").references(() => bankAccounts.id),
  linkedTransactionId: integer("linked_transaction_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Expenses (with rebillable tracking)
export const expenses = pgTable("expenses", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  vendorId: integer("vendor_id").references(() => vendors.id),
  bankAccountId: integer("bank_account_id").references(() => bankAccounts.id),
  bankTransactionId: integer("bank_transaction_id").references(() => bankTransactions.id),
  expenseDate: timestamp("expense_date").notNull(),
  accountId: integer("account_id").references(() => accounts.id),
  amount: varchar("amount", { length: 20 }).notNull(),
  description: text("description"),
  reference: varchar("reference", { length: 100 }),
  paymentType: expensePaymentTypeEnum("payment_type").default("expense"),
  billId: integer("bill_id").references(() => bills.id),
  status: expenseStatusEnum("status").default("pending"),
  isRebillable: boolean("is_rebillable").default(false),
  rebillableClientId: integer("rebillable_client_id").references(() => clients.id),
  rebillableProjectId: integer("rebillable_project_id").references(() => projects.id),
  markupPercent: varchar("markup_percent", { length: 10 }),
  isRebilled: boolean("is_rebilled").default(false),
  rebilledInvoiceId: integer("rebilled_invoice_id").references(() => invoices.id),
  rebilledAt: timestamp("rebilled_at"),
  notes: text("notes"),
  receiptUrl: text("receipt_url"),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Bills (vendor bills)
export const bills = pgTable("bills", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  billNumber: varchar("bill_number", { length: 50 }).notNull(),
  vendorId: integer("vendor_id").notNull().references(() => vendors.id),
  billDate: timestamp("bill_date").notNull(),
  dueDate: timestamp("due_date"),
  status: billStatusEnum("status").default("pending"),
  subtotal: varchar("subtotal", { length: 20 }).notNull(),
  tax: varchar("tax", { length: 20 }),
  total: varchar("total", { length: 20 }).notNull(),
  amountPaid: varchar("amount_paid", { length: 20 }).default("0"),
  amountCredited: varchar("amount_credited", { length: 20 }).notNull().default("0"),
  amountDue: varchar("amount_due", { length: 20 }).notNull(),
  notes: text("notes"),
  documentUrl: text("document_url"),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Bill Items (line items on a bill)
export const billItems = pgTable("bill_items", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  billId: integer("bill_id").notNull().references(() => bills.id, { onDelete: "cascade" }),
  accountId: integer("account_id").references(() => accounts.id),
  description: text("description").notNull(),
  quantity: varchar("quantity", { length: 20 }).default("1"),
  unitPrice: varchar("unit_price", { length: 20 }).notNull(),
  amount: varchar("amount", { length: 20 }).notNull(),
  isRebillable: boolean("is_rebillable").default(false),
  rebillableClientId: integer("rebillable_client_id").references(() => clients.id),
  rebillableProjectId: integer("rebillable_project_id").references(() => projects.id),
  markupPercent: varchar("markup_percent", { length: 10 }),
  isRebilled: boolean("is_rebilled").default(false),
  rebilledInvoiceId: integer("rebilled_invoice_id").references(() => invoices.id),
  rebilledAt: timestamp("rebilled_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Bill Payments
export const billPayments = pgTable("bill_payments", {
  checkDetails: jsonb("check_details").$type<import("./checkwriter").CheckDetails>(),
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  billId: integer("bill_id").notNull().references(() => bills.id, { onDelete: "cascade" }),
  bankAccountId: integer("bank_account_id").notNull().references(() => bankAccounts.id),
  bankTransactionId: integer("bank_transaction_id").references(() => bankTransactions.id),
  paymentDate: timestamp("payment_date").notNull(),
  amount: varchar("amount", { length: 20 }).notNull(),
  paymentMethod: varchar("payment_method", { length: 50 }),
  reference: varchar("reference", { length: 100 }),
  requestId: uuid("request_id").unique(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Applications and refunds consume credits from vendor adjustments or bill overpayments.
export const vendorCredits = pgTable("vendor_credits", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  vendorId: integer("vendor_id").notNull().references(() => vendors.id),
  accountId: integer("account_id").references(() => accounts.id),
  sourceBillPaymentId: integer("source_bill_payment_id").unique().references(() => billPayments.id),
  creditDate: timestamp("credit_date").notNull(),
  amount: varchar("amount", { length: 20 }).notNull(),
  reference: varchar("reference", { length: 100 }),
  memo: text("memo"),
  requestId: varchar("request_id", { length: 36 }).notNull().unique(),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  check("vendor_credits_source_check", sql`(${table.accountId} IS NULL) <> (${table.sourceBillPaymentId} IS NULL)`),
]);
export const vendorCreditApplications = pgTable("vendor_credit_applications", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  creditId: integer("credit_id").notNull().references(() => vendorCredits.id),
  billId: integer("bill_id").notNull().references(() => bills.id),
  applicationDate: timestamp("application_date").notNull(),
  amount: varchar("amount", { length: 20 }).notNull(),
  requestId: varchar("request_id", { length: 36 }).notNull().unique(),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
});
export const vendorRefunds = pgTable("vendor_refunds", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  creditId: integer("credit_id").notNull().references(() => vendorCredits.id),
  bankTransactionId: integer("bank_transaction_id").notNull().unique().references(() => bankTransactions.id),
  refundDate: timestamp("refund_date").notNull(),
  amount: varchar("amount", { length: 20 }).notNull(),
  reference: varchar("reference", { length: 100 }),
  requestId: varchar("request_id", { length: 36 }).notNull().unique(),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
});

// Payment method enum for customer payments
export const paymentMethodEnum = pgEnum("payment_method", ["cash", "check", "credit_card", "debit_card", "bank_transfer", "other"]);

// Deposits (grouping payments for bank deposit)
export const deposits = pgTable("deposits", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  depositDate: timestamp("deposit_date").notNull(),
  bankAccountId: integer("bank_account_id").notNull().references(() => bankAccounts.id),
  bankTransactionId: integer("bank_transaction_id").references(() => bankTransactions.id),
  totalAmount: varchar("total_amount", { length: 20 }).notNull(),
  memo: text("memo"),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
});

export const clientRetainers = pgTable("client_retainers", {
  projectId: integer("project_id").primaryKey(),
  clientId: integer("client_id").notNull(),
  targetCents: integer("target_cents").notNull(),
  thresholdCents: integer("threshold_cents").notNull(),
}, (table) => [
  foreignKey({
    name: "client_retainers_project_owner_fk",
    columns: [table.projectId, table.clientId],
    foreignColumns: [projects.id, projects.clientId],
  }).onDelete("cascade"),
  check("client_retainers_amounts_check", sql`${table.targetCents} > 0 AND ${table.thresholdCents} BETWEEN 0 AND ${table.targetCents} - 1`),
]);

export const clientRetainerRequests = pgTable("client_retainer_requests", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").notNull().references(() => clientRetainers.projectId),
  kind: varchar("kind", { length: 20 }).notNull().$type<"initial" | "replenishment">(),
  status: varchar("status", { length: 20 }).notNull().default("open").$type<"open" | "paid" | "cancelled">(),
  amountCents: integer("amount_cents").notNull(),
  dueDate: date("due_date"),
  note: text("note"),
  operationId: uuid("operation_id").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
}, (table) => [
  unique("client_retainer_requests_operation_key").on(table.projectId, table.operationId),
  uniqueIndex("client_retainer_requests_one_open").on(table.projectId).where(sql`${table.status} = 'open'`),
  check("client_retainer_requests_amount_check", sql`${table.amountCents} > 0`),
  check("client_retainer_requests_kind_check", sql`${table.kind} IN ('initial', 'replenishment')`),
  check("client_retainer_requests_status_check", sql`${table.status} IN ('open', 'paid', 'cancelled')`),
]);

export const clientRetainerApplications = pgTable("client_retainer_applications", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  projectId: integer("project_id").notNull().references(() => clientRetainers.projectId),
  invoiceId: integer("invoice_id").notNull().references(() => invoices.id),
  amountCents: integer("amount_cents").notNull(),
  operationId: uuid("operation_id").notNull(),
  appliedAt: timestamp("applied_at").notNull().defaultNow(),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  reversedAt: timestamp("reversed_at"),
  reversedByUserId: varchar("reversed_by_user_id").references(() => users.id),
}, (table) => [
  unique("client_retainer_applications_operation_key").on(table.projectId, table.operationId),
  index("client_retainer_applications_invoice_idx").on(table.invoiceId),
  check("client_retainer_applications_amount_check", sql`${table.amountCents} > 0`),
]);

// Cash payments, including funding receipts that go through Undeposited Funds.
export const payments = pgTable("payments", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  paymentNumber: varchar("payment_number", { length: 50 }).notNull(),
  clientId: integer("client_id").notNull().references(() => clients.id),
  invoiceId: integer("invoice_id").references(() => invoices.id),
  paymentDate: timestamp("payment_date").notNull(),
  amount: varchar("amount", { length: 20 }).notNull(),
  paymentMethod: paymentMethodEnum("payment_method").default("check"),
  reference: varchar("reference", { length: 100 }),
  memo: text("memo"),
  isDeposited: boolean("is_deposited").default(false),
  depositId: integer("deposit_id").references(() => deposits.id),
  depositedAt: timestamp("deposited_at"),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  retainerRequestId: integer("retainer_request_id").references(() => clientRetainerRequests.id),
  retainerReceiptKey: uuid("retainer_receipt_key"),
  retainerVoidedAt: timestamp("retainer_voided_at"),
  retainerVoidedByUserId: varchar("retainer_voided_by_user_id").references(() => users.id),
}, (table) => [
  unique("payments_retainer_receipt_key").on(table.retainerRequestId, table.retainerReceiptKey),
  check("payments_retainer_receipt_check", sql`
    (${table.retainerRequestId} IS NULL AND ${table.retainerReceiptKey} IS NULL AND ${table.retainerVoidedAt} IS NULL AND ${table.retainerVoidedByUserId} IS NULL)
    OR (${table.retainerRequestId} IS NOT NULL AND ${table.retainerReceiptKey} IS NOT NULL AND ${table.invoiceId} IS NULL
      AND (${table.retainerVoidedAt} IS NULL OR (${table.isDeposited} IS FALSE AND ${table.depositId} IS NULL)))
  `),
]);

// Bank Reconciliations
export const bankReconciliations = pgTable("bank_reconciliations", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  bankAccountId: integer("bank_account_id").notNull().references(() => bankAccounts.id),
  statementDate: timestamp("statement_date").notNull(),
  statementEndingBalance: varchar("statement_ending_balance", { length: 20 }).notNull(),
  clearedBalance: varchar("cleared_balance", { length: 20 }),
  difference: varchar("difference", { length: 20 }),
  status: reconciliationStatusEnum("status").default("in_progress"),
  completedAt: timestamp("completed_at"),
  completedByUserId: varchar("completed_by_user_id").references(() => users.id),
  lastActivityAt: timestamp("last_activity_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// General Journal Entries
export const journalEntries = pgTable("journal_entries", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  entryNumber: varchar("entry_number", { length: 50 }).notNull(),
  entryDate: timestamp("entry_date").notNull(),
  memo: text("memo"),
  status: journalEntryStatusEnum("status").default("draft"),
  totalAmount: varchar("total_amount", { length: 20 }).notNull().default("0"),
  createdByUserId: varchar("created_by_user_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Journal Entry Lines (debit/credit lines)
export const journalEntryLines = pgTable("journal_entry_lines", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  journalEntryId: integer("journal_entry_id").notNull().references(() => journalEntries.id, { onDelete: "cascade" }),
  accountId: integer("account_id").notNull().references(() => accounts.id),
  description: text("description"),
  debit: varchar("debit", { length: 20 }).default("0"),
  credit: varchar("credit", { length: 20 }).default("0"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Relations
export const usersRelations = relations(users, ({ one }) => ({
  client: one(clients, {
    fields: [users.clientId],
    references: [clients.id],
  }),
}));

export const clientsRelations = relations(clients, ({ many }) => ({
  projects: many(projects),
  users: many(users),
  documents: many(documents),
  notes: many(notes),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  client: one(clients, {
    fields: [projects.clientId],
    references: [clients.id],
  }),
  assignedAdmin: one(users, {
    fields: [projects.assignedAdminId],
    references: [users.id],
  }),
  tasks: many(tasks),
  notes: many(notes),
  timeLogs: many(timeLogs),
  timeEntries: many(timeEntries),
  projectAssociates: many(projectAssociates),
  folders: many(folders),
  documents: many(documents),
  checklistInstances: many(checklistInstances),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  project: one(projects, {
    fields: [tasks.projectId],
    references: [projects.id],
  }),
  parentTask: one(tasks, {
    fields: [tasks.parentTaskId],
    references: [tasks.id],
    relationName: "subtasks",
  }),
  subtasks: many(tasks, { relationName: "subtasks" }),
  assignee: one(users, {
    fields: [tasks.assigneeId],
    references: [users.id],
  }),
  relatedClient: one(clients, {
    fields: [tasks.relatedClientId],
    references: [clients.id],
  }),
  relatedAssociate: one(associates, {
    fields: [tasks.relatedAssociateId],
    references: [associates.id],
  }),
  timeEntries: many(timeEntries),
  reminders: many(taskReminders),
}));

export const taskRemindersRelations = relations(taskReminders, ({ one }) => ({
  task: one(tasks, {
    fields: [taskReminders.taskId],
    references: [tasks.id],
  }),
}));

export const notesRelations = relations(notes, ({ one }) => ({
  project: one(projects, {
    fields: [notes.projectId],
    references: [projects.id],
  }),
  task: one(tasks, {
    fields: [notes.taskId],
    references: [tasks.id],
  }),
  associate: one(associates, {
    fields: [notes.associateId],
    references: [associates.id],
  }),
  client: one(clients, {
    fields: [notes.clientId],
    references: [clients.id],
  }),
  user: one(users, {
    fields: [notes.userId],
    references: [users.id],
  }),
}));

export const timeEntriesRelations = relations(timeEntries, ({ one }) => ({
  task: one(tasks, {
    fields: [timeEntries.taskId],
    references: [tasks.id],
  }),
  project: one(projects, {
    fields: [timeEntries.projectId],
    references: [projects.id],
  }),
  user: one(users, {
    fields: [timeEntries.userId],
    references: [users.id],
  }),
}));

export const timeLogsRelations = relations(timeLogs, ({ one }) => ({
  project: one(projects, {
    fields: [timeLogs.projectId],
    references: [projects.id],
  }),
  user: one(users, {
    fields: [timeLogs.userId],
    references: [users.id],
  }),
}));

export const dailyActivityLogsRelations = relations(dailyActivityLogs, ({ one }) => ({
  user: one(users, {
    fields: [dailyActivityLogs.userId],
    references: [users.id],
  }),
}));

export const associatesRelations = relations(associates, ({ many }) => ({
  tasks: many(tasks),
  projectAssociates: many(projectAssociates),
  folders: many(folders),
  documents: many(documents),
}));

export const projectAssociatesRelations = relations(projectAssociates, ({ one }) => ({
  project: one(projects, {
    fields: [projectAssociates.projectId],
    references: [projects.id],
  }),
  associate: one(associates, {
    fields: [projectAssociates.associateId],
    references: [associates.id],
  }),
}));

export const foldersRelations = relations(folders, ({ one, many }) => ({
  project: one(projects, {
    fields: [folders.projectId],
    references: [projects.id],
  }),
  associate: one(associates, {
    fields: [folders.associateId],
    references: [associates.id],
  }),
  documents: many(documents),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  project: one(projects, {
    fields: [documents.projectId],
    references: [projects.id],
  }),
  associate: one(associates, {
    fields: [documents.associateId],
    references: [associates.id],
  }),
  folder: one(folders, {
    fields: [documents.folderId],
    references: [folders.id],
  }),
  uploadedByUser: one(users, {
    fields: [documents.uploadedByUserId],
    references: [users.id],
  }),
  uploadedByClient: one(clients, {
    fields: [documents.uploadedByClientId],
    references: [clients.id],
  }),
}));

export const checklistTemplatesRelations = relations(checklistTemplates, ({ many }) => ({
  instances: many(checklistInstances),
}));

export const checklistInstancesRelations = relations(checklistInstances, ({ one }) => ({
  project: one(projects, {
    fields: [checklistInstances.projectId],
    references: [projects.id],
  }),
  template: one(checklistTemplates, {
    fields: [checklistInstances.templateId],
    references: [checklistTemplates.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  project: one(projects, {
    fields: [invoices.projectId],
    references: [projects.id],
  }),
  client: one(clients, {
    fields: [invoices.clientId],
    references: [clients.id],
  }),
  items: many(invoiceItems),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceItems.invoiceId],
    references: [invoices.id],
  }),
  catalogItem: one(billingCatalogItems, {
    fields: [invoiceItems.catalogItemId],
    references: [billingCatalogItems.id],
  }),
  timeLog: one(timeLogs, {
    fields: [invoiceItems.timeLogId],
    references: [timeLogs.id],
  }),
  timeEntry: one(timeEntries, {
    fields: [invoiceItems.timeEntryId],
    references: [timeEntries.id],
  }),
}));

export const clientPortalSettingsRelations = relations(clientPortalSettings, ({ one }) => ({
  client: one(clients, {
    fields: [clientPortalSettings.clientId],
    references: [clients.id],
  }),
}));

export const projectMilestonesRelations = relations(projectMilestones, ({ one }) => ({
  project: one(projects, {
    fields: [projectMilestones.projectId],
    references: [projects.id],
  }),
}));

export const documentRequestsRelations = relations(documentRequests, ({ one }) => ({
  project: one(projects, {
    fields: [documentRequests.projectId],
    references: [projects.id],
  }),
  client: one(clients, {
    fields: [documentRequests.clientId],
    references: [clients.id],
  }),
  requestedByUser: one(users, {
    fields: [documentRequests.requestedByUserId],
    references: [users.id],
  }),
  fulfilledDocument: one(documents, {
    fields: [documentRequests.fulfilledDocumentId],
    references: [documents.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.id],
  }),
  client: one(clients, {
    fields: [auditLogs.clientId],
    references: [clients.id],
  }),
}));

export const intakeApplicationsRelations = relations(intakeApplications, ({ one }) => ({
  createdByUser: one(users, {
    fields: [intakeApplications.createdByUserId],
    references: [users.id],
  }),
  linkedProject: one(projects, {
    fields: [intakeApplications.linkedProjectId],
    references: [projects.id],
  }),
}));

export const servicesRelations = relations(services, ({ many }) => ({
  proposalItems: many(proposalItems),
}));

export const proposalsRelations = relations(proposals, ({ one, many }) => ({
  client: one(clients, {
    fields: [proposals.clientId],
    references: [clients.id],
  }),
  createdByUser: one(users, {
    fields: [proposals.createdByUserId],
    references: [users.id],
  }),
  items: many(proposalItems),
}));

export const proposalItemsRelations = relations(proposalItems, ({ one }) => ({
  proposal: one(proposals, {
    fields: [proposalItems.proposalId],
    references: [proposals.id],
  }),
  service: one(services, {
    fields: [proposalItems.serviceId],
    references: [services.id],
  }),
}));

// Bookkeeping Relations
export const accountsRelations = relations(accounts, ({ one, many }) => ({
  parentAccount: one(accounts, {
    fields: [accounts.parentAccountId],
    references: [accounts.id],
    relationName: "subaccounts",
  }),
  subaccounts: many(accounts, { relationName: "subaccounts" }),
  bankAccounts: many(bankAccounts),
  bankTransactions: many(bankTransactions),
  expenses: many(expenses),
  billItems: many(billItems),
}));

export const vendorsRelations = relations(vendors, ({ one, many }) => ({
  defaultExpenseAccount: one(accounts, {
    fields: [vendors.defaultExpenseAccountId],
    references: [accounts.id],
  }),
  expenses: many(expenses),
  bills: many(bills),
  bankTransactions: many(bankTransactions),
}));

export const bankAccountsRelations = relations(bankAccounts, ({ one, many }) => ({
  linkedAccount: one(accounts, {
    fields: [bankAccounts.linkedAccountId],
    references: [accounts.id],
  }),
  transactions: many(bankTransactions),
  expenses: many(expenses),
  billPayments: many(billPayments),
  reconciliations: many(bankReconciliations),
}));

export const bankTransactionsRelations = relations(bankTransactions, ({ one }) => ({
  bankAccount: one(bankAccounts, {
    fields: [bankTransactions.bankAccountId],
    references: [bankAccounts.id],
  }),
  vendor: one(vendors, {
    fields: [bankTransactions.vendorId],
    references: [vendors.id],
  }),
  account: one(accounts, {
    fields: [bankTransactions.accountId],
    references: [accounts.id],
  }),
  transferToBankAccount: one(bankAccounts, {
    fields: [bankTransactions.transferToBankAccountId],
    references: [bankAccounts.id],
  }),
}));

export const expensesRelations = relations(expenses, ({ one }) => ({
  vendor: one(vendors, {
    fields: [expenses.vendorId],
    references: [vendors.id],
  }),
  bankAccount: one(bankAccounts, {
    fields: [expenses.bankAccountId],
    references: [bankAccounts.id],
  }),
  bankTransaction: one(bankTransactions, {
    fields: [expenses.bankTransactionId],
    references: [bankTransactions.id],
  }),
  account: one(accounts, {
    fields: [expenses.accountId],
    references: [accounts.id],
  }),
  rebillableClient: one(clients, {
    fields: [expenses.rebillableClientId],
    references: [clients.id],
  }),
  rebillableProject: one(projects, {
    fields: [expenses.rebillableProjectId],
    references: [projects.id],
  }),
  rebilledInvoice: one(invoices, {
    fields: [expenses.rebilledInvoiceId],
    references: [invoices.id],
  }),
  createdByUser: one(users, {
    fields: [expenses.createdByUserId],
    references: [users.id],
  }),
}));

export const billsRelations = relations(bills, ({ one, many }) => ({
  vendor: one(vendors, {
    fields: [bills.vendorId],
    references: [vendors.id],
  }),
  createdByUser: one(users, {
    fields: [bills.createdByUserId],
    references: [users.id],
  }),
  items: many(billItems),
  payments: many(billPayments),
}));

export const billItemsRelations = relations(billItems, ({ one }) => ({
  bill: one(bills, {
    fields: [billItems.billId],
    references: [bills.id],
  }),
  account: one(accounts, {
    fields: [billItems.accountId],
    references: [accounts.id],
  }),
  rebillableClient: one(clients, {
    fields: [billItems.rebillableClientId],
    references: [clients.id],
  }),
  rebillableProject: one(projects, {
    fields: [billItems.rebillableProjectId],
    references: [projects.id],
  }),
}));

export const billPaymentsRelations = relations(billPayments, ({ one }) => ({
  bill: one(bills, {
    fields: [billPayments.billId],
    references: [bills.id],
  }),
  bankAccount: one(bankAccounts, {
    fields: [billPayments.bankAccountId],
    references: [bankAccounts.id],
  }),
  bankTransaction: one(bankTransactions, {
    fields: [billPayments.bankTransactionId],
    references: [bankTransactions.id],
  }),
}));

export const bankReconciliationsRelations = relations(bankReconciliations, ({ one }) => ({
  bankAccount: one(bankAccounts, {
    fields: [bankReconciliations.bankAccountId],
    references: [bankAccounts.id],
  }),
  completedByUser: one(users, {
    fields: [bankReconciliations.completedByUserId],
    references: [users.id],
  }),
}));

export const journalEntriesRelations = relations(journalEntries, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [journalEntries.createdByUserId],
    references: [users.id],
  }),
  lines: many(journalEntryLines),
}));

export const journalEntryLinesRelations = relations(journalEntryLines, ({ one }) => ({
  journalEntry: one(journalEntries, {
    fields: [journalEntryLines.journalEntryId],
    references: [journalEntries.id],
  }),
  account: one(accounts, {
    fields: [journalEntryLines.accountId],
    references: [accounts.id],
  }),
}));

export const depositsRelations = relations(deposits, ({ one, many }) => ({
  bankAccount: one(bankAccounts, {
    fields: [deposits.bankAccountId],
    references: [bankAccounts.id],
  }),
  bankTransaction: one(bankTransactions, {
    fields: [deposits.bankTransactionId],
    references: [bankTransactions.id],
  }),
  createdByUser: one(users, {
    fields: [deposits.createdByUserId],
    references: [users.id],
  }),
  payments: many(payments),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  client: one(clients, {
    fields: [payments.clientId],
    references: [clients.id],
  }),
  invoice: one(invoices, {
    fields: [payments.invoiceId],
    references: [invoices.id],
  }),
  deposit: one(deposits, {
    fields: [payments.depositId],
    references: [deposits.id],
  }),
  createdByUser: one(users, {
    fields: [payments.createdByUserId],
    references: [users.id],
  }),
}));

// Insert schemas
export const insertNewsletterSubscriberSchema = createInsertSchema(newsletterSubscribers).omit({ createdAt: true });
export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true, updatedAt: true });
export const insertClientSchema = createInsertSchema(clients).omit({ createdAt: true, updatedAt: true });
const dateCoercion = z.preprocess((val) => {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) return val;
  if (typeof val === 'string') {
    const dateOnlyMatch = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      const [, y, m, d] = dateOnlyMatch.map(Number);
      return new Date(y, m - 1, d, 12, 0, 0);
    }
    return new Date(val);
  }
  return val;
}, z.date().nullable().optional());

export const insertProjectSchema = createInsertSchema(projects).omit({ createdAt: true, updatedAt: true }).extend({
  permitType: permitTypeSchema.nullable().optional(),
  startDate: dateCoercion,
  targetEndDate: dateCoercion,
  actualEndDate: dateCoercion,
});
export const insertTaskSchema = createInsertSchema(tasks).omit({ createdAt: true, updatedAt: true }).extend({
  dueDate: z.preprocess((val) => {
    if (val === null || val === undefined || val === '') return null;
    if (val instanceof Date) return val;
    if (typeof val === 'string') {
      const dateOnlyMatch = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (dateOnlyMatch) {
        const [, y, m, d] = dateOnlyMatch.map(Number);
        return new Date(y, m - 1, d, 12, 0, 0);
      }
      return new Date(val);
    }
    return val;
  }, z.date().nullable().optional()),
  relatedAssociateId: z.number().int().nullable().optional(),
  completedAt: dateCoercion,
});
export const insertNoteSchema = createInsertSchema(notes).omit({ createdAt: true, updatedAt: true });
const requiredDateCoercion = z.preprocess((val) => {
  if (val instanceof Date) return val;
  if (typeof val === 'string') {
    const dateOnlyMatch = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      const [, y, m, d] = dateOnlyMatch.map(Number);
      return new Date(y, m - 1, d, 12, 0, 0);
    }
    return new Date(val);
  }
  return val;
}, z.date());

export const insertTimeEntrySchema = createInsertSchema(timeEntries).omit({ createdAt: true }).extend({
  date: requiredDateCoercion,
});
export const insertTimeLogSchema = createInsertSchema(timeLogs).omit({ createdAt: true }).extend({
  date: requiredDateCoercion,
});
export const insertAssociateSchema = createInsertSchema(associates).omit({ createdAt: true, updatedAt: true });
export const insertProjectAssociateSchema = createInsertSchema(projectAssociates).omit({ createdAt: true });
export const insertFolderSchema = createInsertSchema(folders).omit({ createdAt: true, updatedAt: true });
export const insertFolderTemplateSchema = createInsertSchema(folderTemplates).omit({ createdAt: true, updatedAt: true });
export const insertDocumentSchema = createInsertSchema(documents).omit({ createdAt: true });
export const insertChecklistTemplateSchema = createInsertSchema(checklistTemplates).omit({
  createdAt: true,
  updatedAt: true,
}).extend({
  permitType: permitTypeSchema.nullable().optional(),
});
export const insertChecklistInstanceSchema = createInsertSchema(checklistInstances).omit({ createdAt: true, updatedAt: true });
export const insertTaskReminderSchema = createInsertSchema(taskReminders).omit({ createdAt: true, sentAt: true, errorMessage: true }).extend({
  scheduledAt: z.preprocess((val) => {
    if (val instanceof Date) return val;
    if (typeof val === 'string') return new Date(val);
    return val;
  }, z.date()),
});
export const insertInvoiceSchema = createInsertSchema(invoices).omit({ updatedAt: true, paidAt: true }).extend({
  createdAt: dateCoercion,
  dueDate: dateCoercion,
  hourlyRate: z.string().nullable().optional(),
});
export const insertInvoiceItemSchema = createInsertSchema(invoiceItems).omit({ createdAt: true });
export const insertDailyActivityLogSchema = createInsertSchema(dailyActivityLogs).omit({ createdAt: true, updatedAt: true }).extend({
  date: requiredDateCoercion,
});

// Client Portal insert schemas
export const insertClientPortalSettingsSchema = createInsertSchema(clientPortalSettings).omit({ createdAt: true, updatedAt: true });
export const insertProjectMilestoneSchema = createInsertSchema(projectMilestones).omit({ createdAt: true, updatedAt: true }).extend({
  completedAt: dateCoercion,
  dueDate: dateCoercion,
});
export const insertDocumentRequestSchema = createInsertSchema(documentRequests).omit({ createdAt: true, updatedAt: true }).extend({
  dueDate: dateCoercion,
});
export const insertAuditLogSchema = createInsertSchema(auditLogs).omit({ createdAt: true });
export const insertAccountAuditLogSchema = createInsertSchema(accountAuditLogs).omit({ createdAt: true });
export const insertIntakeApplicationSchema = createInsertSchema(intakeApplications).omit({ createdAt: true, updatedAt: true }).extend({
  proximityFeatures: z.array(z.string()).nullish(),
  referralAgencies: z.array(z.string()).nullish(),
  boardsApprovals: z.record(z.boolean()).nullish(),
  submittedAt: dateCoercion,
  convertedAt: dateCoercion,
});

// Sales Pipeline insert schemas
export const insertSalesContactSchema = createInsertSchema(salesContacts).omit({ createdAt: true, updatedAt: true }).extend({
  lastContactedAt: dateCoercion,
  nextFollowUpAt: dateCoercion,
});
export const insertServiceSchema = createInsertSchema(services).omit({ createdAt: true, updatedAt: true });
export const insertProposalSchema = createInsertSchema(proposals).omit({ createdAt: true, updatedAt: true, sentAt: true, acceptedAt: true, rejectedAt: true }).extend({
  validUntil: dateCoercion,
});
export const insertProposalItemSchema = createInsertSchema(proposalItems).omit({ createdAt: true });

// Bookkeeping insert schemas
export const insertAccountSchema = createInsertSchema(accounts).omit({ createdAt: true, updatedAt: true });
export const insertVendorSchema = createInsertSchema(vendors).omit({ createdAt: true, updatedAt: true });
export const insertBankAccountSchema = createInsertSchema(bankAccounts).extend({ checkSignature: checkSignatureSchema.nullable().optional() }).omit({ createdAt: true, updatedAt: true });
export const insertBankTransactionSchema = createInsertSchema(bankTransactions).omit({ createdAt: true, updatedAt: true, checkDetails: true, journalEntryLineId: true }).extend({
  transactionDate: requiredDateCoercion,
});
export const insertExpenseSchema = createInsertSchema(expenses).omit({ createdAt: true, updatedAt: true, rebilledAt: true }).extend({
  expenseDate: requiredDateCoercion,
});
export const insertBillSchema = createInsertSchema(bills).omit({ createdAt: true, updatedAt: true, amountCredited: true }).extend({
  billDate: requiredDateCoercion,
  dueDate: dateCoercion,
});
export const insertBillItemSchema = createInsertSchema(billItems).omit({ billId: true, createdAt: true });
export const insertBillPaymentSchema = createInsertSchema(billPayments).omit({ createdAt: true, checkDetails: true }).extend({
  paymentDate: requiredDateCoercion,
});
export const insertBankReconciliationSchema = createInsertSchema(bankReconciliations).omit({ createdAt: true, updatedAt: true, completedAt: true, lastActivityAt: true }).extend({
  statementDate: requiredDateCoercion,
});
export const insertDepositSchema = createInsertSchema(deposits).omit({ createdAt: true }).extend({
  depositDate: requiredDateCoercion,
});
export const insertPaymentSchema = createInsertSchema(payments).omit({
  createdAt: true, updatedAt: true, depositedAt: true,
  retainerRequestId: true, retainerReceiptKey: true, retainerVoidedAt: true, retainerVoidedByUserId: true,
}).extend({
  paymentDate: requiredDateCoercion,
});
export const insertJournalEntrySchema = createInsertSchema(journalEntries).omit({ createdAt: true, updatedAt: true }).extend({
  entryDate: requiredDateCoercion,
});
export const insertJournalEntryLineSchema = createInsertSchema(journalEntryLines).omit({ journalEntryId: true, createdAt: true });

// Types
export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;
export type InsertClient = z.infer<typeof insertClientSchema>;
export type Client = typeof clients.$inferSelect;
export type InsertProject = Omit<typeof projects.$inferInsert, "id" | "createdAt" | "updatedAt">;
export type Project = typeof projects.$inferSelect;
export type InsertTask = z.infer<typeof insertTaskSchema>;
export type Task = typeof tasks.$inferSelect;
export type InsertNote = z.infer<typeof insertNoteSchema>;
export type Note = typeof notes.$inferSelect;
export type InsertTimeEntry = z.infer<typeof insertTimeEntrySchema>;
export type TimeEntry = typeof timeEntries.$inferSelect;
export type InsertTimeLog = z.infer<typeof insertTimeLogSchema>;
export type TimeLog = typeof timeLogs.$inferSelect;
export type InsertAssociate = Omit<typeof associates.$inferInsert, "id" | "createdAt" | "updatedAt">;
export type Associate = typeof associates.$inferSelect;
export type InsertProjectAssociate = z.infer<typeof insertProjectAssociateSchema>;
export type ProjectAssociate = typeof projectAssociates.$inferSelect;
export type InsertFolder = z.infer<typeof insertFolderSchema>;
export type Folder = typeof folders.$inferSelect;
export type InsertFolderTemplate = z.infer<typeof insertFolderTemplateSchema>;
export type FolderTemplate = typeof folderTemplates.$inferSelect;
export type InsertDocument = z.infer<typeof insertDocumentSchema>;
export type Document = typeof documents.$inferSelect;
export type InsertChecklistTemplate = Omit<typeof checklistTemplates.$inferInsert, "id" | "createdAt" | "updatedAt">;
export type ChecklistTemplate = typeof checklistTemplates.$inferSelect;
export type InsertChecklistInstance = z.infer<typeof insertChecklistInstanceSchema>;
export type ChecklistInstance = typeof checklistInstances.$inferSelect;
export type InsertNewsletterSubscriber = z.infer<typeof insertNewsletterSubscriberSchema>;
export type NewsletterSubscriber = typeof newsletterSubscribers.$inferSelect;
export type InsertTaskReminder = z.infer<typeof insertTaskReminderSchema>;
export type TaskReminder = typeof taskReminders.$inferSelect;
export type InsertInvoice = z.infer<typeof insertInvoiceSchema>;
export type Invoice = typeof invoices.$inferSelect;
export type InsertInvoiceItem = z.infer<typeof insertInvoiceItemSchema>;
export type InvoiceItem = typeof invoiceItems.$inferSelect;
export type BillingCatalogItem = typeof billingCatalogItems.$inferSelect;
export type InsertDailyActivityLog = z.infer<typeof insertDailyActivityLogSchema>;
export type DailyActivityLog = typeof dailyActivityLogs.$inferSelect;

// Client Portal types
export type InsertClientPortalSettings = z.infer<typeof insertClientPortalSettingsSchema>;
export type ClientPortalSettings = typeof clientPortalSettings.$inferSelect;
export type InsertProjectMilestone = z.infer<typeof insertProjectMilestoneSchema>;
export type ProjectMilestone = typeof projectMilestones.$inferSelect;
export type InsertDocumentRequest = z.infer<typeof insertDocumentRequestSchema>;
export type DocumentRequest = typeof documentRequests.$inferSelect;
export type InsertAuditLog = z.infer<typeof insertAuditLogSchema>;
export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAccountAuditLog = z.infer<typeof insertAccountAuditLogSchema>;
export type AccountAuditLog = typeof accountAuditLogs.$inferSelect;
export type InsertIntakeApplication = z.infer<typeof insertIntakeApplicationSchema>;
export type IntakeApplication = typeof intakeApplications.$inferSelect;

// Sales Pipeline types
export type InsertSalesContact = z.infer<typeof insertSalesContactSchema>;
export type SalesContact = typeof salesContacts.$inferSelect;
export type InsertService = z.infer<typeof insertServiceSchema>;
export type Service = typeof services.$inferSelect;
export type InsertProposal = z.infer<typeof insertProposalSchema>;
export type Proposal = typeof proposals.$inferSelect;
export type InsertProposalItem = z.infer<typeof insertProposalItemSchema>;
export type ProposalItem = typeof proposalItems.$inferSelect;

// Bookkeeping types
export type InsertAccount = z.infer<typeof insertAccountSchema>;
export type Account = typeof accounts.$inferSelect;
export type InsertVendor = z.infer<typeof insertVendorSchema>;
export type Vendor = typeof vendors.$inferSelect;
export type InsertBankAccount = z.infer<typeof insertBankAccountSchema>;
export type BankAccount = typeof bankAccounts.$inferSelect;
export type InsertBankTransaction = z.infer<typeof insertBankTransactionSchema>;
export type BankTransaction = typeof bankTransactions.$inferSelect;
export type InsertExpense = z.infer<typeof insertExpenseSchema>;
export type Expense = typeof expenses.$inferSelect;
export type InsertBill = z.infer<typeof insertBillSchema>;
export type Bill = typeof bills.$inferSelect;
export type InsertBillItem = z.infer<typeof insertBillItemSchema>;
export type BillItem = typeof billItems.$inferSelect;
export type InsertBillPayment = z.infer<typeof insertBillPaymentSchema>;
export type BillPayment = typeof billPayments.$inferSelect;
export type BillPaymentWithCredit = BillPayment & { vendorCreditAmount: string | null };
export type InsertBankReconciliation = z.infer<typeof insertBankReconciliationSchema>;
export type BankReconciliation = typeof bankReconciliations.$inferSelect;
export type InsertDeposit = Omit<typeof deposits.$inferInsert, "id" | "createdAt">;
export type Deposit = typeof deposits.$inferSelect;
export type InsertPayment = Omit<typeof payments.$inferInsert,
  "id" | "createdAt" | "updatedAt" | "depositedAt" | "retainerRequestId" |
  "retainerReceiptKey" | "retainerVoidedAt" | "retainerVoidedByUserId">;
export type Payment = typeof payments.$inferSelect;
export type InsertJournalEntry = typeof journalEntries.$inferInsert;
export type JournalEntry = typeof journalEntries.$inferSelect;
export type InsertJournalEntryLine = Omit<typeof journalEntryLines.$inferInsert, "journalEntryId">;
export type JournalEntryLine = typeof journalEntryLines.$inferSelect;

export const invoicePortalAccess = pgTable("invoice_portal_access", {
  invoiceId: integer("invoice_id").primaryKey().references(() => invoices.id, { onDelete: "cascade" }),
  clientId: integer("client_id").notNull().references(() => clients.id),
  projectId: integer("project_id"),
  allowed: boolean("allowed").notNull(),
  changedBy: varchar("changed_by").notNull(),
  changedAt: timestamp("changed_at", {withTimezone:true}).notNull().defaultNow(),
});

// One immutable row per confirmed use. Unused credit is derived from settlement.
export const customerCreditUses = pgTable("customer_credit_uses", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  operationId: uuid("operation_id").unique().notNull(),
  clientId: integer("client_id").notNull().references(()=>clients.id),
  sourceId: integer("source_id").notNull().references(()=>invoices.id),
  targetId: integer("target_id").references(()=>invoices.id),
  bankId: integer("bank_id").unique().references(()=>bankTransactions.id),
  amountCents: integer("amount_cents").notNull(),
  actor: varchar("actor").notNull().references(()=>users.id),
  note: text("note").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow()
}, t=>[
  index("cc_source").on(t.sourceId),index("cc_target").on(t.targetId),
  check("cc_valid",sql`${t.amountCents}>0 and num_nonnulls(${t.targetId},${t.bankId})=1 and ${t.sourceId} is distinct from ${t.targetId}`)
]);
