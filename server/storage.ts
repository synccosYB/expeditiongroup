import { displayedStatus } from "@shared/statement";
import { storedCents } from "./client-retainer-service";
import { checkWorkTime } from "./time-conflicts";
import { associateLinks } from "./associate-links";
import { VendorCreditError } from "./vendor-credit-service";
import { JournalBankConflict, createJournal, changeJournalStatus } from "./journal-bank-service";

import {
  MunicipalWorkflowError, createMunicipalAssociate, createPermitProject, createPermitTemplate,
  updateMunicipalAssociate, updatePermitProject, updatePermitTemplate,
} from "./municipal-permits";
import {
  users,
  clients,
  projects,
  tasks,
  notes,
  timeLogs,
  timeEntries,
  associates,
  projectAssociates,
  folders,
  documents,
  checklistTemplates,
  checklistInstances,
  newsletterSubscribers,
  taskReminders,
  invoices,
  invoiceItems,
  dailyActivityLogs,
  clientPortalSettings,
  projectMilestones,
  documentRequests,
  auditLogs,
  intakeApplications,
  salesContacts,
  services,
  proposals,
  proposalItems,
  accounts,
  vendors,
  bankAccounts,
  bankTransactions,
  expenses,
  bills,
  billItems,
  billPayments,
  vendorCredits,
  type BillPaymentWithCredit,
  bankReconciliations,
  payments,
  deposits,
  journalEntries,
  journalEntryLines,
  type User,
  type UpsertUser,
  type Client,
  type InsertClient,
  type Project,
  type InsertProject,
  type Task,
  type InsertTask,
  type Note,
  type InsertNote,
  type TimeLog,
  type InsertTimeLog,
  type TimeEntry,
  type InsertTimeEntry,
  type Associate,
  type InsertAssociate,
  type ProjectAssociate,
  type InsertProjectAssociate,
  type Folder,
  type InsertFolder,
  type FolderTemplate,
  type InsertFolderTemplate,
  folderTemplates,
  type Document,
  type InsertDocument,
  type ChecklistTemplate,
  type InsertChecklistTemplate,
  type ChecklistInstance,
  type InsertChecklistInstance,
  type NewsletterSubscriber,
  type TaskReminder,
  type InsertTaskReminder,
  type Invoice,
  type InsertInvoice,
  type InvoiceItem,
  type InsertInvoiceItem,
  type DailyActivityLog,
  type InsertDailyActivityLog,
  type ClientPortalSettings,
  type InsertClientPortalSettings,
  type ProjectMilestone,
  type InsertProjectMilestone,
  type DocumentRequest,
  type InsertDocumentRequest,
  type AuditLog,
  type InsertAuditLog,
  type IntakeApplication,
  type InsertIntakeApplication,
  type SalesContact,
  type InsertSalesContact,
  type Service,
  type InsertService,
  type Proposal,
  type InsertProposal,
  type ProposalItem,
  type InsertProposalItem,
  type Account,
  type InsertAccount,
  type Vendor,
  type InsertVendor,
  type BankAccount,
  type InsertBankAccount,
  type BankTransaction,
  type InsertBankTransaction,
  type Expense,
  type InsertExpense,
  type Bill,
  type InsertBill,
  type BillItem,
  type InsertBillItem,
  type BillPayment,
  type InsertBillPayment,
  type BankReconciliation,
  type InsertBankReconciliation,
  type Payment,
  type InsertPayment,
  type Deposit,
  type JournalEntry,
  type InsertJournalEntry,
  type JournalEntryLine,
  type InsertJournalEntryLine,
} from "@shared/schema";
import { db } from "./db";
import { clientRetainerApplications } from "@shared/schema";
import { BillingConflict, invoiceSettlement, getInvoiceAmounts, lockInvoice } from "./client-retainer-service";
import {
  editCustomerPayment, nextCustomerPaymentNumber, recordCustomerPayments, removeCustomerPayment, updateInvoiceAndPayment,
} from "./customer-payments";
export { db };
import { eq, desc, asc, and, count, sql, isNull, isNotNull, ne, or, ilike, inArray, gte, lte } from "drizzle-orm";

export interface IStorage {
  // Users
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getAdminUsers(): Promise<User[]>;
  upsertUser(user: UpsertUser): Promise<User>;
  createUser(user: UpsertUser): Promise<User>;
  updateUserPassword(id: string, passwordHash: string): Promise<User | undefined>;
  // Role / client-link changes must go through server/accountGuard.ts
  // (applyAccountChange). Direct mutation of users.role or users.clientId is
  // intentionally not exposed on the storage interface.
  getAllUsers(): Promise<User[]>;
  
  // Clients
  getClients(): Promise<Client[]>;
  getClient(id: number): Promise<Client | undefined>;
  createClient(client: InsertClient): Promise<Client>;
  updateClient(id: number, client: Partial<InsertClient>): Promise<Client | undefined>;
  deleteClient(id: number): Promise<boolean>;
  getClientRelatedDataCounts(id: number): Promise<{ projects: number; documents: number; notes: number; tasks: number; timeLogs: number; timeEntries: number; invoices: number } | undefined>;
  archiveClient(id: number): Promise<{ success: boolean; client?: Client; error?: string }>;
  permanentlyDeleteClient(id: number): Promise<{ success: boolean; error?: string }>;
  
  // Projects
  getProjects(): Promise<(Project & { client: Client })[]>;
  getProjectsByClientId(clientId: number): Promise<(Project & { client: Client })[]>;
  getProject(id: number): Promise<(Project & { client: Client; tasks: Task[]; notes: (Note & { user?: User })[]; timeLogs: (TimeLog & { user?: User })[]; timeEntries: TimeEntry[] }) | undefined>;
  createProject(project: InsertProject, defaultFoldersUserId?: string): Promise<Project & { defaultChecklistId?: number; defaultFolderCount?: number }>;
  updateProject(id: number, project: Partial<InsertProject>): Promise<Project | undefined>;
  deleteProject(id: number): Promise<boolean>;
  getProjectsByStatus(): Promise<{ status: string; count: number }[]>;
  getProjectRelatedDataCounts(id: number): Promise<{ documents: number; notes: number; tasks: number; timeLogs: number; timeEntries: number } | undefined>;
  archiveProject(id: number): Promise<{ success: boolean; project?: Project; error?: string }>;
  permanentlyDeleteProject(id: number): Promise<{ success: boolean; error?: string }>;
  
  // Tasks
  getTasks(): Promise<(Task & { project: Project })[]>;
  getTasksByProjectId(projectId: number): Promise<Task[]>;
  getTasksByAssociateId(associateId: number): Promise<(Task & { project: Project })[]>;
  getTask(id: number): Promise<Task | undefined>;
  createTask(task: InsertTask): Promise<Task>;
  updateTask(id: number, task: Partial<InsertTask>): Promise<Task | undefined>;
  deleteTask(id: number): Promise<boolean>;
  getOverdueTasks(): Promise<(Task & { project: Project })[]>;
  
  // Notes
  createNote(note: InsertNote): Promise<Note>;
  getNote(id: number): Promise<Note | undefined>;
  getNotesByProjectId(projectId: number): Promise<(Note & { user?: User })[]>;
  getOrphanedNotesByProjectId(projectId: number): Promise<(Note & { user?: User })[]>;
  updateNote(id: number, note: Partial<InsertNote>): Promise<Note | undefined>;
  deleteNote(id: number): Promise<boolean>;
  
  // Time Entries
  getTimeEntries(): Promise<(TimeEntry & { task: Task; project: Project })[]>;
  getTimeEntriesByTaskId(taskId: number): Promise<TimeEntry[]>;
  getTimeEntriesByProjectId(projectId: number): Promise<(TimeEntry & { task: Task })[]>;
  createTimeEntry(timeEntry: InsertTimeEntry): Promise<TimeEntry>;
  updateTimeEntry(id: number, timeEntry: Partial<InsertTimeEntry>): Promise<TimeEntry | undefined>;
  deleteTimeEntry(id: number): Promise<boolean>;
  
  // Time Logs (legacy)
  getTimeLogs(): Promise<(TimeLog & { project: Project })[]>;
  getTimeLogsByProjectId(projectId: number): Promise<TimeLog[]>;
  createTimeLog(timeLog: InsertTimeLog): Promise<TimeLog>;
  updateTimeLog(id: number, timeLog: Partial<InsertTimeLog>): Promise<TimeLog | undefined>;
  deleteTimeLog(id: number): Promise<boolean>;
  
  // Associates
  getAssociates(): Promise<Associate[]>;
  getAssociate(id: number): Promise<Associate | undefined>;
  getAssociateWithRelations(id: number): Promise<(Associate & { projects: Project[]; tasks: (Task & { project?: Project })[] }) | undefined>;
  createAssociate(associate: InsertAssociate): Promise<Associate>;
  updateAssociate(id: number, associate: Partial<InsertAssociate>): Promise<Associate | undefined>;
  deleteAssociate(id: number): Promise<boolean>;
  
  // Project Associates
  getProjectAssociates(projectId: number): Promise<(ProjectAssociate & { associate: Associate })[]>;
  addProjectAssociate(projectAssociate: InsertProjectAssociate): Promise<ProjectAssociate>;
  removeProjectAssociate(projectId: number, associateId: number): Promise<boolean>;
  
  // Folders
  getFoldersByProjectId(projectId: number): Promise<Folder[]>;
  getFoldersByAssociateId(associateId: number): Promise<Folder[]>;
  createFolder(folder: InsertFolder): Promise<Folder>;
  updateFolder(id: number, folder: Partial<InsertFolder>): Promise<Folder | undefined>;
  deleteFolder(id: number): Promise<boolean>;
  
  // Documents
  getDocumentsByProjectId(projectId: number): Promise<Document[]>;
  getDocumentsByAssociateId(associateId: number): Promise<Document[]>;
  getDocumentsByFolderId(folderId: number): Promise<Document[]>;
  getDocument(id: number): Promise<Document | undefined>;
  getDocumentByStoragePath(storagePath: string): Promise<Document | undefined>;
  createDocument(document: InsertDocument): Promise<Document>;
  updateDocument(id: number, document: Partial<InsertDocument>): Promise<Document | undefined>;
  deleteDocument(id: number): Promise<boolean>;
  
  // Folder Templates
  getFolderTemplates(entityType?: string): Promise<FolderTemplate[]>;
  getFolderTemplate(id: number): Promise<FolderTemplate | undefined>;
  createFolderTemplate(template: InsertFolderTemplate): Promise<FolderTemplate>;
  updateFolderTemplate(id: number, template: Partial<InsertFolderTemplate>): Promise<FolderTemplate | undefined>;
  deleteFolderTemplate(id: number): Promise<boolean>;

  // Checklist Templates
  getChecklistTemplates(): Promise<ChecklistTemplate[]>;
  getChecklistTemplate(id: number): Promise<ChecklistTemplate | undefined>;
  createChecklistTemplate(template: InsertChecklistTemplate): Promise<ChecklistTemplate>;
  updateChecklistTemplate(id: number, template: Partial<InsertChecklistTemplate>): Promise<ChecklistTemplate | undefined>;
  deleteChecklistTemplate(id: number): Promise<boolean>;
  
  // Checklist Instances
  getChecklistInstancesByProjectId(projectId: number): Promise<ChecklistInstance[]>;
  createChecklistInstance(instance: InsertChecklistInstance): Promise<ChecklistInstance>;
  updateChecklistInstance(id: number, instance: Partial<InsertChecklistInstance>): Promise<ChecklistInstance | undefined>;
  deleteChecklistInstance(id: number): Promise<boolean>;
  
  // Dashboard
  getDashboardStats(startDate?: Date, endDate?: Date): Promise<{
    totalClients: number;
    totalProjects: number;
    activeProjects: number;
    pendingTasks: number;
    totalHours: number;
    recentProjects: (Project & { client: Client })[];
    upcomingTasks: (Task & { project: Project })[];
  }>;
  getDashboardSummary(startDate?: Date, endDate?: Date): Promise<{
    stats: {
      totalClients: number;
      activeClients: number;
      totalProjects: number;
      activeProjects: number;
      pendingTasks: number;
      totalHours: number;
    };
    projectsByStatus: { status: string; count: number }[];
    overdueTasks: (Task & { project: Project })[];
    recentProjects: (Project & { client: Client })[];
    pendingTasksPreview: (Task & { project: Project })[];
    invoiceSummary: {
      totalCount: number;
      unpaidCount: number;
      unpaidTotal: number;
      paidCount: number;
    };
    unbilledHours: number;
  }>;
  
  // Search
  globalSearch(query: string): Promise<{
    clients: Client[];
    projects: (Project & { client: Client })[];
    associates: Associate[];
  }>;
  
  // Newsletter
  addNewsletterSubscriber(email: string): Promise<NewsletterSubscriber>;
  
  // Storage
  getUserStorageUsage(userId: string): Promise<number>;
  
  // Task Reminders
  getTaskReminders(taskId: number): Promise<TaskReminder[]>;
  createTaskReminder(reminder: InsertTaskReminder): Promise<TaskReminder>;
  updateTaskReminder(id: number, reminder: Partial<InsertTaskReminder>): Promise<TaskReminder | undefined>;
  deleteTaskReminder(id: number): Promise<boolean>;
  
  getOneTimeRecipients(): Promise<{ recipientName: string; recipientEmail: string | null; recipientAddress: string | null }[]>;
  findClientByName(name: string): Promise<Client | undefined>;
  linkInvoicesByRecipientName(recipientName: string, clientId: number): Promise<void>;

  // Invoices
  getInvoices(): Promise<(Invoice & { project: Project | null; client: Client | null; items: InvoiceItem[] })[]>;
  getInvoicesByProjectId(projectId: number): Promise<(Invoice & { items: InvoiceItem[] })[]>;
  getInvoicesByClientId(clientId: number): Promise<(Invoice & { project: Project | null; items: InvoiceItem[] })[]>;
  getInvoice(id: number): Promise<(Invoice & { project: Project | null; client: Client | null; items: InvoiceItem[] }) | undefined>;
  getInvoiceByNumber(invoiceNumber: string): Promise<Invoice | undefined>;
  createInvoice(invoice: InsertInvoice, items: InsertInvoiceItem[]): Promise<Invoice & { items: InvoiceItem[] }>;
  updateInvoice(id: number, invoice: Partial<InsertInvoice>, actor?: string): Promise<Invoice | undefined>;
  deleteInvoice(id: number): Promise<boolean>;
  replaceInvoiceItems(invoiceId: number, items: InsertInvoiceItem[]): Promise<InvoiceItem[]>;
  getNextInvoiceNumber(): Promise<string>;
  getInvoiceStats(): Promise<{ totalInvoiced: number; totalPaid: number; totalUnpaid: number; totalUnbilled: number }>;
  getUnbilledTimeEntries(): Promise<{ projectId: number; projectName: string; clientName: string; totalMinutes: number; estimatedAmount: number }[]>;
  getBilledItemIds(projectId: number): Promise<{ timeLogIds: number[]; timeEntryIds: number[] }>;
  repairOrphanedInvoiceItems(): Promise<number>;
  markTimeEntriesBilled(invoiceId: number, timeLogIds: number[], timeEntryIds: number[]): Promise<void>;
  clearTimeEntriesBilledByInvoice(invoiceId: number): Promise<void>;
  remarkTimeEntriesBilledFromInvoiceItems(invoiceId: number): Promise<void>;
  ensureInvoiceIdColumns(): Promise<void>;
  ensureAccountAuditLogsTable(): Promise<void>;
  migrateInvoiceIdToTimeEntries(): Promise<number>;
  
  // Daily Activity Logs
  getDailyActivityLogs(userId?: string): Promise<DailyActivityLog[]>;
  getDailyActivityLog(id: number): Promise<DailyActivityLog | undefined>;
  createDailyActivityLog(log: InsertDailyActivityLog): Promise<DailyActivityLog>;
  updateDailyActivityLog(id: number, log: Partial<InsertDailyActivityLog>): Promise<DailyActivityLog | undefined>;
  deleteDailyActivityLog(id: number): Promise<boolean>;
  
  // Client Portal Settings
  getClientPortalSettings(clientId: number): Promise<ClientPortalSettings | undefined>;
  upsertClientPortalSettings(settings: InsertClientPortalSettings): Promise<ClientPortalSettings>;
  
  // Project Milestones
  getMilestonesByProjectId(projectId: number): Promise<ProjectMilestone[]>;
  getClientVisibleMilestones(projectId: number): Promise<ProjectMilestone[]>;
  createMilestone(milestone: InsertProjectMilestone): Promise<ProjectMilestone>;
  updateMilestone(id: number, milestone: Partial<InsertProjectMilestone>): Promise<ProjectMilestone | undefined>;
  deleteMilestone(id: number): Promise<boolean>;
  
  // Document Requests
  getDocumentRequestsByProjectId(projectId: number): Promise<DocumentRequest[]>;
  getDocumentRequestsByClientId(clientId: number): Promise<(DocumentRequest & { project: Project })[]>;
  createDocumentRequest(request: InsertDocumentRequest): Promise<DocumentRequest>;
  updateDocumentRequest(id: number, request: Partial<InsertDocumentRequest>): Promise<DocumentRequest | undefined>;
  deleteDocumentRequest(id: number): Promise<boolean>;
  
  // Audit Logs
  createAuditLog(log: InsertAuditLog): Promise<AuditLog>;
  getAuditLogsByUserId(userId: string): Promise<AuditLog[]>;
  getAuditLogsByClientId(clientId: number): Promise<AuditLog[]>;
  getRecentActivityByClientId(clientId: number, limit?: number): Promise<AuditLog[]>;
  getAuditLogsByEntity(entityType: string, entityId: string): Promise<(AuditLog & { user?: { firstName: string | null; lastName: string | null } })[]>;
  
  // Date Range Queries for Activity Generation
  getTimeEntriesForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<TimeEntry[]>;
  getTimeLogsForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<TimeLog[]>;
  getNotesCreatedForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<Note[]>;
  getDocumentsProcessedForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<Document[]>;
  getTasksCompletedForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<Task[]>;
  getAuditLogsForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<AuditLog[]>;
  
  // Client Portal specific queries
  getClientVisibleProjects(clientId: number): Promise<(Project & { client: Client })[]>;
  getClientVisibleDocuments(projectId: number): Promise<Document[]>;
  getClientVisibleInvoices(clientId: number): Promise<(Invoice & { project: Project | null; items: InvoiceItem[] })[]>;
  getClientVisibleNotes(projectId: number): Promise<(Note & { user?: User })[]>;
  
  // Intake Applications
  getIntakeApplications(): Promise<IntakeApplication[]>;
  getIntakeApplication(id: number): Promise<IntakeApplication | undefined>;
  getIntakeApplicationByProjectId(projectId: number): Promise<IntakeApplication | undefined>;
  createIntakeApplication(application: InsertIntakeApplication): Promise<IntakeApplication>;
  updateIntakeApplication(id: number, application: Partial<InsertIntakeApplication>): Promise<IntakeApplication | undefined>;
  deleteIntakeApplication(id: number): Promise<boolean>;
  
  // Services (for proposals)
  getServices(): Promise<Service[]>;
  getService(id: number): Promise<Service | undefined>;
  getServicesByCategory(category: string): Promise<Service[]>;
  createService(service: InsertService): Promise<Service>;
  updateService(id: number, service: Partial<InsertService>): Promise<Service | undefined>;
  deleteService(id: number): Promise<boolean>;
  
  // Proposals (sales pipeline)
  getProposals(): Promise<(Proposal & { client?: Client; items: ProposalItem[] })[]>;
  getProposal(id: number): Promise<(Proposal & { client?: Client; items: ProposalItem[] }) | undefined>;
  createProposal(proposal: InsertProposal, items: InsertProposalItem[]): Promise<Proposal & { items: ProposalItem[] }>;
  updateProposal(id: number, proposal: Partial<InsertProposal>): Promise<Proposal | undefined>;
  deleteProposal(id: number): Promise<boolean>;
  getNextProposalNumber(): Promise<string>;
  
  // Proposal Items
  addProposalItem(item: InsertProposalItem): Promise<ProposalItem>;
  updateProposalItem(id: number, item: Partial<InsertProposalItem>): Promise<ProposalItem | undefined>;
  deleteProposalItem(id: number): Promise<boolean>;
  
  // Bookkeeping - Accounts
  getAccounts(): Promise<Account[]>;
  getAccount(id: number): Promise<Account | undefined>;
  getAccountByCode(code: string): Promise<Account | undefined>;
  createAccount(account: InsertAccount): Promise<Account>;
  updateAccount(id: number, account: Partial<InsertAccount>): Promise<Account | undefined>;
  deleteAccount(id: number): Promise<boolean>;

  // Bookkeeping - Vendors
  getVendors(): Promise<Vendor[]>;
  getVendor(id: number): Promise<Vendor | undefined>;
  getVendorBalances(): Promise<{ vendorId: number; balance: string }[]>;
  createVendor(vendor: InsertVendor): Promise<Vendor>;
  updateVendor(id: number, vendor: Partial<InsertVendor>): Promise<Vendor | undefined>;
  deleteVendor(id: number): Promise<boolean>;

  // Bookkeeping - Bank Accounts
  getBankAccounts(): Promise<BankAccount[]>;
  getBankAccount(id: number): Promise<BankAccount | undefined>;
  createBankAccount(bankAccount: InsertBankAccount): Promise<BankAccount>;
  updateBankAccount(id: number, bankAccount: Partial<InsertBankAccount>): Promise<BankAccount | undefined>;
  deleteBankAccount(id: number): Promise<boolean>;

  // Bookkeeping - Bank Transactions
  getBankTransactions(bankAccountId?: number): Promise<(BankTransaction & { vendor?: Vendor; account?: Account; linkedJournalEntryId?: number; linkedSource?: { type: string; id: number; billId?: number } })[]>;
  getBankTransaction(id: number): Promise<BankTransaction | undefined>;
  createBankTransaction(transaction: InsertBankTransaction): Promise<BankTransaction>;
  updateBankTransaction(id: number, transaction: Partial<InsertBankTransaction>): Promise<BankTransaction | undefined>;
  deleteBankTransaction(id: number): Promise<boolean>;

  // Bookkeeping - Expenses
  getExpenses(): Promise<(Expense & { vendor?: Vendor; account?: Account; bankAccount?: BankAccount; rebillableClient?: Client; rebillableProject?: Project; bill?: Bill })[]>;
  getExpense(id: number): Promise<Expense | undefined>;
  getRebillableExpenses(clientId?: number, projectId?: number): Promise<(Expense & { vendor?: Vendor })[]>;
  getUnrebilledExpenses(): Promise<(Expense & { vendor?: Vendor; rebillableClient?: Client; rebillableProject?: Project })[]>;
  createExpense(expense: InsertExpense): Promise<Expense>;
  updateExpense(id: number, expense: Partial<InsertExpense>): Promise<Expense | undefined>;
  deleteExpense(id: number): Promise<boolean>;
  markExpensesAsRebilled(expenseIds: number[], invoiceId: number): Promise<boolean>;
  resetExpensesForInvoice(invoiceId: number): Promise<boolean>;
  removeExpenseRebillable(id: number): Promise<Expense | undefined>;

  // Bookkeeping - Bills
  getBills(): Promise<(Bill & { vendor: Vendor; items: BillItem[]; paymentCount: number })[]>;
  getBill(id: number): Promise<(Bill & { vendor: Vendor; items: BillItem[]; payments: BillPaymentWithCredit[] }) | undefined>;
  createBill(bill: InsertBill, items: InsertBillItem[]): Promise<Bill & { items: BillItem[] }>;
  updateBill(id: number, bill: Partial<InsertBill>): Promise<Bill | undefined>;
  deleteBill(id: number): Promise<boolean>;
  getNextBillNumber(): Promise<string>;
  getUnrebilledBillItems(): Promise<(BillItem & { bill?: Bill; vendor?: Vendor; rebillableClient?: Client; rebillableProject?: Project })[]>;
  markBillItemsAsRebilled(billItemIds: number[], invoiceId: number): Promise<boolean>;
  resetBillItemsForInvoice(invoiceId: number): Promise<boolean>;
  removeBillItemRebillable(id: number): Promise<BillItem | undefined>;

  // Bookkeeping - Bill Payments
  getBillPayment(id: number): Promise<BillPayment | undefined>;
  createBillPayment(payment: InsertBillPayment): Promise<BillPayment>;
  updateBillPayment(id: number, payment: Partial<InsertBillPayment>): Promise<BillPayment | undefined>;
  deleteBillPayment(id: number): Promise<boolean>;

  // Bookkeeping - Bank Reconciliations
  getBankReconciliations(bankAccountId: number): Promise<BankReconciliation[]>;
  getBankReconciliation(id: number): Promise<BankReconciliation | undefined>;
  createBankReconciliation(reconciliation: InsertBankReconciliation): Promise<BankReconciliation>;
  updateBankReconciliation(id: number, reconciliation: Partial<InsertBankReconciliation>): Promise<BankReconciliation | undefined>;
  updateLatestCompletedBankReconciliation(id: number, changes: { statementDate: Date; statementEndingBalance: string; notes?: string | null }, userId: string): Promise<BankReconciliation | undefined>;
  undoLatestCompletedBankReconciliation(id: number, userId: string): Promise<boolean>;
  updateBankReconciliationActivityDate(id: number): Promise<BankReconciliation | undefined>;
  completeBankReconciliation(id: number, userId: string): Promise<BankReconciliation | undefined>;
  getTransactionsByReconciliationId(reconciliationId: number): Promise<BankTransaction[]>;

  // Customer Payments (Undeposited Funds)
  getPayments(): Promise<(Payment & { client: Client; invoice?: Invoice })[]>;
  getPayment(id: number): Promise<(Payment & { client: Client; invoice?: Invoice }) | undefined>;
  getUndepositedPayments(): Promise<(Payment & { client: Client; invoice?: Invoice })[]>;
  getPaymentsByClientId(clientId: number): Promise<(Payment & { invoice?: Invoice })[]>;
  getPaymentsByInvoiceId(invoiceId: number): Promise<Payment[]>;
  createPayment(payment: InsertPayment): Promise<Payment>;
  updatePayment(id: number, payment: Partial<InsertPayment>): Promise<Payment | undefined>;
  deletePayment(id: number): Promise<boolean>;
  getNextPaymentNumber(): Promise<string>;
  getUndepositedFundsTotal(): Promise<number>;

  // Deposits (Batch payments to bank account)
  getDeposits(): Promise<(Deposit & { bankAccount: BankAccount; payments: Payment[] })[]>;
  getDeposit(id: number): Promise<(Deposit & { bankAccount: BankAccount; payments: (Payment & { client: Client; invoice?: Invoice })[] }) | undefined>;
  // General Journal Entries
  getJournalEntries(): Promise<(JournalEntry & { reconciliationLocked: boolean; lines: (JournalEntryLine & { account: Account })[] })[]>;
  getJournalEntry(id: number): Promise<(JournalEntry & { reconciliationLocked: boolean; lines: (JournalEntryLine & { account: Account })[] }) | undefined>;
  createJournalEntry(entry: InsertJournalEntry, lines: InsertJournalEntryLine[]): Promise<JournalEntry & { lines: JournalEntryLine[] }>;
  updateJournalEntry(id: number, status: "posted" | "void", actor: string): Promise<JournalEntry | undefined>;
  deleteJournalEntry(id: number, actor: string): Promise<boolean>;
  getNextJournalEntryNumber(): Promise<string>;
}

export class DatabaseStorage implements IStorage {
  // Users
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async getAdminUsers(): Promise<User[]> {
    return await db.select().from(users).where(
      or(eq(users.role, "admin"), eq(users.role, "super_admin"))
    );
  }

  async createUser(userData: UpsertUser): Promise<User> {
    const [user] = await db.insert(users).values(userData).returning();
    return user;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          ...userData,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  async updateUserPassword(id: string, passwordHash: string): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async getAllUsers(): Promise<User[]> {
    return await db.select().from(users).orderBy(desc(users.createdAt));
  }

  // Clients
  async getClients(): Promise<Client[]> {
    return await db.select().from(clients).orderBy(desc(clients.createdAt));
  }

  async getClient(id: number): Promise<Client | undefined> {
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    return client;
  }

  async getOneTimeRecipients(): Promise<{ recipientName: string; recipientEmail: string | null; recipientAddress: string | null }[]> {
    const rows = await db
      .selectDistinctOn([invoices.recipientName], {
        recipientName: invoices.recipientName,
        recipientEmail: invoices.recipientEmail,
        recipientAddress: invoices.recipientAddress,
      })
      .from(invoices)
      .where(
        and(
          isNull(invoices.clientId),
          isNotNull(invoices.recipientName),
          sql`${invoices.status} IN ('draft', 'sent')`
        )
      );
    return rows.filter(r => r.recipientName !== null) as { recipientName: string; recipientEmail: string | null; recipientAddress: string | null }[];
  }

  async findClientByName(name: string): Promise<Client | undefined> {
    const [client] = await db.select().from(clients).where(eq(clients.name, name)).limit(1);
    return client;
  }

  async linkInvoicesByRecipientName(recipientName: string, clientId: number): Promise<void> {
    await db
      .update(invoices)
      .set({ clientId, updatedAt: new Date() })
      .where(
        and(
          isNull(invoices.clientId),
          eq(invoices.recipientName, recipientName)
        )
      );
  }

  async createClient(client: InsertClient): Promise<Client> {
    const [newClient] = await db.insert(clients).values(client).returning();
    return newClient;
  }

  async updateClient(id: number, client: Partial<InsertClient>): Promise<Client | undefined> {
    const [updated] = await db
      .update(clients)
      .set({ ...client, updatedAt: new Date() })
      .where(eq(clients.id, id))
      .returning();
    return updated;
  }

  async deleteClient(id: number): Promise<boolean> {
    const result = await db.delete(clients).where(eq(clients.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async getClientRelatedDataCounts(id: number): Promise<{ projects: number; documents: number; notes: number; tasks: number; timeLogs: number; timeEntries: number; invoices: number } | undefined> {
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    if (!client) return undefined;

    const [projectsCount] = await db.select({ count: count() }).from(projects).where(eq(projects.clientId, id));
    const [docsCount] = await db.select({ count: count() }).from(documents).where(
      sql`${documents.projectId} IN (SELECT id FROM projects WHERE client_id = ${id})`
    );
    const [notesCount] = await db.select({ count: count() }).from(notes).where(eq(notes.clientId, id));
    const [tasksCount] = await db.select({ count: count() }).from(tasks).where(
      sql`${tasks.projectId} IN (SELECT id FROM projects WHERE client_id = ${id})`
    );
    const [timeLogsCount] = await db.select({ count: count() }).from(timeLogs).where(
      sql`${timeLogs.projectId} IN (SELECT id FROM projects WHERE client_id = ${id})`
    );
    const [timeEntriesCount] = await db.select({ count: count() }).from(timeEntries).where(
      sql`${timeEntries.projectId} IN (SELECT id FROM projects WHERE client_id = ${id})`
    );
    const [invoicesCount] = await db.select({ count: count() }).from(invoices).where(eq(invoices.clientId, id));

    return {
      projects: projectsCount.count,
      documents: docsCount.count,
      notes: notesCount.count,
      tasks: tasksCount.count,
      timeLogs: timeLogsCount.count,
      timeEntries: timeEntriesCount.count,
      invoices: invoicesCount.count,
    };
  }

  async archiveClient(id: number): Promise<{ success: boolean; client?: Client; error?: string }> {
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    if (!client) {
      return { success: false, error: "Client not found" };
    }

    const counts = await this.getClientRelatedDataCounts(id);
    if (counts && (counts.projects > 0 || counts.documents > 0 || counts.notes > 0 || counts.tasks > 0 || counts.timeLogs > 0 || counts.timeEntries > 0 || counts.invoices > 0)) {
      return { success: false, error: "Cannot archive client with attached data. Delete all projects, documents, notes, tasks, time logs, and invoices first." };
    }

    const [updated] = await db
      .update(clients)
      .set({ status: "archived", updatedAt: new Date() })
      .where(eq(clients.id, id))
      .returning();
    return { success: true, client: updated };
  }

  async permanentlyDeleteClient(id: number): Promise<{ success: boolean; error?: string }> {
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    if (!client) {
      return { success: false, error: "Client not found" };
    }
    if (client.status !== "archived") {
      return { success: false, error: "Client must be archived before permanent deletion" };
    }

    await db.delete(clients).where(eq(clients.id, id));
    return { success: true };
  }

  // Projects
  async getProjects(): Promise<(Project & { client: Client })[]> {
    const result = await db
      .select()
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .orderBy(desc(projects.createdAt));
    
    return result.map(r => ({
      ...r.projects,
      client: r.clients!,
    }));
  }

  async getProjectsByClientId(clientId: number): Promise<(Project & { client: Client })[]> {
    const result = await db
      .select()
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .where(eq(projects.clientId, clientId))
      .orderBy(desc(projects.createdAt));
    
    return result.map(r => ({
      ...r.projects,
      client: r.clients!,
    }));
  }

  async getProject(id: number): Promise<(Project & { client: Client; tasks: Task[]; notes: (Note & { user?: User })[]; timeLogs: (TimeLog & { user?: User })[]; timeEntries: TimeEntry[] }) | undefined> {
    const [projectResult] = await db
      .select()
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .where(eq(projects.id, id));
    
    if (!projectResult) return undefined;

    const projectTasks = await db.select().from(tasks).where(eq(tasks.projectId, id)).orderBy(desc(tasks.createdAt));
    
    const notesResult = await db
      .select()
      .from(notes)
      .leftJoin(users, eq(notes.userId, users.id))
      .where(eq(notes.projectId, id))
      .orderBy(desc(notes.createdAt));
    
    const timeLogsResult = await db
      .select()
      .from(timeLogs)
      .leftJoin(users, eq(timeLogs.userId, users.id))
      .where(eq(timeLogs.projectId, id))
      .orderBy(desc(timeLogs.date), asc(timeLogs.startTime));
    const projectTimeLogs = timeLogsResult.map(r => ({
      ...r.time_logs,
      user: r.users || undefined,
    }));
    
    const projectTimeEntries = await db.select().from(timeEntries).where(eq(timeEntries.projectId, id)).orderBy(desc(timeEntries.date), asc(timeEntries.startTime));

    return {
      ...projectResult.projects,
      client: projectResult.clients!,
      tasks: projectTasks,
      notes: notesResult.map(r => ({
        ...r.notes,
        user: r.users || undefined,
      })),
      timeLogs: projectTimeLogs,
      timeEntries: projectTimeEntries,
    };
  }

  async createProject(project: InsertProject, defaultFoldersUserId?: string): Promise<Project & { defaultChecklistId?: number; defaultFolderCount?: number }> {
    return createPermitProject(db, project, defaultFoldersUserId);
  }

  async updateProject(id: number, project: Partial<InsertProject>): Promise<Project | undefined> {
    return updatePermitProject(db, id, project);
  }

  async deleteProject(id: number): Promise<boolean> {
    const result = await db.delete(projects).where(eq(projects.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async getProjectsByStatus(): Promise<{ status: string; count: number }[]> {
    const result = await db
      .select({
        status: projects.status,
        count: count(),
      })
      .from(projects)
      .groupBy(projects.status);
    
    return result.map(r => ({
      status: r.status,
      count: r.count,
    }));
  }

  async getProjectRelatedDataCounts(id: number): Promise<{ documents: number; notes: number; tasks: number; timeLogs: number; timeEntries: number } | undefined> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    if (!project) return undefined;

    const [docsCount] = await db.select({ count: count() }).from(documents).where(eq(documents.projectId, id));
    const [notesCount] = await db.select({ count: count() }).from(notes).where(eq(notes.projectId, id));
    const [tasksCount] = await db.select({ count: count() }).from(tasks).where(eq(tasks.projectId, id));
    const [timeLogsCount] = await db.select({ count: count() }).from(timeLogs).where(eq(timeLogs.projectId, id));
    const [timeEntriesCount] = await db.select({ count: count() }).from(timeEntries).where(eq(timeEntries.projectId, id));

    return {
      documents: docsCount.count,
      notes: notesCount.count,
      tasks: tasksCount.count,
      timeLogs: timeLogsCount.count,
      timeEntries: timeEntriesCount.count,
    };
  }

  async archiveProject(id: number): Promise<{ success: boolean; project?: Project; error?: string }> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    if (!project) {
      return { success: false, error: "Project not found" };
    }

    const counts = await this.getProjectRelatedDataCounts(id);
    if (counts && (counts.documents > 0 || counts.notes > 0 || counts.tasks > 0 || counts.timeLogs > 0 || counts.timeEntries > 0)) {
      return { success: false, error: "Cannot archive project with attached data" };
    }

    const [updated] = await db
      .update(projects)
      .set({ status: "archived", updatedAt: new Date() })
      .where(eq(projects.id, id))
      .returning();
    return { success: true, project: updated };
  }

  async permanentlyDeleteProject(id: number): Promise<{ success: boolean; error?: string }> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    if (!project) {
      return { success: false, error: "Project not found" };
    }
    if (project.status !== "archived") {
      return { success: false, error: "Project must be archived before permanent deletion" };
    }
    const result = await db.delete(projects).where(eq(projects.id, id));
    return { success: (result.rowCount ?? 0) > 0 };
  }

  // Tasks require a project. A nullable join can drop a root project when
  // Drizzle sees its first projected column (parentProjectId) is null.
  async getTasks(): Promise<(Task & { project: Project; assignee?: User })[]> {
    const result = await db
      .select()
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .leftJoin(users, eq(tasks.assigneeId, users.id))
      .orderBy(desc(tasks.createdAt));
    
    return result.map(r => ({
      ...r.tasks,
      project: r.projects!,
      assignee: r.users || undefined,
    }));
  }

  async getTasksByProjectId(projectId: number): Promise<Task[]> {
    return await db.select().from(tasks).where(eq(tasks.projectId, projectId)).orderBy(desc(tasks.createdAt));
  }

  async getTasksByAssociateId(associateId: number): Promise<(Task & { project: Project })[]> {
    const result = await db
      .select()
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .where(or(eq(tasks.relatedAssociateId, associateId), eq(tasks.associateId, associateId)))
      .orderBy(desc(tasks.createdAt));
    
    return result.map(r => ({
      ...r.tasks,
      project: r.projects!,
    }));
  }

  async getTask(id: number): Promise<Task | undefined> {
    const [task] = await db.select().from(tasks).where(eq(tasks.id, id));
    return task;
  }

  async createTask(task: InsertTask): Promise<Task> {
    const [newTask] = await db.insert(tasks).values(task).returning();
    return newTask;
  }

  async updateTask(id: number, task: Partial<InsertTask>): Promise<Task | undefined> {
    const updateData: any = { ...task, updatedAt: new Date() };
    if (task.status === "done" && !task.completedAt) {
      updateData.completedAt = new Date();
    }
    const [updated] = await db
      .update(tasks)
      .set(updateData)
      .where(eq(tasks.id, id))
      .returning();
    return updated;
  }

  async deleteTask(id: number): Promise<boolean> {
    await db.update(notes).set({ taskId: null }).where(eq(notes.taskId, id));
    const result = await db.delete(tasks).where(eq(tasks.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async getOverdueTasks(): Promise<(Task & { project: Project })[]> {
    const result = await db
      .select()
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .where(and(
        ne(tasks.status, "done"),
        ne(tasks.status, "cancelled"),
        isNotNull(tasks.dueDate),
        sql`DATE(${tasks.dueDate}) <= CURRENT_DATE`
      ))
      .orderBy(tasks.dueDate);
    
    return result.map(r => ({
      ...r.tasks,
      project: r.projects!,
    }));
  }

  // Notes
  async createNote(note: InsertNote): Promise<Note> {
    const [newNote] = await db.insert(notes).values(note).returning();
    return newNote;
  }

  async getNote(id: number): Promise<Note | undefined> {
    const [note] = await db.select().from(notes).where(eq(notes.id, id));
    return note;
  }

  async getNotesByProjectId(projectId: number): Promise<(Note & { user?: User })[]> {
    const result = await db
      .select()
      .from(notes)
      .leftJoin(users, eq(notes.userId, users.id))
      .where(eq(notes.projectId, projectId))
      .orderBy(desc(notes.createdAt));
    
    return result.map(r => ({
      ...r.notes,
      user: r.users || undefined,
    }));
  }

  async getOrphanedNotesByProjectId(projectId: number): Promise<(Note & { user?: User })[]> {
    const result = await db
      .select()
      .from(notes)
      .leftJoin(users, eq(notes.userId, users.id))
      .where(and(
        eq(notes.projectId, projectId),
        isNull(notes.taskId),
        isNull(notes.associateId),
        isNull(notes.clientId),
      ))
      .orderBy(desc(notes.createdAt));
    
    return result.map(r => ({
      ...r.notes,
      user: r.users || undefined,
    }));
  }

  async updateNote(id: number, note: Partial<InsertNote>): Promise<Note | undefined> {
    const [updatedNote] = await db
      .update(notes)
      .set({ ...note, updatedAt: new Date() })
      .where(eq(notes.id, id))
      .returning();
    return updatedNote;
  }

  async deleteNote(id: number): Promise<boolean> {
    const result = await db.delete(notes).where(eq(notes.id, id)).returning();
    return result.length > 0;
  }

  // Time Entries
  async getTimeEntries(): Promise<(TimeEntry & { task: Task; project: Project })[]> {
    const result = await db
      .select()
      .from(timeEntries)
      .leftJoin(tasks, eq(timeEntries.taskId, tasks.id))
      .leftJoin(projects, eq(timeEntries.projectId, projects.id))
      .orderBy(desc(timeEntries.date), asc(timeEntries.startTime));
    
    return result.map(r => ({
      ...r.time_entries,
      task: r.tasks!,
      project: r.projects!,
    }));
  }

  async getTimeEntriesByTaskId(taskId: number): Promise<TimeEntry[]> {
    return await db.select().from(timeEntries).where(eq(timeEntries.taskId, taskId)).orderBy(desc(timeEntries.date), asc(timeEntries.startTime));
  }

  async getTimeEntriesByProjectId(projectId: number): Promise<(TimeEntry & { task: Task })[]> {
    const result = await db
      .select()
      .from(timeEntries)
      .leftJoin(tasks, eq(timeEntries.taskId, tasks.id))
      .where(eq(timeEntries.projectId, projectId))
      .orderBy(desc(timeEntries.date), asc(timeEntries.startTime));
    
    return result.map(r => ({
      ...r.time_entries,
      task: r.tasks!,
    }));
  }

  async createTimeEntry(timeEntry: InsertTimeEntry): Promise<TimeEntry> {
    return db.transaction(async tx => {
      await checkWorkTime(tx, timeEntry.userId, timeEntry, undefined, true);
      const [saved] = await tx.insert(timeEntries).values(timeEntry).returning();
      return saved;
    });
  }

  async updateTimeEntry(id: number, timeEntry: Partial<InsertTimeEntry>): Promise<TimeEntry | undefined> {
    return db.transaction(async tx => {
      await checkWorkTime(tx, "", timeEntry, { source: "entry", id }, true);
      const [saved] = await tx.update(timeEntries).set(timeEntry).where(eq(timeEntries.id, id)).returning();
      return saved;
    });
  }

  async deleteTimeEntry(id: number): Promise<boolean> {
    const result = await db.delete(timeEntries).where(eq(timeEntries.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Time Logs (legacy)
  async getTimeLogs(): Promise<(TimeLog & { project: Project })[]> {
    const result = await db
      .select()
      .from(timeLogs)
      .leftJoin(projects, eq(timeLogs.projectId, projects.id))
      .orderBy(desc(timeLogs.date), asc(timeLogs.startTime));
    
    return result.map(r => ({
      ...r.time_logs,
      project: r.projects!,
    }));
  }

  async getTimeLogsByProjectId(projectId: number): Promise<TimeLog[]> {
    return await db.select().from(timeLogs).where(eq(timeLogs.projectId, projectId)).orderBy(desc(timeLogs.date), asc(timeLogs.startTime));
  }

  async createTimeLog(timeLog: InsertTimeLog): Promise<TimeLog> {
    return db.transaction(async tx => {
      await checkWorkTime(tx, timeLog.userId, timeLog, undefined, true);
      const [saved] = await tx.insert(timeLogs).values(timeLog).returning();
      return saved;
    });
  }

  async updateTimeLog(id: number, timeLog: Partial<InsertTimeLog>): Promise<TimeLog | undefined> {
    return db.transaction(async tx => {
      await checkWorkTime(tx, "", timeLog, { source: "log", id }, true);
      const [saved] = await tx.update(timeLogs).set(timeLog).where(eq(timeLogs.id, id)).returning();
      return saved;
    });
  }

  async deleteTimeLog(id: number): Promise<boolean> {
    const result = await db.delete(timeLogs).where(eq(timeLogs.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Associates
  async getAssociates(): Promise<Associate[]> {
    return await db.select().from(associates).orderBy(desc(associates.createdAt));
  }

  async getAssociate(id: number): Promise<Associate | undefined> {
    const [associate] = await db.select().from(associates).where(eq(associates.id, id));
    return associate;
  }

  async getAssociateWithRelations(id: number): Promise<(Associate & { projects: Project[]; tasks: (Task & { project?: Project })[] }) | undefined> {
    const [associate] = await db.select().from(associates).where(eq(associates.id, id));
    if (!associate) return undefined;

    const projectAssociateResults = await db
      .select()
      .from(projects)
      .where(or(eq(projects.municipalityId, id), inArray(projects.id,
        db.select({ id: projectAssociates.projectId }).from(projectAssociates).where(eq(projectAssociates.associateId, id)))));
    
    const associateTasksResult = await db
      .select()
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .where(or(eq(tasks.relatedAssociateId, id), eq(tasks.associateId, id)))
      .orderBy(desc(tasks.createdAt));

    return {
      ...associate,
      projects: projectAssociateResults,
      tasks: associateTasksResult.map(r => ({
        ...r.tasks,
        project: r.projects || undefined,
      })),
    };
  }

  async createAssociate(associate: InsertAssociate): Promise<Associate> {
    return createMunicipalAssociate(db, associate);
  }

  async updateAssociate(id: number, associate: Partial<InsertAssociate>): Promise<Associate | undefined> {
    return updateMunicipalAssociate(db, id, associate);
  }

  async deleteAssociate(id: number): Promise<boolean> {
    return db.transaction(async tx => {
      const [existing] = await tx.select().from(associates).where(eq(associates.id, id)).for("update");
      if (!existing) return false;
      const links = await associateLinks(tx, id);
      if (links.length) throw new MunicipalWorkflowError("Still linked to " + links.map(l => l.label).join(", "));
      await tx.delete(associates).where(eq(associates.id, id));
      return true;
    });
  }

  // Project Associates
  async getProjectAssociates(projectId: number): Promise<(ProjectAssociate & { associate: Associate })[]> {
    const result = await db
      .select()
      .from(projectAssociates)
      .leftJoin(associates, eq(projectAssociates.associateId, associates.id))
      .where(eq(projectAssociates.projectId, projectId));
    
    return result.map(r => ({
      ...r.project_associates,
      associate: r.associates!,
    }));
  }

  async addProjectAssociate(projectAssociate: InsertProjectAssociate): Promise<ProjectAssociate> {
    const [newPA] = await db.insert(projectAssociates).values(projectAssociate).returning();
    return newPA;
  }

  async removeProjectAssociate(projectId: number, associateId: number): Promise<boolean> {
    const result = await db.delete(projectAssociates).where(
      and(eq(projectAssociates.projectId, projectId), eq(projectAssociates.associateId, associateId))
    );
    return (result.rowCount ?? 0) > 0;
  }

  // Folders
  async getFoldersByProjectId(projectId: number): Promise<Folder[]> {
    return await db.select().from(folders).where(eq(folders.projectId, projectId)).orderBy(folders.name);
  }

  async getFoldersByAssociateId(associateId: number): Promise<Folder[]> {
    return await db.select().from(folders).where(eq(folders.associateId, associateId)).orderBy(folders.name);
  }

  async createFolder(folder: InsertFolder): Promise<Folder> {
    const [newFolder] = await db.insert(folders).values(folder).returning();
    return newFolder;
  }

  async updateFolder(id: number, folder: Partial<InsertFolder>): Promise<Folder | undefined> {
    const [updated] = await db
      .update(folders)
      .set({ ...folder, updatedAt: new Date() })
      .where(eq(folders.id, id))
      .returning();
    return updated;
  }

  async deleteFolder(id: number): Promise<boolean> {
    const result = await db.delete(folders).where(eq(folders.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Documents
  async getDocumentsByProjectId(projectId: number): Promise<Document[]> {
    return await db.select().from(documents).where(eq(documents.projectId, projectId)).orderBy(desc(documents.createdAt));
  }

  async getDocumentsByAssociateId(associateId: number): Promise<Document[]> {
    return await db.select().from(documents).where(eq(documents.associateId, associateId)).orderBy(desc(documents.createdAt));
  }

  async getDocumentsByFolderId(folderId: number): Promise<Document[]> {
    return await db.select().from(documents).where(eq(documents.folderId, folderId)).orderBy(desc(documents.createdAt));
  }

  async getDocument(id: number): Promise<Document | undefined> {
    const [document] = await db.select().from(documents).where(eq(documents.id, id));
    return document;
  }

  async getDocumentByStoragePath(storagePath: string): Promise<Document | undefined> {
    const [document] = await db.select().from(documents).where(eq(documents.storagePath, storagePath));
    return document;
  }

  async createDocument(document: InsertDocument): Promise<Document> {
    const [newDocument] = await db.insert(documents).values(document).returning();
    return newDocument;
  }

  async updateDocument(id: number, document: Partial<InsertDocument>): Promise<Document | undefined> {
    const [updated] = await db
      .update(documents)
      .set(document)
      .where(eq(documents.id, id))
      .returning();
    return updated;
  }

  async deleteDocument(id: number): Promise<boolean> {
    const result = await db.delete(documents).where(eq(documents.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Folder Templates
  async getFolderTemplates(entityType?: string): Promise<FolderTemplate[]> {
    if (entityType) {
      return await db.select().from(folderTemplates).where(eq(folderTemplates.entityType, entityType)).orderBy(folderTemplates.name);
    }
    return await db.select().from(folderTemplates).orderBy(folderTemplates.name);
  }

  async getFolderTemplate(id: number): Promise<FolderTemplate | undefined> {
    const [template] = await db.select().from(folderTemplates).where(eq(folderTemplates.id, id));
    return template;
  }

  async createFolderTemplate(template: InsertFolderTemplate): Promise<FolderTemplate> {
    const [newTemplate] = await db.insert(folderTemplates).values(template).returning();
    return newTemplate;
  }

  async updateFolderTemplate(id: number, template: Partial<InsertFolderTemplate>): Promise<FolderTemplate | undefined> {
    const [updated] = await db.update(folderTemplates).set({ ...template, updatedAt: new Date() }).where(eq(folderTemplates.id, id)).returning();
    return updated;
  }

  async deleteFolderTemplate(id: number): Promise<boolean> {
    const result = await db.delete(folderTemplates).where(eq(folderTemplates.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Checklist Templates
  async getChecklistTemplates(): Promise<ChecklistTemplate[]> {
    return await db.select().from(checklistTemplates).orderBy(desc(checklistTemplates.createdAt));
  }

  async getChecklistTemplate(id: number): Promise<ChecklistTemplate | undefined> {
    const [template] = await db.select().from(checklistTemplates).where(eq(checklistTemplates.id, id));
    return template;
  }

  async createChecklistTemplate(template: InsertChecklistTemplate): Promise<ChecklistTemplate> {
    return createPermitTemplate(db, template);
  }

  async updateChecklistTemplate(id: number, template: Partial<InsertChecklistTemplate>): Promise<ChecklistTemplate | undefined> {
    return updatePermitTemplate(db, id, template);
  }

  async deleteChecklistTemplate(id: number): Promise<boolean> {
    const result = await db.delete(checklistTemplates).where(eq(checklistTemplates.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Checklist Instances
  async getChecklistInstancesByProjectId(projectId: number): Promise<ChecklistInstance[]> {
    return await db.select().from(checklistInstances).where(eq(checklistInstances.projectId, projectId)).orderBy(desc(checklistInstances.createdAt));
  }

  async createChecklistInstance(instance: InsertChecklistInstance): Promise<ChecklistInstance> {
    const [newInstance] = await db.insert(checklistInstances).values(instance).returning();
    return newInstance;
  }

  async updateChecklistInstance(id: number, instance: Partial<InsertChecklistInstance>): Promise<ChecklistInstance | undefined> {
    const [updated] = await db
      .update(checklistInstances)
      .set({ ...instance, updatedAt: new Date() })
      .where(eq(checklistInstances.id, id))
      .returning();
    return updated;
  }

  async deleteChecklistInstance(id: number): Promise<boolean> {
    const result = await db.delete(checklistInstances).where(eq(checklistInstances.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Dashboard
  async getDashboardStats(startDate?: Date, endDate?: Date): Promise<{
    totalClients: number;
    totalProjects: number;
    activeProjects: number;
    pendingTasks: number;
    totalHours: number;
    recentProjects: (Project & { client: Client })[];
    upcomingTasks: (Task & { project: Project })[];
  }> {
    const [clientCount] = await db.select({ count: count() }).from(clients);
    const [projectCount] = await db.select({ count: count() }).from(projects);
    const [activeCount] = await db.select({ count: count() }).from(projects).where(eq(projects.status, "in_progress"));
    const [pendingCount] = await db.select({ count: count() }).from(tasks).where(eq(tasks.status, "todo"));

    // Calculate total hours from BOTH time_entries and time_logs tables with optional date filtering
    
    // Time entries (new system - stores minutes)
    let timeEntriesQuery = db
      .select({ totalMinutes: timeEntries.totalMinutes })
      .from(timeEntries);
    
    if (startDate && endDate) {
      timeEntriesQuery = timeEntriesQuery.where(and(
        sql`${timeEntries.date} >= ${startDate}`,
        sql`${timeEntries.date} <= ${endDate}`
      )) as typeof timeEntriesQuery;
    } else if (startDate) {
      timeEntriesQuery = timeEntriesQuery.where(sql`${timeEntries.date} >= ${startDate}`) as typeof timeEntriesQuery;
    } else if (endDate) {
      timeEntriesQuery = timeEntriesQuery.where(sql`${timeEntries.date} <= ${endDate}`) as typeof timeEntriesQuery;
    }
    
    const allTimeEntries = await timeEntriesQuery;
    const totalMinutesFromEntries = allTimeEntries.reduce((sum, te) => sum + (te.totalMinutes || 0), 0);
    
    // Time logs (legacy system - stores hours as string in totalHours column)
    let timeLogsQuery = db
      .select({ totalHours: timeLogs.totalHours })
      .from(timeLogs);
    
    if (startDate && endDate) {
      timeLogsQuery = timeLogsQuery.where(and(
        sql`${timeLogs.date} >= ${startDate}`,
        sql`${timeLogs.date} <= ${endDate}`
      )) as typeof timeLogsQuery;
    } else if (startDate) {
      timeLogsQuery = timeLogsQuery.where(sql`${timeLogs.date} >= ${startDate}`) as typeof timeLogsQuery;
    } else if (endDate) {
      timeLogsQuery = timeLogsQuery.where(sql`${timeLogs.date} <= ${endDate}`) as typeof timeLogsQuery;
    }
    
    const allTimeLogs = await timeLogsQuery;
    const totalHoursFromLogs = allTimeLogs.reduce((sum, tl) => sum + parseFloat(tl.totalHours || "0"), 0);
    
    // Combine: convert time_entries minutes to hours and add time_logs hours
    const totalHours = Math.round(((totalMinutesFromEntries / 60) + totalHoursFromLogs) * 10) / 10;

    const recentProjectsResult = await db
      .select()
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .orderBy(desc(projects.createdAt))
      .limit(5);

    const upcomingTasksResult = await db
      .select()
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .where(and(
        ne(tasks.status, "done"),
        ne(tasks.status, "cancelled"),
        sql`${tasks.dueDate} IS NOT NULL`
      ))
      .orderBy(tasks.dueDate)
      .limit(5);

    return {
      totalClients: clientCount.count,
      totalProjects: projectCount.count,
      activeProjects: activeCount.count,
      pendingTasks: pendingCount.count,
      totalHours,
      recentProjects: recentProjectsResult.map(r => ({
        ...r.projects,
        client: r.clients!,
      })),
      upcomingTasks: upcomingTasksResult.map(r => ({
        ...r.tasks,
        project: r.projects!,
      })),
    };
  }

  async getDashboardSummary(startDate?: Date, endDate?: Date): Promise<{
    stats: {
      totalClients: number;
      activeClients: number;
      totalProjects: number;
      activeProjects: number;
      pendingTasks: number;
      totalHours: number;
    };
    projectsByStatus: { status: string; count: number }[];
    overdueTasks: (Task & { project: Project })[];
    recentProjects: (Project & { client: Client })[];
    pendingTasksPreview: (Task & { project: Project })[];
    invoiceSummary: {
      totalCount: number;
      unpaidCount: number;
      unpaidTotal: number;
      paidCount: number;
    };
    unbilledHours: number;
  }> {
    const teDateFilter = startDate && endDate
      ? and(sql`${timeEntries.date} >= ${startDate}`, sql`${timeEntries.date} <= ${endDate}`)
      : startDate
        ? sql`${timeEntries.date} >= ${startDate}`
        : endDate
          ? sql`${timeEntries.date} <= ${endDate}`
          : undefined;
    const tlDateFilter = startDate && endDate
      ? and(sql`${timeLogs.date} >= ${startDate}`, sql`${timeLogs.date} <= ${endDate}`)
      : startDate
        ? sql`${timeLogs.date} >= ${startDate}`
        : endDate
          ? sql`${timeLogs.date} <= ${endDate}`
          : undefined;

    const [
      clientCounts,
      projectCounts,
      pendingCountRow,
      projectsByStatusResult,
      overdueResult,
      recentProjectsResult,
      pendingTasksResult,
      timeEntriesAgg,
      timeLogsAgg,
      invoiceStatusAgg,
      unbilledMinutesRow,
    ] = await Promise.all([
      db.select({
        total: count(),
        active: sql<number>`COUNT(*) FILTER (WHERE ${clients.status} = 'active')`,
      }).from(clients),
      db.select({
        total: count(),
        active: sql<number>`COUNT(*) FILTER (WHERE ${projects.status} = 'in_progress')`,
      }).from(projects),
      db.select({ count: count() }).from(tasks).where(eq(tasks.status, "todo")),
      db.select({ status: projects.status, count: count() }).from(projects).groupBy(projects.status),
      db.select().from(tasks).innerJoin(projects, eq(tasks.projectId, projects.id))
        .where(and(
          ne(tasks.status, "done"),
          ne(tasks.status, "cancelled"),
          isNotNull(tasks.dueDate),
          sql`DATE(${tasks.dueDate}) <= CURRENT_DATE`
        ))
        .orderBy(tasks.dueDate),
      db.select().from(projects).leftJoin(clients, eq(projects.clientId, clients.id))
        .orderBy(desc(projects.createdAt)).limit(5),
      db.select().from(tasks).innerJoin(projects, eq(tasks.projectId, projects.id))
        .where(ne(tasks.status, "done"))
        .orderBy(desc(tasks.createdAt)).limit(5),
      teDateFilter
        ? db.select({ total: sql<number>`COALESCE(SUM(${timeEntries.totalMinutes}), 0)` }).from(timeEntries).where(teDateFilter)
        : db.select({ total: sql<number>`COALESCE(SUM(${timeEntries.totalMinutes}), 0)` }).from(timeEntries),
      tlDateFilter
        ? db.select({ total: sql<number>`COALESCE(SUM(CAST(${timeLogs.totalHours} AS DOUBLE PRECISION)), 0)` }).from(timeLogs).where(tlDateFilter)
        : db.select({ total: sql<number>`COALESCE(SUM(CAST(${timeLogs.totalHours} AS DOUBLE PRECISION)), 0)` }).from(timeLogs),
      db.select({
        status: invoices.status,
        count: count(),
        total: sql<number>`COALESCE(SUM(CAST(${invoices.total} AS DOUBLE PRECISION)), 0)`,
      }).from(invoices).groupBy(invoices.status),
      db.select({
        total: sql<number>`COALESCE(SUM(${timeEntries.totalMinutes}), 0)`,
      }).from(timeEntries).where(sql`${timeEntries.id} NOT IN (
        SELECT ${invoiceItems.timeEntryId} FROM ${invoiceItems}
        INNER JOIN ${invoices} ON ${invoices.id} = ${invoiceItems.invoiceId}
        WHERE ${invoiceItems.timeEntryId} IS NOT NULL AND ${invoices.status} != 'cancelled'
      )`),
    ]);

    const totalMinutesFromEntries = Number(timeEntriesAgg[0]?.total ?? 0);
    const totalHoursFromLogs = Number(timeLogsAgg[0]?.total ?? 0);
    const totalHours = Math.round(((totalMinutesFromEntries / 60) + totalHoursFromLogs) * 10) / 10;

    let totalCount = 0;
    let unpaidCount = 0;
    let unpaidTotal = 0;
    let paidCount = 0;
    for (const row of invoiceStatusAgg) {
      const c = Number(row.count);
      const t = Number(row.total);
      if (row.status !== "cancelled") totalCount += c;
      if (row.status === "draft" || row.status === "sent") {
        unpaidCount += c;
        unpaidTotal += t;
      }
      if (row.status === "paid") paidCount += c;
    }

    const unbilledHours = Math.round((Number(unbilledMinutesRow[0]?.total ?? 0) / 60) * 10) / 10;

    return {
      stats: {
        totalClients: Number(clientCounts[0]?.total ?? 0),
        activeClients: Number(clientCounts[0]?.active ?? 0),
        totalProjects: Number(projectCounts[0]?.total ?? 0),
        activeProjects: Number(projectCounts[0]?.active ?? 0),
        pendingTasks: Number(pendingCountRow[0]?.count ?? 0),
        totalHours,
      },
      projectsByStatus: projectsByStatusResult.map(r => ({ status: r.status, count: Number(r.count) })),
      overdueTasks: overdueResult.map(r => ({ ...r.tasks, project: r.projects! })),
      recentProjects: recentProjectsResult.map(r => ({ ...r.projects, client: r.clients! })),
      pendingTasksPreview: pendingTasksResult.map(r => ({ ...r.tasks, project: r.projects! })),
      invoiceSummary: { totalCount, unpaidCount, unpaidTotal, paidCount },
      unbilledHours,
    };
  }

  // Search
  async globalSearch(query: string): Promise<{
    clients: Client[];
    projects: (Project & { client: Client })[];
    associates: Associate[];
  }> {
    const searchPattern = `%${query}%`;

    const matchingClients = await db
      .select()
      .from(clients)
      .where(or(
        ilike(clients.name, searchPattern),
        ilike(sql`concat_ws(' ', ${clients.address}, ${clients.city}, ${clients.state}, ${clients.zip})`, searchPattern.replace(/[,\s]+/g, " ")),
        ilike(clients.email, searchPattern),
        ilike(clients.phone, searchPattern),
        ilike(clients.company, searchPattern)
      ))
      .limit(10);

    const matchingProjects = await db
      .select()
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .where(or(
        ilike(projects.name, searchPattern),
        ilike(sql`concat_ws(' ', ${projects.address}, ${projects.city}, ${projects.state}, ${projects.zip})`, searchPattern.replace(/[,\s]+/g, " ")),
        ilike(projects.address, searchPattern),
        ilike(projects.internalCode, searchPattern),
        ilike(projects.municipality, searchPattern)
      ))
      .limit(10);

    const matchingAssociates = await db
      .select()
      .from(associates)
      .where(or(
        ilike(associates.name, searchPattern),
        ilike(associates.company, searchPattern),
        ilike(associates.email, searchPattern)
      ))
      .limit(10);

    return {
      clients: matchingClients,
      projects: matchingProjects.map(r => ({
        ...r.projects,
        client: r.clients!,
      })),
      associates: matchingAssociates,
    };
  }

  // Newsletter
  async addNewsletterSubscriber(email: string): Promise<NewsletterSubscriber> {
    const [subscriber] = await db.insert(newsletterSubscribers).values({ email }).returning();
    return subscriber;
  }

  // Storage
  async getUserStorageUsage(userId: string): Promise<number> {
    const result = await db
      .select({ total: sql<number>`COALESCE(SUM(${documents.fileSize}), 0)` })
      .from(documents)
      .where(eq(documents.uploadedByUserId, userId));
    // Ensure we return a number (PostgreSQL may return string for aggregates)
    const total = result[0]?.total;
    return typeof total === 'string' ? parseInt(total, 10) : (total ?? 0);
  }

  // Task Reminders
  async getTaskReminders(taskId: number): Promise<TaskReminder[]> {
    return await db.select().from(taskReminders).where(eq(taskReminders.taskId, taskId)).orderBy(desc(taskReminders.scheduledAt));
  }

  async getAllReminders(): Promise<(TaskReminder & { task: Task; project: Project })[]> {
    const result = await db
      .select()
      .from(taskReminders)
      .innerJoin(tasks, eq(taskReminders.taskId, tasks.id))
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .orderBy(desc(taskReminders.scheduledAt));
    return result.map(r => ({
      ...r.task_reminders,
      task: r.tasks,
      project: r.projects,
    }));
  }

  async createTaskReminder(reminder: InsertTaskReminder): Promise<TaskReminder> {
    const [newReminder] = await db.insert(taskReminders).values(reminder).returning();
    return newReminder;
  }

  async updateTaskReminder(id: number, reminder: Partial<InsertTaskReminder>): Promise<TaskReminder | undefined> {
    const [updated] = await db
      .update(taskReminders)
      .set(reminder)
      .where(eq(taskReminders.id, id))
      .returning();
    return updated;
  }

  async deleteTaskReminder(id: number): Promise<boolean> {
    const result = await db.delete(taskReminders).where(eq(taskReminders.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Invoices
  private async withSettlement<T extends Invoice>(rows:T[]):Promise<T[]> {
    const balances = await getInvoiceAmounts(db, rows.filter(row=>row.status==="sent"));
    return rows.map(row=>{
      const amount=balances.get(row.id);
      return amount ? {...row,status:displayedStatus(row.status,storedCents(row.total),amount.balanceCents)} : row;
    });
  }

  async getInvoices(): Promise<(Invoice & { project: Project | null; client: Client | null; items: InvoiceItem[] })[]> {
    const invoiceList = await db
      .select()
      .from(invoices)
      .leftJoin(projects, eq(invoices.projectId, projects.id))
      .leftJoin(clients, eq(invoices.clientId, clients.id))
      .orderBy(desc(invoices.createdAt));
    
    const result = await Promise.all(invoiceList.map(async (r) => {
      const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, r.invoices.id));
      return {
        ...r.invoices,
        project: r.projects || null,
        client: r.clients || null,
        items,
      };
    }));
    
    return this.withSettlement(result);
  }

  async getInvoicesByProjectId(projectId: number): Promise<(Invoice & { items: InvoiceItem[] })[]> {
    const invoiceList = await db
      .select()
      .from(invoices)
      .where(eq(invoices.projectId, projectId))
      .orderBy(desc(invoices.createdAt));
    
    const result = await Promise.all(invoiceList.map(async (inv) => {
      const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, inv.id));
      return {
        ...inv,
        items,
      };
    }));
    
    return this.withSettlement(result);
  }

  async getInvoicesByClientId(clientId: number): Promise<(Invoice & { project: Project | null; items: InvoiceItem[] })[]> {
    const invoiceList = await db
      .select()
      .from(invoices)
      .leftJoin(projects, eq(invoices.projectId, projects.id))
      .where(eq(invoices.clientId, clientId))
      .orderBy(desc(invoices.createdAt));
    
    const result = await Promise.all(invoiceList.map(async (r) => {
      const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, r.invoices.id));
      return {
        ...r.invoices,
        project: r.projects || null,
        items,
      };
    }));
    
    return this.withSettlement(result);
  }

  async getInvoice(id: number): Promise<(Invoice & { project: Project | null; client: Client | null; items: InvoiceItem[] }) | undefined> {
    const [result] = await db
      .select()
      .from(invoices)
      .leftJoin(projects, eq(invoices.projectId, projects.id))
      .leftJoin(clients, eq(invoices.clientId, clients.id))
      .where(eq(invoices.id, id));
    
    if (!result) return undefined;
    
    const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, id));
    
    return (await this.withSettlement([{
      ...result.invoices,
      project: result.projects || null,
      client: result.clients || null,
      items,
    }]))[0];
  }

  async createInvoice(invoice: InsertInvoice, items: InsertInvoiceItem[]): Promise<Invoice & { items: InvoiceItem[] }> {
    const [newInvoice] = await db.insert(invoices).values(invoice).returning();
    
    const createdItems: InvoiceItem[] = [];
    for (const item of items) {
      const [newItem] = await db.insert(invoiceItems).values({ ...item, invoiceId: newInvoice.id }).returning();
      createdItems.push(newItem);
    }
    
    return {
      ...newInvoice,
      items: createdItems,
    };
  }

  async getInvoiceByNumber(invoiceNumber: string): Promise<Invoice | undefined> {
    const [invoice] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.invoiceNumber, invoiceNumber))
      .limit(1);
    return invoice;
  }

  async updateInvoice(id: number, invoice: Partial<InsertInvoice>, actor?: string): Promise<Invoice | undefined> {
    return updateInvoiceAndPayment(db, id, invoice, actor);
  }

  async deleteInvoice(id: number): Promise<boolean> {
    return db.transaction(async (tx) => {
      const lockedInvoice=await lockInvoice(tx,id);
      if(!lockedInvoice)return false;
      const state=await invoiceSettlement(tx,id);
      if(state.customerCents||state.usedCents||state.cashPaidCents>storedCents(lockedInvoice.total))
        throw new BillingConflict("Preserve invoices with customer credit history.");
      const [application] = await tx.select({ id: clientRetainerApplications.id }).from(clientRetainerApplications)
        .where(eq(clientRetainerApplications.invoiceId, id)).limit(1);
      if (application) throw new BillingConflict("Invoices with retainer history must be kept. Reverse any applications, then cancel the invoice.");
      await this.clearTimeEntriesBilledByInvoice(id, tx);
      await this.resetExpensesForInvoice(id, tx);
      await this.resetBillItemsForInvoice(id, tx);
      const result = await tx.delete(invoices).where(eq(invoices.id, id));
      return (result.rowCount ?? 0) > 0;
    });
  }

  async replaceInvoiceItems(invoiceId: number, items: InsertInvoiceItem[]): Promise<InvoiceItem[]> {
    await db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
    if (items.length === 0) return [];
    const inserted = await db
      .insert(invoiceItems)
      .values(items.map(item => ({ ...item, invoiceId })))
      .returning();
    return inserted;
  }

  async getNextInvoiceNumber(): Promise<string> {
    const currentYear = new Date().getFullYear();
    const [lastInvoice] = await db
      .select({ invoiceNumber: invoices.invoiceNumber })
      .from(invoices)
      .where(sql`${invoices.invoiceNumber} LIKE ${`INV-${currentYear}-%`}`)
      .orderBy(desc(invoices.invoiceNumber))
      .limit(1);
    
    if (!lastInvoice) {
      return `INV-${currentYear}-0001`;
    }
    
    const lastNumber = parseInt(lastInvoice.invoiceNumber.split('-')[2] || '0');
    const nextNumber = (lastNumber + 1).toString().padStart(4, '0');
    return `INV-${currentYear}-${nextNumber}`;
  }

  async getInvoiceStats(): Promise<{ totalInvoiced: number; totalPaid: number; totalUnpaid: number; totalUnbilled: number }> {
    const allInvoices = await db
      .select({ id: invoices.id, total: invoices.total, status: invoices.status })
      .from(invoices)
      .where(ne(invoices.status, 'cancelled'));
    const amounts = await getInvoiceAmounts(db, allInvoices.filter((invoice) => invoice.status === "sent"));
    
    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalUnpaid = 0;
    
    for (const inv of allInvoices) {
      const amount = parseFloat(inv.total || '0');
      totalInvoiced += amount;
      if (inv.status === 'paid') {
        totalPaid += amount;
      } else if (inv.status === 'sent') {
        const due = (amounts.get(inv.id)?.balanceCents ?? 0) / 100;
        totalUnpaid += due;
        totalPaid += amount - due;
      }
    }
    
    // Calculate unbilled time entries
    const billedTimeEntryIds = await db
      .select({ timeEntryId: invoiceItems.timeEntryId })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .where(and(
        ne(invoices.status, 'cancelled'),
        sql`${invoiceItems.timeEntryId} IS NOT NULL`
      ));
    
    const billedIds = billedTimeEntryIds.map(b => b.timeEntryId).filter(id => id !== null) as number[];
    
    let unbilledEntries;
    if (billedIds.length > 0) {
      unbilledEntries = await db
        .select({ totalMinutes: timeEntries.totalMinutes, projectId: timeEntries.projectId })
        .from(timeEntries)
        .innerJoin(projects, eq(timeEntries.projectId, projects.id))
        .innerJoin(clients, eq(projects.clientId, clients.id))
        .where(and(
          eq(timeEntries.isBillable, true),
          sql`${timeEntries.id} NOT IN (${sql.raw(billedIds.join(','))})`
        ));
    } else {
      unbilledEntries = await db
        .select({ totalMinutes: timeEntries.totalMinutes, projectId: timeEntries.projectId })
        .from(timeEntries)
        .where(eq(timeEntries.isBillable, true));
    }
    
    // Estimate unbilled at default rate of $75/hour
    const defaultHourlyRate = 75;
    let totalUnbilled = 0;
    for (const entry of unbilledEntries) {
      const hours = (entry.totalMinutes || 0) / 60;
      totalUnbilled += hours * defaultHourlyRate;
    }
    
    return { totalInvoiced, totalPaid, totalUnpaid, totalUnbilled };
  }

  async getUnbilledTimeEntries(): Promise<{ projectId: number; projectName: string; clientName: string; totalMinutes: number; estimatedAmount: number }[]> {
    const billedTimeEntryIds = await db
      .select({ timeEntryId: invoiceItems.timeEntryId })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .where(and(
        ne(invoices.status, 'cancelled'),
        sql`${invoiceItems.timeEntryId} IS NOT NULL`
      ));
    
    const billedIds = billedTimeEntryIds.map(b => b.timeEntryId).filter(id => id !== null) as number[];
    
    let unbilledQuery;
    if (billedIds.length > 0) {
      unbilledQuery = await db
        .select({
          projectId: projects.id,
          projectName: projects.name,
          clientName: clients.name,
          totalMinutes: sql<number>`SUM(${timeEntries.totalMinutes})`.as('total_minutes'),
        })
        .from(timeEntries)
        .innerJoin(projects, eq(timeEntries.projectId, projects.id))
        .innerJoin(clients, eq(projects.clientId, clients.id))
        .where(and(
          eq(timeEntries.isBillable, true),
          sql`${timeEntries.id} NOT IN (${sql.raw(billedIds.join(','))})`
        ))
        .groupBy(projects.id, projects.name, clients.name);
    } else {
      unbilledQuery = await db
        .select({
          projectId: projects.id,
          projectName: projects.name,
          clientName: clients.name,
          totalMinutes: sql<number>`SUM(${timeEntries.totalMinutes})`.as('total_minutes'),
        })
        .from(timeEntries)
        .innerJoin(projects, eq(timeEntries.projectId, projects.id))
        .innerJoin(clients, eq(projects.clientId, clients.id))
        .where(eq(timeEntries.isBillable, true))
        .groupBy(projects.id, projects.name, clients.name);
    }
    
    const defaultHourlyRate = 75;
    return unbilledQuery.map(row => ({
      projectId: row.projectId,
      projectName: row.projectName,
      clientName: row.clientName,
      totalMinutes: Number(row.totalMinutes) || 0,
      estimatedAmount: ((Number(row.totalMinutes) || 0) / 60) * defaultHourlyRate,
    }));
  }

  async getBilledItemIds(projectId: number): Promise<{ timeLogIds: number[]; timeEntryIds: number[] }> {
    const projectInvoices = await db
      .select({ id: invoices.id })
      .from(invoices)
      .where(and(
        eq(invoices.projectId, projectId),
        ne(invoices.status, 'cancelled')
      ));

    const timeLogIdSet = new Set<number>();
    const timeEntryIdSet = new Set<number>();

    if (projectInvoices.length > 0) {
      const invoiceIds = projectInvoices.map(i => i.id);
      const items = await db
        .select({ timeLogId: invoiceItems.timeLogId, timeEntryId: invoiceItems.timeEntryId })
        .from(invoiceItems)
        .where(inArray(invoiceItems.invoiceId, invoiceIds));

      for (const item of items) {
        if (item.timeLogId !== null) timeLogIdSet.add(item.timeLogId);
        if (item.timeEntryId !== null) timeEntryIdSet.add(item.timeEntryId);
      }
    }

    const directlyLinkedLogs = await db
      .select({ id: timeLogs.id })
      .from(timeLogs)
      .innerJoin(invoices, eq(timeLogs.invoiceId, invoices.id))
      .where(and(
        eq(timeLogs.projectId, projectId),
        isNotNull(timeLogs.invoiceId),
        ne(invoices.status, 'cancelled')
      ));
    for (const log of directlyLinkedLogs) {
      timeLogIdSet.add(log.id);
    }

    const directlyLinkedEntries = await db
      .select({ id: timeEntries.id })
      .from(timeEntries)
      .innerJoin(invoices, eq(timeEntries.invoiceId, invoices.id))
      .where(and(
        eq(timeEntries.projectId, projectId),
        isNotNull(timeEntries.invoiceId),
        ne(invoices.status, 'cancelled')
      ));
    for (const entry of directlyLinkedEntries) {
      timeEntryIdSet.add(entry.id);
    }

    return { timeLogIds: [...timeLogIdSet], timeEntryIds: [...timeEntryIdSet] };
  }

  async repairOrphanedInvoiceItems(): Promise<number> {
    const orphanedItems = await db
      .select({
        id: invoiceItems.id,
        description: invoiceItems.description,
        invoiceId: invoiceItems.invoiceId,
      })
      .from(invoiceItems)
      .where(
        and(
          isNull(invoiceItems.timeLogId),
          isNull(invoiceItems.timeEntryId)
        )
      );

    if (orphanedItems.length === 0) return 0;

    let repaired = 0;

    const alreadyLinkedLogIds = await db
      .select({ timeLogId: invoiceItems.timeLogId })
      .from(invoiceItems)
      .where(isNotNull(invoiceItems.timeLogId));
    const usedLogIds = new Set(alreadyLinkedLogIds.map(r => r.timeLogId));

    const alreadyLinkedEntryIds = await db
      .select({ timeEntryId: invoiceItems.timeEntryId })
      .from(invoiceItems)
      .where(isNotNull(invoiceItems.timeEntryId));
    const usedEntryIds = new Set(alreadyLinkedEntryIds.map(r => r.timeEntryId));

    for (const item of orphanedItems) {
      const match = item.description.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*-\s*(.+)$/);
      if (!match) continue;

      const [, month, day, year, descText] = match;
      const descTrimmed = descText.trim();

      const invoice = await db
        .select({ projectId: invoices.projectId })
        .from(invoices)
        .where(eq(invoices.id, item.invoiceId))
        .limit(1);

      if (invoice.length === 0 || !invoice[0].projectId) continue;
      const projectId = invoice[0].projectId;

      const dateStart = new Date(parseInt(year), parseInt(month) - 1, parseInt(day), 0, 0, 0);
      const dateEnd = new Date(parseInt(year), parseInt(month) - 1, parseInt(day), 23, 59, 59);

      const matchingLogs = await db
        .select({ id: timeLogs.id })
        .from(timeLogs)
        .where(
          and(
            eq(timeLogs.projectId, projectId),
            eq(timeLogs.taskDescription, descTrimmed),
            gte(timeLogs.date, dateStart),
            lte(timeLogs.date, dateEnd)
          )
        );

      const unusedLog = matchingLogs.find(l => !usedLogIds.has(l.id));
      if (unusedLog) {
        await db
          .update(invoiceItems)
          .set({ timeLogId: unusedLog.id, isCustom: false })
          .where(eq(invoiceItems.id, item.id));
        usedLogIds.add(unusedLog.id);
        repaired++;
        continue;
      }

      const matchingEntries = await db
        .select({ id: timeEntries.id })
        .from(timeEntries)
        .where(
          and(
            eq(timeEntries.projectId, projectId),
            or(
              eq(timeEntries.notes, descTrimmed),
              and(
                isNull(timeEntries.notes),
                sql`${descTrimmed} = 'Task work'`
              )
            ),
            gte(timeEntries.date, dateStart),
            lte(timeEntries.date, dateEnd)
          )
        );

      const unusedEntry = matchingEntries.find(e => !usedEntryIds.has(e.id));
      if (unusedEntry) {
        await db
          .update(invoiceItems)
          .set({ timeEntryId: unusedEntry.id, isCustom: false })
          .where(eq(invoiceItems.id, item.id));
        usedEntryIds.add(unusedEntry.id);
        repaired++;
      }
    }

    return repaired;
  }

  async markTimeEntriesBilled(invoiceId: number, timeLogIds: number[], timeEntryIds: number[]): Promise<void> {
    if (timeLogIds.length > 0) {
      await db
        .update(timeLogs)
        .set({ invoiceId })
        .where(inArray(timeLogs.id, timeLogIds));
    }
    if (timeEntryIds.length > 0) {
      await db
        .update(timeEntries)
        .set({ invoiceId })
        .where(inArray(timeEntries.id, timeEntryIds));
    }
  }

  async clearTimeEntriesBilledByInvoice(invoiceId: number, writer: Pick<typeof db, "update"> = db): Promise<void> {
    await writer
      .update(timeLogs)
      .set({ invoiceId: null })
      .where(eq(timeLogs.invoiceId, invoiceId));
    await writer
      .update(timeEntries)
      .set({ invoiceId: null })
      .where(eq(timeEntries.invoiceId, invoiceId));
  }

  async remarkTimeEntriesBilledFromInvoiceItems(invoiceId: number): Promise<void> {
    const items = await db
      .select({ timeLogId: invoiceItems.timeLogId, timeEntryId: invoiceItems.timeEntryId })
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId));

    const logIds = items.filter(i => i.timeLogId !== null).map(i => i.timeLogId as number);
    const entryIds = items.filter(i => i.timeEntryId !== null).map(i => i.timeEntryId as number);

    if (logIds.length > 0 || entryIds.length > 0) {
      await this.markTimeEntriesBilled(invoiceId, logIds, entryIds);
    }
  }

  async ensureAccountAuditLogsTable(): Promise<void> {
    await db.execute(sql`
      DO $$ BEGIN
        CREATE TYPE account_audit_action AS ENUM (
          'role_change','client_link_change','account_deleted','account_restored'
        );
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;

      CREATE TABLE IF NOT EXISTS account_audit_logs (
        id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
        actor_user_id varchar,
        actor_email varchar(255),
        target_user_id varchar,
        target_email varchar(255),
        action account_audit_action NOT NULL,
        before_role varchar(32),
        after_role varchar(32),
        before_client_id integer,
        after_client_id integer,
        reason text,
        metadata jsonb,
        created_at timestamp DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_account_audit_target ON account_audit_logs(target_user_id);
      CREATE INDEX IF NOT EXISTS idx_account_audit_created ON account_audit_logs(created_at);
    `);
  }

  async ensureInvoiceIdColumns(): Promise<void> {
    await db.execute(sql`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'time_entries' AND column_name = 'invoice_id'
        ) THEN
          ALTER TABLE time_entries ADD COLUMN invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'time_logs' AND column_name = 'invoice_id'
        ) THEN
          ALTER TABLE time_logs ADD COLUMN invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL;
        END IF;
      END
      $$;
    `);
  }

  async migrateInvoiceIdToTimeEntries(): Promise<number> {
    let migrated = 0;

    const nonCancelledInvoices = await db
      .select({ id: invoices.id, projectId: invoices.projectId })
      .from(invoices)
      .where(ne(invoices.status, 'cancelled'));

    for (const inv of nonCancelledInvoices) {
      if (!inv.projectId) continue;

      const items = await db
        .select({
          id: invoiceItems.id,
          timeLogId: invoiceItems.timeLogId,
          timeEntryId: invoiceItems.timeEntryId,
          description: invoiceItems.description,
          isCustom: invoiceItems.isCustom,
        })
        .from(invoiceItems)
        .where(eq(invoiceItems.invoiceId, inv.id));

      for (const item of items) {
        if (item.timeLogId) {
          const existing = await db.select({ invoiceId: timeLogs.invoiceId }).from(timeLogs).where(eq(timeLogs.id, item.timeLogId)).limit(1);
          if (existing.length > 0 && existing[0].invoiceId === null) {
            await db.update(timeLogs).set({ invoiceId: inv.id }).where(eq(timeLogs.id, item.timeLogId));
            migrated++;
          }
        } else if (item.timeEntryId) {
          const existing = await db.select({ invoiceId: timeEntries.invoiceId }).from(timeEntries).where(eq(timeEntries.id, item.timeEntryId)).limit(1);
          if (existing.length > 0 && existing[0].invoiceId === null) {
            await db.update(timeEntries).set({ invoiceId: inv.id }).where(eq(timeEntries.id, item.timeEntryId));
            migrated++;
          }
        } else if (item.isCustom) {
          const match = item.description.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\s*-\s*(.+)$/);
          if (!match) continue;

          const [, month, day, year, descText] = match;
          const descTrimmed = descText.trim();
          const dateStart = new Date(parseInt(year), parseInt(month) - 1, parseInt(day), 0, 0, 0);
          const dateEnd = new Date(parseInt(year), parseInt(month) - 1, parseInt(day), 23, 59, 59);

          const matchingLogs = await db
            .select({ id: timeLogs.id, invoiceId: timeLogs.invoiceId })
            .from(timeLogs)
            .where(
              and(
                eq(timeLogs.projectId, inv.projectId),
                eq(timeLogs.taskDescription, descTrimmed),
                gte(timeLogs.date, dateStart),
                lte(timeLogs.date, dateEnd),
                isNull(timeLogs.invoiceId)
              )
            );

          if (matchingLogs.length > 0) {
            await db.update(timeLogs).set({ invoiceId: inv.id }).where(eq(timeLogs.id, matchingLogs[0].id));
            migrated++;
            continue;
          }

          const matchingEntries = await db
            .select({ id: timeEntries.id, invoiceId: timeEntries.invoiceId })
            .from(timeEntries)
            .where(
              and(
                eq(timeEntries.projectId, inv.projectId),
                or(
                  eq(timeEntries.notes, descTrimmed),
                  and(
                    isNull(timeEntries.notes),
                    sql`${descTrimmed} = 'Task work'`
                  )
                ),
                gte(timeEntries.date, dateStart),
                lte(timeEntries.date, dateEnd),
                isNull(timeEntries.invoiceId)
              )
            );

          if (matchingEntries.length > 0) {
            await db.update(timeEntries).set({ invoiceId: inv.id }).where(eq(timeEntries.id, matchingEntries[0].id));
            migrated++;
          }
        }
      }
    }

    return migrated;
  }

  // Daily Activity Logs
  async getDailyActivityLogs(userId?: string): Promise<DailyActivityLog[]> {
    if (userId) {
      return await db
        .select()
        .from(dailyActivityLogs)
        .where(eq(dailyActivityLogs.userId, userId))
        .orderBy(desc(dailyActivityLogs.date));
    }
    return await db
      .select()
      .from(dailyActivityLogs)
      .orderBy(desc(dailyActivityLogs.date));
  }

  async getDailyActivityLog(id: number): Promise<DailyActivityLog | undefined> {
    const [log] = await db.select().from(dailyActivityLogs).where(eq(dailyActivityLogs.id, id));
    return log;
  }

  async createDailyActivityLog(log: InsertDailyActivityLog): Promise<DailyActivityLog> {
    const [newLog] = await db.insert(dailyActivityLogs).values(log).returning();
    return newLog;
  }

  async updateDailyActivityLog(id: number, log: Partial<InsertDailyActivityLog>): Promise<DailyActivityLog | undefined> {
    const [updated] = await db
      .update(dailyActivityLogs)
      .set({ ...log, updatedAt: new Date() })
      .where(eq(dailyActivityLogs.id, id))
      .returning();
    return updated;
  }

  async deleteDailyActivityLog(id: number): Promise<boolean> {
    const result = await db.delete(dailyActivityLogs).where(eq(dailyActivityLogs.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Client Portal Settings
  async getClientPortalSettings(clientId: number): Promise<ClientPortalSettings | undefined> {
    const [settings] = await db
      .select()
      .from(clientPortalSettings)
      .where(eq(clientPortalSettings.clientId, clientId));
    return settings;
  }

  async upsertClientPortalSettings(settings: InsertClientPortalSettings): Promise<ClientPortalSettings> {
    const [result] = await db
      .insert(clientPortalSettings)
      .values(settings)
      .onConflictDoUpdate({
        target: clientPortalSettings.clientId,
        set: {
          ...settings,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result;
  }

  // Project Milestones
  async getMilestonesByProjectId(projectId: number): Promise<ProjectMilestone[]> {
    return await db
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.projectId, projectId))
      .orderBy(projectMilestones.orderIndex);
  }

  async getClientVisibleMilestones(projectId: number): Promise<ProjectMilestone[]> {
    return await db
      .select()
      .from(projectMilestones)
      .where(and(
        eq(projectMilestones.projectId, projectId),
        eq(projectMilestones.isVisibleToClient, true)
      ))
      .orderBy(projectMilestones.orderIndex);
  }

  async createMilestone(milestone: InsertProjectMilestone): Promise<ProjectMilestone> {
    const [newMilestone] = await db.insert(projectMilestones).values(milestone).returning();
    return newMilestone;
  }

  async updateMilestone(id: number, milestone: Partial<InsertProjectMilestone>): Promise<ProjectMilestone | undefined> {
    const updateData: any = { ...milestone, updatedAt: new Date() };
    if (milestone.isCompleted && !milestone.completedAt) {
      updateData.completedAt = new Date();
    }
    const [updated] = await db
      .update(projectMilestones)
      .set(updateData)
      .where(eq(projectMilestones.id, id))
      .returning();
    return updated;
  }

  async deleteMilestone(id: number): Promise<boolean> {
    const result = await db.delete(projectMilestones).where(eq(projectMilestones.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Document Requests
  async getDocumentRequestsByProjectId(projectId: number): Promise<DocumentRequest[]> {
    return await db
      .select()
      .from(documentRequests)
      .where(eq(documentRequests.projectId, projectId))
      .orderBy(desc(documentRequests.createdAt));
  }

  async getDocumentRequestsByClientId(clientId: number): Promise<(DocumentRequest & { project: Project })[]> {
    const result = await db
      .select()
      .from(documentRequests)
      .leftJoin(projects, eq(documentRequests.projectId, projects.id))
      .where(eq(documentRequests.clientId, clientId))
      .orderBy(desc(documentRequests.createdAt));
    
    return result.map(r => ({
      ...r.document_requests,
      project: r.projects!,
    }));
  }

  async createDocumentRequest(request: InsertDocumentRequest): Promise<DocumentRequest> {
    const [newRequest] = await db.insert(documentRequests).values(request).returning();
    return newRequest;
  }

  async updateDocumentRequest(id: number, request: Partial<InsertDocumentRequest>): Promise<DocumentRequest | undefined> {
    const [updated] = await db
      .update(documentRequests)
      .set({ ...request, updatedAt: new Date() })
      .where(eq(documentRequests.id, id))
      .returning();
    return updated;
  }

  async deleteDocumentRequest(id: number): Promise<boolean> {
    const result = await db.delete(documentRequests).where(eq(documentRequests.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Audit Logs
  async createAuditLog(log: InsertAuditLog): Promise<AuditLog> {
    const [newLog] = await db.insert(auditLogs).values(log).returning();
    return newLog;
  }

  async getAuditLogsByUserId(userId: string): Promise<AuditLog[]> {
    return await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, userId))
      .orderBy(desc(auditLogs.createdAt));
  }

  async getAuditLogsByClientId(clientId: number): Promise<AuditLog[]> {
    return await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.clientId, clientId))
      .orderBy(desc(auditLogs.createdAt));
  }

  async getRecentActivityByClientId(clientId: number, limit: number = 20): Promise<AuditLog[]> {
    return await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.clientId, clientId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
  }

  async getAuditLogsByEntity(entityType: string, entityId: string): Promise<(AuditLog & { user?: { firstName: string | null; lastName: string | null } })[]> {
    const result = await db
      .select()
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(and(eq(auditLogs.entityType, entityType), eq(auditLogs.entityId, entityId)))
      .orderBy(desc(auditLogs.createdAt));

    return result.map(r => ({
      ...r.audit_logs,
      user: r.users ? { firstName: r.users.firstName, lastName: r.users.lastName } : undefined,
    }));
  }

  // Client Portal specific queries
  async getClientVisibleProjects(clientId: number): Promise<(Project & { client: Client })[]> {
    const result = await db
      .select()
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .where(and(
        eq(projects.clientId, clientId),
        eq(projects.isVisibleToClient, true)
      ))
      .orderBy(desc(projects.createdAt));
    
    return result.map(r => ({
      ...r.projects,
      client: r.clients!,
    }));
  }

  async getClientVisibleDocuments(projectId: number): Promise<Document[]> {
    return await db
      .select()
      .from(documents)
      .where(and(
        eq(documents.projectId, projectId),
        eq(documents.isVisibleToClient, true)
      ))
      .orderBy(desc(documents.createdAt));
  }

  async getClientVisibleInvoices(clientId: number): Promise<(Invoice & { project: Project | null; items: InvoiceItem[] })[]> {
    const invoiceList = await db
      .select()
      .from(invoices)
      .leftJoin(projects, eq(invoices.projectId, projects.id))
      .where(and(
        eq(invoices.clientId, clientId),
        eq(invoices.isVisibleToClient, true)
      ))
      .orderBy(desc(invoices.createdAt));
    
    const result = await Promise.all(invoiceList.map(async (r) => {
      const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, r.invoices.id));
      return {
        ...r.invoices,
        project: r.projects || null,
        items,
      };
    }));
    
    return result;
  }

  async getClientVisibleNotes(projectId: number): Promise<(Note & { user?: User })[]> {
    const result = await db
      .select()
      .from(notes)
      .leftJoin(users, eq(notes.userId, users.id))
      .where(and(
        eq(notes.projectId, projectId),
        eq(notes.isVisibleToClient, true)
      ))
      .orderBy(desc(notes.createdAt));
    
    return result.map(r => ({
      ...r.notes,
      user: r.users || undefined,
    }));
  }

  // Date Range Queries for Activity Generation
  async getTimeEntriesForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<TimeEntry[]> {
    return await db
      .select()
      .from(timeEntries)
      .where(and(
        userId === undefined ? undefined : eq(timeEntries.userId, userId),
        gte(timeEntries.date, startDate),
        lte(timeEntries.date, endDate)
      ))
      .orderBy(desc(timeEntries.date));
  }

  async getTimeLogsForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<TimeLog[]> {
    return await db
      .select()
      .from(timeLogs)
      .where(and(
        userId === undefined ? undefined : eq(timeLogs.userId, userId),
        gte(timeLogs.date, startDate),
        lte(timeLogs.date, endDate)
      ))
      .orderBy(desc(timeLogs.date));
  }

  async getNotesCreatedForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<Note[]> {
    return await db
      .select()
      .from(notes)
      .where(and(
        userId === undefined ? undefined : eq(notes.userId, userId),
        gte(notes.createdAt, startDate),
        lte(notes.createdAt, endDate)
      ))
      .orderBy(desc(notes.createdAt));
  }

  async getDocumentsProcessedForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<Document[]> {
    return await db
      .select()
      .from(documents)
      .where(and(
        userId === undefined ? undefined : eq(documents.uploadedByUserId, userId),
        gte(documents.createdAt, startDate),
        lte(documents.createdAt, endDate)
      ))
      .orderBy(desc(documents.createdAt));
  }

  async getTasksCompletedForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<Task[]> {
    return await db
      .select()
      .from(tasks)
      .where(and(
        userId === undefined ? undefined : eq(tasks.assigneeId, userId),
        isNotNull(tasks.completedAt),
        gte(tasks.completedAt, startDate),
        lte(tasks.completedAt, endDate)
      ))
      .orderBy(desc(tasks.completedAt));
  }

  async getAuditLogsForDateRange(userId: string | undefined, startDate: Date, endDate: Date): Promise<AuditLog[]> {
    return await db
      .select()
      .from(auditLogs)
      .where(and(
        userId === undefined ? undefined : eq(auditLogs.userId, userId),
        gte(auditLogs.createdAt, startDate),
        lte(auditLogs.createdAt, endDate)
      ))
      .orderBy(desc(auditLogs.createdAt));
  }

  // Intake Applications
  async getIntakeApplications(): Promise<IntakeApplication[]> {
    return await db.select().from(intakeApplications).orderBy(desc(intakeApplications.createdAt));
  }

  async getIntakeApplication(id: number): Promise<IntakeApplication | undefined> {
    const [application] = await db.select().from(intakeApplications).where(eq(intakeApplications.id, id));
    return application;
  }

  async getIntakeApplicationByProjectId(projectId: number): Promise<IntakeApplication | undefined> {
    const [application] = await db.select().from(intakeApplications).where(eq(intakeApplications.linkedProjectId, projectId));
    return application;
  }

  async createIntakeApplication(application: InsertIntakeApplication): Promise<IntakeApplication> {
    const [newApplication] = await db.insert(intakeApplications).values(application).returning();
    return newApplication;
  }

  async updateIntakeApplication(id: number, application: Partial<InsertIntakeApplication>): Promise<IntakeApplication | undefined> {
    const [updated] = await db
      .update(intakeApplications)
      .set({ ...application, updatedAt: new Date() })
      .where(eq(intakeApplications.id, id))
      .returning();
    return updated;
  }

  async deleteIntakeApplication(id: number): Promise<boolean> {
    const result = await db.delete(intakeApplications).where(eq(intakeApplications.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Sales Contacts (pipeline leads)
  async getSalesContacts(): Promise<SalesContact[]> {
    return await db.select().from(salesContacts).orderBy(desc(salesContacts.createdAt));
  }

  async getSalesContactsByStage(stage: string): Promise<SalesContact[]> {
    return await db.select().from(salesContacts).where(eq(salesContacts.stage, stage as any)).orderBy(desc(salesContacts.createdAt));
  }

  async getSalesContact(id: number): Promise<SalesContact | undefined> {
    const [contact] = await db.select().from(salesContacts).where(eq(salesContacts.id, id));
    return contact;
  }

  async createSalesContact(contact: InsertSalesContact): Promise<SalesContact> {
    const [newContact] = await db.insert(salesContacts).values(contact).returning();
    return newContact;
  }

  async updateSalesContact(id: number, contact: Partial<InsertSalesContact>): Promise<SalesContact | undefined> {
    const [updated] = await db
      .update(salesContacts)
      .set({ ...contact, updatedAt: new Date() })
      .where(eq(salesContacts.id, id))
      .returning();
    return updated;
  }

  async deleteSalesContact(id: number): Promise<boolean> {
    const result = await db.delete(salesContacts).where(eq(salesContacts.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Services (for proposals)
  async getServices(): Promise<Service[]> {
    return await db.select().from(services).orderBy(services.category, services.sortOrder, services.name);
  }

  async getService(id: number): Promise<Service | undefined> {
    const [service] = await db.select().from(services).where(eq(services.id, id));
    return service;
  }

  async getServicesByCategory(category: string): Promise<Service[]> {
    return await db.select().from(services).where(eq(services.category, category as any)).orderBy(services.sortOrder, services.name);
  }

  async createService(service: InsertService): Promise<Service> {
    const [newService] = await db.insert(services).values(service).returning();
    return newService;
  }

  async updateService(id: number, service: Partial<InsertService>): Promise<Service | undefined> {
    const [updated] = await db
      .update(services)
      .set({ ...service, updatedAt: new Date() })
      .where(eq(services.id, id))
      .returning();
    return updated;
  }

  async deleteService(id: number): Promise<boolean> {
    const result = await db.delete(services).where(eq(services.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Proposals (sales pipeline)
  async getProposals(): Promise<(Proposal & { client?: Client; items: ProposalItem[] })[]> {
    const allProposals = await db
      .select()
      .from(proposals)
      .leftJoin(clients, eq(proposals.clientId, clients.id))
      .orderBy(desc(proposals.createdAt));
    
    const result = [];
    for (const row of allProposals) {
      const items = await db.select().from(proposalItems).where(eq(proposalItems.proposalId, row.proposals.id)).orderBy(proposalItems.sortOrder);
      result.push({
        ...row.proposals,
        client: row.clients || undefined,
        items,
      });
    }
    return result;
  }

  async getProposal(id: number): Promise<(Proposal & { client?: Client; items: ProposalItem[] }) | undefined> {
    const [row] = await db
      .select()
      .from(proposals)
      .leftJoin(clients, eq(proposals.clientId, clients.id))
      .where(eq(proposals.id, id));
    
    if (!row) return undefined;

    const items = await db.select().from(proposalItems).where(eq(proposalItems.proposalId, id)).orderBy(proposalItems.sortOrder);
    
    return {
      ...row.proposals,
      client: row.clients || undefined,
      items,
    };
  }

  async createProposal(proposal: InsertProposal, items: InsertProposalItem[]): Promise<Proposal & { items: ProposalItem[] }> {
    const [newProposal] = await db.insert(proposals).values(proposal).returning();
    
    const createdItems: ProposalItem[] = [];
    for (const item of items) {
      const [newItem] = await db.insert(proposalItems).values({ ...item, proposalId: newProposal.id }).returning();
      createdItems.push(newItem);
    }
    
    return { ...newProposal, items: createdItems };
  }

  async updateProposal(id: number, proposal: Partial<InsertProposal>): Promise<Proposal | undefined> {
    const [updated] = await db
      .update(proposals)
      .set({ ...proposal, updatedAt: new Date() })
      .where(eq(proposals.id, id))
      .returning();
    return updated;
  }

  async deleteProposal(id: number): Promise<boolean> {
    const result = await db.delete(proposals).where(eq(proposals.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async getNextProposalNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const [result] = await db
      .select({ count: count() })
      .from(proposals)
      .where(sql`EXTRACT(YEAR FROM ${proposals.createdAt}) = ${year}`);
    
    const nextNum = (result?.count || 0) + 1;
    return `PROP-${year}-${String(nextNum).padStart(4, '0')}`;
  }

  // Proposal Items
  async addProposalItem(item: InsertProposalItem): Promise<ProposalItem> {
    const [newItem] = await db.insert(proposalItems).values(item).returning();
    return newItem;
  }

  async updateProposalItem(id: number, item: Partial<InsertProposalItem>): Promise<ProposalItem | undefined> {
    const [updated] = await db
      .update(proposalItems)
      .set(item)
      .where(eq(proposalItems.id, id))
      .returning();
    return updated;
  }

  async deleteProposalItem(id: number): Promise<boolean> {
    const result = await db.delete(proposalItems).where(eq(proposalItems.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Bookkeeping - Accounts
  async getAccounts(): Promise<Account[]> {
    return await db.select().from(accounts).orderBy(accounts.accountType, accounts.code);
  }

  async getAccount(id: number): Promise<Account | undefined> {
    const [account] = await db.select().from(accounts).where(eq(accounts.id, id));
    return account;
  }

  async getAccountByCode(code: string): Promise<Account | undefined> {
    const [account] = await db.select().from(accounts).where(eq(accounts.code, code));
    return account;
  }

  async createAccount(account: InsertAccount): Promise<Account> {
    const [newAccount] = await db.insert(accounts).values(account).returning();
    return newAccount;
  }

  async updateAccount(id: number, account: Partial<InsertAccount>): Promise<Account | undefined> {
    const [updated] = await db
      .update(accounts)
      .set({ ...account, updatedAt: new Date() })
      .where(eq(accounts.id, id))
      .returning();
    return updated;
  }

  async deleteAccount(id: number): Promise<boolean> {
    const result = await db.delete(accounts).where(eq(accounts.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Bookkeeping - Vendors
  async getVendors(): Promise<Vendor[]> {
    return await db.select().from(vendors).orderBy(vendors.name);
  }

  async getVendor(id: number): Promise<Vendor | undefined> {
    const [vendor] = await db.select().from(vendors).where(eq(vendors.id, id));
    return vendor;
  }

  async getVendorBalances(): Promise<{ vendorId: number; balance: string }[]> {
    const result = await db
      .select({
        vendorId: bills.vendorId,
        balance: sql<string>`COALESCE(SUM(CAST(${bills.amountDue} AS DECIMAL(12,2))), 0)::text`,
      })
      .from(bills)
      .where(
        sql`${bills.status} NOT IN ('paid', 'void')`
      )
      .groupBy(bills.vendorId);
    
    return result;
  }

  async createVendor(vendor: InsertVendor): Promise<Vendor> {
    const [newVendor] = await db.insert(vendors).values(vendor).returning();
    return newVendor;
  }

  async updateVendor(id: number, vendor: Partial<InsertVendor>): Promise<Vendor | undefined> {
    const [updated] = await db
      .update(vendors)
      .set({ ...vendor, updatedAt: new Date() })
      .where(eq(vendors.id, id))
      .returning();
    return updated;
  }

  async deleteVendor(id: number): Promise<boolean> {
    const result = await db.delete(vendors).where(eq(vendors.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Bookkeeping - Bank Accounts
  async getBankAccounts(): Promise<BankAccount[]> {
    return await db.select().from(bankAccounts).orderBy(bankAccounts.name);
  }

  async getBankAccount(id: number): Promise<BankAccount | undefined> {
    const [bankAccount] = await db.select().from(bankAccounts).where(eq(bankAccounts.id, id));
    return bankAccount;
  }

  async createBankAccount(bankAccount: InsertBankAccount): Promise<BankAccount> {
    const [newBankAccount] = await db.insert(bankAccounts).values(bankAccount).returning();
    return newBankAccount;
  }

  async updateBankAccount(id: number, bankAccount: Partial<InsertBankAccount>): Promise<BankAccount | undefined> {
    const [updated] = await db
      .update(bankAccounts)
      .set({ ...bankAccount, updatedAt: new Date() })
      .where(eq(bankAccounts.id, id))
      .returning();
    return updated;
  }

  async deleteBankAccount(id: number): Promise<boolean> {
    return db.transaction(async tx => {
      const [bank] = await tx.select({ id: bankAccounts.id }).from(bankAccounts).where(eq(bankAccounts.id, id)).for("update");
      if (!bank) return false;
      const [journal] = await tx.select({ id: bankTransactions.id }).from(bankTransactions).where(and(
        eq(bankTransactions.bankAccountId, id), isNotNull(bankTransactions.journalEntryLineId),
      )).limit(1);
      if (journal) throw new JournalBankConflict("This bank account has journal transactions. Manage the journal entries before deleting the account.");
      await tx.delete(bankAccounts).where(eq(bankAccounts.id, id));
      return true;
    });
  }

  // Bookkeeping - Bank Transactions
  async getBankTransactions(bankAccountId?: number) {
    let query = db
      .select()
      .from(bankTransactions)
      .leftJoin(vendors, eq(bankTransactions.vendorId, vendors.id))
      .leftJoin(accounts, eq(bankTransactions.accountId, accounts.id))
      .leftJoin(journalEntryLines, eq(bankTransactions.journalEntryLineId, journalEntryLines.id))
      .orderBy(desc(bankTransactions.transactionDate));
    
    if (bankAccountId) {
      query = query.where(eq(bankTransactions.bankAccountId, bankAccountId)) as typeof query;
    }
    
    const result = await query;
    const txIds = result.map(r => r.bank_transactions.id);

    const expenseLinks = txIds.length > 0
      ? await db.select({ bankTransactionId: expenses.bankTransactionId, id: expenses.id, billId: expenses.billId })
          .from(expenses)
          .where(inArray(expenses.bankTransactionId, txIds))
      : [];

    const billPaymentLinks = txIds.length > 0
      ? await db.select({ bankTransactionId: billPayments.bankTransactionId, id: billPayments.id, billId: billPayments.billId })
          .from(billPayments)
          .where(inArray(billPayments.bankTransactionId, txIds))
      : [];

    const depositLinks = txIds.length > 0
      ? await db.select({ bankTransactionId: deposits.bankTransactionId, id: deposits.id })
          .from(deposits)
          .where(inArray(deposits.bankTransactionId, txIds))
      : [];

    const depositIds = depositLinks.filter(d => d.bankTransactionId).map(d => d.id);
    const depositPaymentLinks = depositIds.length > 0
      ? await db.select({ depositId: payments.depositId, invoiceId: payments.invoiceId })
          .from(payments)
          .where(inArray(payments.depositId, depositIds))
      : [];

    const depositInvoiceMap = new Map<number, number | null>();
    for (const dp of depositPaymentLinks) {
      if (dp.depositId) {
        if (!depositInvoiceMap.has(dp.depositId)) {
          depositInvoiceMap.set(dp.depositId, dp.invoiceId);
        } else if (depositInvoiceMap.get(dp.depositId) !== dp.invoiceId) {
          depositInvoiceMap.set(dp.depositId, null);
        }
      }
    }

    const sourceMap = new Map<number, { type: string; id: number; billId?: number }>();
    for (const e of expenseLinks) {
      if (e.bankTransactionId) {
        sourceMap.set(e.bankTransactionId, {
          type: e.billId ? "bill" : "expense",
          id: e.billId || e.id,
          billId: e.billId || undefined,
        });
      }
    }
    for (const bp of billPaymentLinks) {
      if (bp.bankTransactionId && !sourceMap.has(bp.bankTransactionId)) {
        sourceMap.set(bp.bankTransactionId, {
          type: "bill",
          id: bp.billId,
        });
      }
    }
    for (const d of depositLinks) {
      if (d.bankTransactionId && !sourceMap.has(d.bankTransactionId)) {
        const singleInvoiceId = depositInvoiceMap.get(d.id);
        if (singleInvoiceId) {
          sourceMap.set(d.bankTransactionId, {
            type: "invoice",
            id: singleInvoiceId,
          });
        } else {
          sourceMap.set(d.bankTransactionId, {
            type: "deposit",
            id: d.id,
          });
        }
      }
    }

    return result.map(r => ({
      ...r.bank_transactions,
      vendor: r.vendors || undefined,
      account: r.accounts || undefined,
      linkedJournalEntryId: r.journal_entry_lines?.journalEntryId,
      linkedSource: sourceMap.get(r.bank_transactions.id),
    }));
  }

  async getBankTransaction(id: number): Promise<BankTransaction | undefined> {
    const [transaction] = await db.select().from(bankTransactions).where(eq(bankTransactions.id, id));
    return transaction;
  }

  async createBankTransaction(transaction: InsertBankTransaction): Promise<BankTransaction> {
    const [newTransaction] = await db.insert(bankTransactions).values(transaction).returning();
    return newTransaction;
  }

  async updateBankTransaction(id: number, transaction: Partial<InsertBankTransaction>): Promise<BankTransaction | undefined> {
    const [updated] = await db
      .update(bankTransactions)
      .set({ ...transaction, updatedAt: new Date() })
      .where(eq(bankTransactions.id, id))
      .returning();
    return updated;
  }

  async deleteBankTransaction(id: number): Promise<boolean> {
    const result = await db.delete(bankTransactions).where(eq(bankTransactions.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Bookkeeping - Expenses
  async getExpenses(): Promise<(Expense & { vendor?: Vendor; account?: Account; bankAccount?: BankAccount; rebillableClient?: Client; rebillableProject?: Project; bill?: Bill })[]> {
    const result = await db
      .select()
      .from(expenses)
      .leftJoin(vendors, eq(expenses.vendorId, vendors.id))
      .leftJoin(accounts, eq(expenses.accountId, accounts.id))
      .leftJoin(bankAccounts, eq(expenses.bankAccountId, bankAccounts.id))
      .leftJoin(clients, eq(expenses.rebillableClientId, clients.id))
      .leftJoin(projects, eq(expenses.rebillableProjectId, projects.id))
      .leftJoin(bills, eq(expenses.billId, bills.id))
      .orderBy(desc(expenses.expenseDate));
    
    return result.map(r => ({
      ...r.expenses,
      vendor: r.vendors || undefined,
      account: r.accounts || undefined,
      bankAccount: r.bank_accounts || undefined,
      rebillableClient: r.clients || undefined,
      rebillableProject: r.projects || undefined,
      bill: r.bills || undefined,
    }));
  }

  async getExpense(id: number): Promise<Expense | undefined> {
    const [expense] = await db.select().from(expenses).where(eq(expenses.id, id));
    return expense;
  }

  async getRebillableExpenses(clientId?: number, projectId?: number): Promise<(Expense & { vendor?: Vendor })[]> {
    let conditions = [eq(expenses.isRebillable, true)];
    
    if (clientId) {
      conditions.push(eq(expenses.rebillableClientId, clientId));
    }
    if (projectId) {
      conditions.push(eq(expenses.rebillableProjectId, projectId));
    }
    
    const result = await db
      .select()
      .from(expenses)
      .leftJoin(vendors, eq(expenses.vendorId, vendors.id))
      .where(and(...conditions))
      .orderBy(desc(expenses.expenseDate));
    
    return result.map(r => ({
      ...r.expenses,
      vendor: r.vendors || undefined,
    }));
  }

  async getUnrebilledExpenses(): Promise<(Expense & { vendor?: Vendor; rebillableClient?: Client; rebillableProject?: Project })[]> {
    const result = await db
      .select()
      .from(expenses)
      .leftJoin(vendors, eq(expenses.vendorId, vendors.id))
      .leftJoin(clients, eq(expenses.rebillableClientId, clients.id))
      .leftJoin(projects, eq(expenses.rebillableProjectId, projects.id))
      .where(and(
        eq(expenses.isRebillable, true),
        isNull(expenses.rebilledInvoiceId)
      ))
      .orderBy(desc(expenses.expenseDate));
    
    return result.map(r => ({
      ...r.expenses,
      vendor: r.vendors || undefined,
      rebillableClient: r.clients || undefined,
      rebillableProject: r.projects || undefined,
    }));
  }

  async createExpense(expense: InsertExpense): Promise<Expense> {
    const [newExpense] = await db.insert(expenses).values(expense).returning();
    return newExpense;
  }

  async updateExpense(id: number, expense: Partial<InsertExpense>): Promise<Expense | undefined> {
    const [updated] = await db
      .update(expenses)
      .set({ ...expense, updatedAt: new Date() })
      .where(eq(expenses.id, id))
      .returning();
    return updated;
  }

  async deleteExpense(id: number): Promise<boolean> {
    const result = await db.delete(expenses).where(eq(expenses.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async markExpensesAsRebilled(expenseIds: number[], invoiceId: number): Promise<boolean> {
    if (expenseIds.length === 0) return true;
    
    const result = await db
      .update(expenses)
      .set({ isRebilled: true, rebilledInvoiceId: invoiceId, rebilledAt: new Date(), updatedAt: new Date() })
      .where(inArray(expenses.id, expenseIds));
    
    return (result.rowCount ?? 0) > 0;
  }

  async resetExpensesForInvoice(invoiceId: number, writer: Pick<typeof db, "update"> = db): Promise<boolean> {
    const result = await writer
      .update(expenses)
      .set({ isRebilled: false, rebilledInvoiceId: null, rebilledAt: null, updatedAt: new Date() })
      .where(eq(expenses.rebilledInvoiceId, invoiceId));
    return (result.rowCount ?? 0) >= 0;
  }

  async removeExpenseRebillable(id: number): Promise<Expense | undefined> {
    const [updated] = await db
      .update(expenses)
      .set({
        isRebillable: false,
        rebillableClientId: null,
        rebillableProjectId: null,
        markupPercent: null,
        updatedAt: new Date(),
      })
      .where(eq(expenses.id, id))
      .returning();
    return updated;
  }

  // Bookkeeping - Bills
  private async getBillPaymentsWithCredit(billId: number): Promise<BillPaymentWithCredit[]> {
    const payments = await db.select({ payment: billPayments, vendorCreditAmount: vendorCredits.amount })
      .from(billPayments)
      .leftJoin(vendorCredits, eq(vendorCredits.sourceBillPaymentId, billPayments.id))
      .where(eq(billPayments.billId, billId))
      .orderBy(desc(billPayments.paymentDate));
    return payments.map(({ payment, vendorCreditAmount }) => ({ ...payment, vendorCreditAmount }));
  }

  async getBills() {
    const [billList, paymentCounts] = await Promise.all([
      db.select().from(bills).leftJoin(vendors, eq(bills.vendorId, vendors.id)).orderBy(desc(bills.createdAt)),
      db.select({ billId: billPayments.billId, count: count() }).from(billPayments).groupBy(billPayments.billId),
    ]);
    const paymentsByBill = new Map(paymentCounts.map(row => [row.billId, row.count]));
    
    const result = await Promise.all(billList.map(async (r) => {
      const items = await db.select().from(billItems).where(eq(billItems.billId, r.bills.id));
      return {
        ...r.bills,
        vendor: r.vendors!,
        items,
        paymentCount: paymentsByBill.get(r.bills.id) ?? 0,
      };
    }));
    
    return result;
  }

  async getBill(id: number) {
    const [result] = await db
      .select()
      .from(bills)
      .leftJoin(vendors, eq(bills.vendorId, vendors.id))
      .where(eq(bills.id, id));
    
    if (!result) return undefined;
    
    const items = await db.select().from(billItems).where(eq(billItems.billId, id));
    const payments = await this.getBillPaymentsWithCredit(id);
    
    return {
      ...result.bills,
      vendor: result.vendors!,
      items,
      payments,
    };
  }

  async createBill(bill: InsertBill, items: InsertBillItem[]): Promise<Bill & { items: BillItem[] }> {
    const [newBill] = await db.insert(bills).values(bill).returning();
    
    const createdItems: BillItem[] = [];
    for (const item of items) {
      const [newItem] = await db.insert(billItems).values({ ...item, billId: newBill.id }).returning();
      createdItems.push(newItem);
    }
    
    return { ...newBill, items: createdItems };
  }

  async updateBill(id: number, input: Partial<InsertBill>): Promise<Bill | undefined> {
    const bill: Partial<typeof bills.$inferInsert> = input;
    return db.transaction(async tx => {
      const [existing] = await tx.select().from(bills).where(eq(bills.id, id)).for("update");
      if (!existing) return undefined;
      if (
        (bill.vendorId !== undefined && bill.vendorId !== existing.vendorId) ||
        (bill.total !== undefined && Number(bill.total) !== Number(existing.total)) ||
        (bill.amountPaid !== undefined && Number(bill.amountPaid) !== Number(existing.amountPaid)) ||
        (bill.amountDue !== undefined && Number(bill.amountDue) !== Number(existing.amountDue)) ||
        (bill.status !== undefined && bill.status !== existing.status)
      ) {
        const [overpayment] = await tx.select({ id: vendorCredits.id }).from(billPayments)
          .innerJoin(vendorCredits, eq(vendorCredits.sourceBillPaymentId, billPayments.id))
          .where(eq(billPayments.billId, id)).limit(1);
        if (overpayment) throw new VendorCreditError("Reverse the overpayment before changing the bill vendor or balance");
      }
      const credited = Number(existing.amountCredited || "0");
      const values: Partial<typeof bills.$inferInsert> = { ...bill, updatedAt: new Date() };
      if (credited > 0) {
        const total = Number(bill.total ?? existing.total), paid = Number(bill.amountPaid ?? existing.amountPaid ?? "0");
        const due = Math.round((total - paid - credited) * 100) / 100;
        if (due < 0 || (bill.vendorId && bill.vendorId !== existing.vendorId) || bill.status === "void" || bill.status === "draft") throw new Error("Reverse vendor credits before changing this bill");
        values.amountDue = due.toFixed(2);
        values.status = due === 0 ? "paid" : "partial";
      }
      const [updated] = await tx.update(bills).set(values).where(eq(bills.id, id)).returning();
      return updated;
    });
  }

  async deleteBill(id: number): Promise<boolean> {
    const result = await db.delete(bills).where(eq(bills.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async getNextBillNumber(): Promise<string> {
    const currentYear = new Date().getFullYear();
    const [lastBill] = await db
      .select({ billNumber: bills.billNumber })
      .from(bills)
      .where(sql`${bills.billNumber} LIKE ${`BILL-${currentYear}-%`}`)
      .orderBy(desc(bills.billNumber))
      .limit(1);
    
    if (!lastBill) {
      return `BILL-${currentYear}-0001`;
    }
    
    const lastNumber = parseInt(lastBill.billNumber.split('-')[2] || '0');
    const nextNumber = (lastNumber + 1).toString().padStart(4, '0');
    return `BILL-${currentYear}-${nextNumber}`;
  }

  async getUnrebilledBillItems(): Promise<(BillItem & { bill?: Bill; vendor?: Vendor; rebillableClient?: Client; rebillableProject?: Project })[]> {
    const result = await db
      .select()
      .from(billItems)
      .leftJoin(bills, eq(billItems.billId, bills.id))
      .leftJoin(vendors, eq(bills.vendorId, vendors.id))
      .leftJoin(clients, eq(billItems.rebillableClientId, clients.id))
      .leftJoin(projects, eq(billItems.rebillableProjectId, projects.id))
      .where(and(
        eq(billItems.isRebillable, true),
        or(
          eq(billItems.isRebilled, false),
          isNull(billItems.isRebilled)
        )
      ))
      .orderBy(desc(bills.billDate));

    return result.map(r => ({
      ...r.bill_items,
      bill: r.bills || undefined,
      vendor: r.vendors || undefined,
      rebillableClient: r.clients || undefined,
      rebillableProject: r.projects || undefined,
    }));
  }

  async markBillItemsAsRebilled(billItemIds: number[], invoiceId: number): Promise<boolean> {
    if (billItemIds.length === 0) return true;

    const result = await db
      .update(billItems)
      .set({ isRebilled: true, rebilledInvoiceId: invoiceId, rebilledAt: new Date() })
      .where(inArray(billItems.id, billItemIds));

    return (result.rowCount ?? 0) > 0;
  }

  async resetBillItemsForInvoice(invoiceId: number, writer: Pick<typeof db, "update"> = db): Promise<boolean> {
    const result = await writer
      .update(billItems)
      .set({ isRebilled: false, rebilledInvoiceId: null, rebilledAt: null })
      .where(eq(billItems.rebilledInvoiceId, invoiceId));
    return (result.rowCount ?? 0) > 0;
  }

  async removeBillItemRebillable(id: number): Promise<BillItem | undefined> {
    const [updated] = await db
      .update(billItems)
      .set({
        isRebillable: false,
        rebillableClientId: null,
        rebillableProjectId: null,
        markupPercent: null,
      })
      .where(eq(billItems.id, id))
      .returning();
    return updated;
  }

  // Bookkeeping - Bill Payments
  async getBillPayment(id: number): Promise<BillPayment | undefined> {
    const [payment] = await db.select().from(billPayments).where(eq(billPayments.id, id));
    return payment;
  }

  async createBillPayment(payment: InsertBillPayment): Promise<BillPayment> {
    const [newPayment] = await db.insert(billPayments).values(payment).returning();
    return newPayment;
  }

  async updateBillPayment(id: number, payment: Partial<InsertBillPayment>): Promise<BillPayment | undefined> {
    const [updated] = await db.update(billPayments).set(payment).where(eq(billPayments.id, id)).returning();
    return updated;
  }

  async deleteBillPayment(id: number): Promise<boolean> {
    const result = await db.delete(billPayments).where(eq(billPayments.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  // Bookkeeping - Bank Reconciliations
  async getBankReconciliations(bankAccountId: number): Promise<BankReconciliation[]> {
    return await db
      .select()
      .from(bankReconciliations)
      .where(eq(bankReconciliations.bankAccountId, bankAccountId))
      .orderBy(desc(bankReconciliations.statementDate));
  }

  async getBankReconciliation(id: number): Promise<BankReconciliation | undefined> {
    const [reconciliation] = await db.select().from(bankReconciliations).where(eq(bankReconciliations.id, id));
    return reconciliation;
  }

  async createBankReconciliation(reconciliation: InsertBankReconciliation): Promise<BankReconciliation> {
    return await db.transaction(async (tx) => {
      // Serialize starts per account. Never replace earlier drafts.
      await tx.select({ id: bankAccounts.id }).from(bankAccounts)
        .where(eq(bankAccounts.id, reconciliation.bankAccountId)).for("update");
      const [existing] = await tx.select({ id: bankReconciliations.id }).from(bankReconciliations)
        .where(and(eq(bankReconciliations.bankAccountId, reconciliation.bankAccountId),
          sql`${bankReconciliations.statementDate}::date = ${reconciliation.statementDate.toISOString().slice(0, 10)}::date`))
        .limit(1);
      if (existing) throw new JournalBankConflict("This statement already exists. Open it in Reconciliation History.");

      const [newReconciliation] = await tx.insert(bankReconciliations).values(reconciliation).returning();
      return newReconciliation;
    });
  }

  async updateBankReconciliation(id: number, reconciliation: Partial<InsertBankReconciliation>): Promise<BankReconciliation | undefined> {
    const [updated] = await db
      .update(bankReconciliations)
      .set({ ...reconciliation, updatedAt: new Date() })
      .where(eq(bankReconciliations.id, id))
      .returning();
    return updated;
  }

  async updateLatestCompletedBankReconciliation(
    id: number,
    changes: { statementDate: Date; statementEndingBalance: string; notes?: string | null },
    userId: string
  ): Promise<BankReconciliation | undefined> {
    return await db.transaction(async (tx) => {
      const [current] = await tx.select().from(bankReconciliations).where(eq(bankReconciliations.id, id)).for("update");
      if (!current || current.status !== "completed") return undefined;

      const history = await tx.select().from(bankReconciliations)
        .where(and(eq(bankReconciliations.bankAccountId, current.bankAccountId), eq(bankReconciliations.status, "completed")))
        .orderBy(desc(bankReconciliations.statementDate), desc(bankReconciliations.id));
      if (history[0]?.id !== id) throw new Error("Only the latest completed reconciliation can be edited.");

      const previous = history.find((item) => item.id !== id);
      if (previous && changes.statementDate.getTime() < new Date(previous.statementDate).getTime()) {
        throw new Error("The statement date cannot be earlier than the previous reconciliation.");
      }

      const [account] = await tx.select().from(bankAccounts).where(eq(bankAccounts.id, current.bankAccountId)).for("update");
      if (!account) throw new Error("Bank account not found.");
      const originalTransactions = await tx.select().from(bankTransactions).where(eq(bankTransactions.reconciliationId, id));
      const creditCard = account.accountType === "credit_card";
      const originalMovement = originalTransactions.reduce((sum, transaction) => {
        const amount = Number(transaction.amount || 0);
        const isCredit = transaction.transactionType === "deposit" || transaction.transactionType === "refund";
        return sum + (isCredit !== creditCard ? amount : -amount);
      }, 0);
      const openingBalance = previous
        ? Number(previous.statementEndingBalance || 0)
        : Number(account.openingBalance || 0) - originalMovement;

      // Rebuild this reconciliation's membership for the edited statement date.
      await tx.update(bankTransactions).set({ isReconciled: false, reconciliationId: null, updatedAt: new Date() })
        .where(and(eq(bankTransactions.reconciliationId, id), sql`${bankTransactions.transactionDate} > ${changes.statementDate}`));
      await tx.update(bankTransactions).set({ isReconciled: true, reconciliationId: id, updatedAt: new Date() })
        .where(and(
          eq(bankTransactions.bankAccountId, current.bankAccountId),
          eq(bankTransactions.isCleared, true),
          eq(bankTransactions.isReconciled, false),
          lte(bankTransactions.transactionDate, changes.statementDate)
        ));

      const linkedTransactions = await tx.select().from(bankTransactions).where(eq(bankTransactions.reconciliationId, id));
      const movement = linkedTransactions.reduce((sum, transaction) => {
        const amount = Number(transaction.amount || 0);
        const isCredit = transaction.transactionType === "deposit" || transaction.transactionType === "refund";
        return sum + (isCredit !== creditCard ? amount : -amount);
      }, 0);
      const clearedBalance = openingBalance + movement;
      const endingBalance = Number(changes.statementEndingBalance);
      const difference = endingBalance - clearedBalance;

      const [updated] = await tx.update(bankReconciliations).set({
        statementDate: changes.statementDate,
        statementEndingBalance: changes.statementEndingBalance,
        notes: changes.notes ?? null,
        clearedBalance: clearedBalance.toFixed(2),
        difference: (Object.is(difference, -0) ? 0 : difference).toFixed(2),
        updatedAt: new Date(),
      }).where(eq(bankReconciliations.id, id)).returning();

      await tx.update(bankAccounts).set({ openingBalance: changes.statementEndingBalance, updatedAt: new Date() })
        .where(eq(bankAccounts.id, current.bankAccountId));
      await tx.insert(auditLogs).values({
        userId,
        action: "update",
        entityType: "bank_reconciliation",
        entityId: String(id),
        description: "Edited the latest completed bank reconciliation.",
        metadata: { before: { statementDate: current.statementDate, statementEndingBalance: current.statementEndingBalance, notes: current.notes }, after: changes },
      });
      return updated;
    });
  }

  async undoLatestCompletedBankReconciliation(id: number, userId: string): Promise<boolean> {
    return await db.transaction(async (tx) => {
      const [current] = await tx.select().from(bankReconciliations).where(eq(bankReconciliations.id, id)).for("update");
      if (!current || current.status !== "completed") return false;

      const history = await tx.select().from(bankReconciliations)
        .where(and(eq(bankReconciliations.bankAccountId, current.bankAccountId), eq(bankReconciliations.status, "completed")))
        .orderBy(desc(bankReconciliations.statementDate), desc(bankReconciliations.id));
      if (history[0]?.id !== id) throw new Error("Only the latest completed reconciliation can be undone.");

      const [account] = await tx.select().from(bankAccounts).where(eq(bankAccounts.id, current.bankAccountId)).for("update");
      if (!account) throw new Error("Bank account not found.");
      const linkedTransactions = await tx.select().from(bankTransactions).where(eq(bankTransactions.reconciliationId, id));
      const creditCard = account.accountType === "credit_card";
      const movement = linkedTransactions.reduce((sum, transaction) => {
        const amount = Number(transaction.amount || 0);
        const isCredit = transaction.transactionType === "deposit" || transaction.transactionType === "refund";
        return sum + (isCredit !== creditCard ? amount : -amount);
      }, 0);
      const previous = history[1];
      const restoredOpeningBalance = previous
        ? previous.statementEndingBalance
        : (Number(account.openingBalance || 0) - movement).toFixed(2);

      await tx.update(bankTransactions).set({ isReconciled: false, reconciliationId: null, updatedAt: new Date() })
        .where(eq(bankTransactions.reconciliationId, id));
      await tx.update(bankAccounts).set({ openingBalance: restoredOpeningBalance, updatedAt: new Date() })
        .where(eq(bankAccounts.id, current.bankAccountId));
      // Keep the reconciliation record as an in-progress draft so it can be resumed.
      // Only the completion state and transaction reconciliation links are reversed.
      await tx.update(bankReconciliations).set({
        status: "in_progress",
        completedAt: null,
        completedByUserId: null,
        clearedBalance: null,
        difference: null,
        updatedAt: new Date(),
      }).where(eq(bankReconciliations.id, id));
      await tx.insert(auditLogs).values({
        userId,
        action: "update",
        entityType: "bank_reconciliation",
        entityId: String(id),
        description: "Undid the latest completed bank reconciliation; the reconciliation was reopened, underlying transactions were retained and made available to reconcile again.",
        metadata: { bankAccountId: current.bankAccountId, statementDate: current.statementDate, statementEndingBalance: current.statementEndingBalance, restoredOpeningBalance },
      });
      return true;
    });
  }

  async updateBankReconciliationActivityDate(id: number): Promise<BankReconciliation | undefined> {
    const [updated] = await db
      .update(bankReconciliations)
      .set({ lastActivityAt: new Date(), updatedAt: new Date() })
      .where(eq(bankReconciliations.id, id))
      .returning();
    return updated;
  }

  async completeBankReconciliation(id: number, userId: string): Promise<BankReconciliation | undefined> {
    return await db.transaction(async (tx) => {
      const [current] = await tx.select().from(bankReconciliations).where(eq(bankReconciliations.id, id)).for("update");
      if (!current || current.status !== "in_progress") return undefined;
      const [account] = await tx.select().from(bankAccounts).where(eq(bankAccounts.id, current.bankAccountId)).for("update");
      if (!account) return undefined;
      const eligible = and(
        eq(bankTransactions.bankAccountId, current.bankAccountId),
        eq(bankTransactions.isCleared, true),
        eq(bankTransactions.isReconciled, false),
        lte(bankTransactions.transactionDate, current.statementDate),
      );
      const cleared = await tx.select().from(bankTransactions).where(eligible).for("update");
      const creditCard = account.accountType === "credit_card";
      const endingCents = cleared.reduce((sum, transaction) => {
        const isCredit = transaction.transactionType === "deposit" || transaction.transactionType === "refund";
        const cents = Math.round(Number(transaction.amount) * 100);
        return sum + (isCredit !== creditCard ? cents : -cents);
      }, Math.round(Number(account.openingBalance || 0) * 100));
      if (endingCents !== Math.round(Number(current.statementEndingBalance) * 100))
        throw new JournalBankConflict("Cleared transactions no longer match the statement balance. Refresh and review the reconciliation.");
      const [updated] = await tx
        .update(bankReconciliations)
        .set({ status: 'completed', clearedBalance: (endingCents / 100).toFixed(2), difference: '0.00', completedAt: new Date(), completedByUserId: userId, updatedAt: new Date() })
        .where(eq(bankReconciliations.id, id))
        .returning();

      if (updated) {
        await tx
          .update(bankTransactions)
          .set({ isReconciled: true, reconciliationId: id, updatedAt: new Date() })
          .where(eligible);

        await tx
          .update(bankAccounts)
          .set({ openingBalance: updated.statementEndingBalance, updatedAt: new Date() })
          .where(eq(bankAccounts.id, updated.bankAccountId));
      }

      return updated;
    });
  }

  async getTransactionsByReconciliationId(reconciliationId: number): Promise<BankTransaction[]> {
    return await db
      .select()
      .from(bankTransactions)
      .where(eq(bankTransactions.reconciliationId, reconciliationId))
      .orderBy(bankTransactions.transactionDate);
  }

  // Customer Payments (Undeposited Funds)
  async getPayments(): Promise<(Payment & { client: Client; invoice?: Invoice })[]> {
    const result = await db
      .select()
      .from(payments)
      .leftJoin(clients, eq(payments.clientId, clients.id))
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .where(isNull(payments.retainerVoidedAt))
      .orderBy(desc(payments.paymentDate));
    
    return result.map(r => ({
      ...r.payments,
      client: r.clients!,
      invoice: r.invoices || undefined,
    }));
  }

  async getPayment(id: number): Promise<(Payment & { client: Client; invoice?: Invoice }) | undefined> {
    const [result] = await db
      .select()
      .from(payments)
      .leftJoin(clients, eq(payments.clientId, clients.id))
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .where(eq(payments.id, id));
    
    if (!result) return undefined;
    
    return {
      ...result.payments,
      client: result.clients!,
      invoice: result.invoices || undefined,
    };
  }

  async getUndepositedPayments(): Promise<(Payment & { client: Client; invoice?: Invoice })[]> {
    const result = await db
      .select()
      .from(payments)
      .leftJoin(clients, eq(payments.clientId, clients.id))
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .where(and(eq(payments.isDeposited, false), isNull(payments.retainerVoidedAt)))
      .orderBy(desc(payments.paymentDate));
    
    return result.map(r => ({
      ...r.payments,
      client: r.clients!,
      invoice: r.invoices || undefined,
    }));
  }

  async getPaymentsByClientId(clientId: number): Promise<(Payment & { invoice?: Invoice })[]> {
    const result = await db
      .select()
      .from(payments)
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .where(eq(payments.clientId, clientId))
      .orderBy(desc(payments.paymentDate));
    
    return result.map(r => ({
      ...r.payments,
      invoice: r.invoices || undefined,
    }));
  }

  async getPaymentsByInvoiceId(invoiceId: number): Promise<Payment[]> {
    return await db
      .select()
      .from(payments)
      .where(eq(payments.invoiceId, invoiceId))
      .orderBy(desc(payments.paymentDate));
  }

  async createPayment(payment: InsertPayment): Promise<Payment> {
    const [created] = await recordCustomerPayments(db, [payment]);
    return created;
  }

  async updatePayment(id: number, payment: Partial<InsertPayment>): Promise<Payment | undefined> {
    return editCustomerPayment(db, id, payment);
  }

  async deletePayment(id: number): Promise<boolean> {
    return removeCustomerPayment(db, id);
  }

  async getNextPaymentNumber(): Promise<string> {
    return nextCustomerPaymentNumber(db);
  }

  async getUndepositedFundsTotal(): Promise<number> {
    const result = await db
      .select({ total: sql<string>`COALESCE(SUM(CAST(${payments.amount} AS DECIMAL(12,2))), 0)` })
      .from(payments)
      .where(and(eq(payments.isDeposited, false), isNull(payments.retainerVoidedAt)));
    
    return parseFloat(result[0]?.total || '0');
  }

  // Deposits
  async getDeposits(): Promise<(Deposit & { bankAccount: BankAccount; payments: Payment[] })[]> {
    const depositsResult = await db
      .select()
      .from(deposits)
      .leftJoin(bankAccounts, eq(deposits.bankAccountId, bankAccounts.id))
      .orderBy(desc(deposits.depositDate));
    
    const depositsWithPayments = await Promise.all(
      depositsResult.map(async (d) => {
        const depositPayments = await db
          .select()
          .from(payments)
          .where(eq(payments.depositId, d.deposits.id));
        
        return {
          ...d.deposits,
          bankAccount: d.bank_accounts!,
          payments: depositPayments,
        };
      })
    );
    
    return depositsWithPayments;
  }

  async getDeposit(id: number): Promise<(Deposit & { bankAccount: BankAccount; payments: (Payment & { client: Client; invoice?: Invoice })[] }) | undefined> {
    const [depositResult] = await db
      .select()
      .from(deposits)
      .leftJoin(bankAccounts, eq(deposits.bankAccountId, bankAccounts.id))
      .where(eq(deposits.id, id));
    
    if (!depositResult) return undefined;

    const depositPayments = await db
      .select()
      .from(payments)
      .leftJoin(clients, eq(payments.clientId, clients.id))
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .where(eq(payments.depositId, id));
    
    return {
      ...depositResult.deposits,
      bankAccount: depositResult.bank_accounts!,
      payments: depositPayments.map(p => ({
        ...p.payments,
        client: p.clients!,
        invoice: p.invoices || undefined,
      })),
    };
  }

  // General Journal Entries
  private async lockedJournalEntries(id?: number) {
    const rows = await db.selectDistinct({ id: journalEntryLines.journalEntryId }).from(journalEntryLines)
      .innerJoin(bankTransactions, eq(bankTransactions.journalEntryLineId, journalEntryLines.id))
      .leftJoin(bankReconciliations, eq(bankReconciliations.id, bankTransactions.reconciliationId))
      .where(and(
        id === undefined ? undefined : eq(journalEntryLines.journalEntryId, id),
        or(eq(bankReconciliations.status, "completed"), and(isNull(bankReconciliations.id), eq(bankTransactions.isReconciled, true))),
      ));
    return new Set(rows.map(row => row.id));
  }

  async getJournalEntries() {
    const lockedEntries = await this.lockedJournalEntries();
    const allEntries = await db.select().from(journalEntries).orderBy(desc(journalEntries.entryDate));
    const result = [];
    for (const entry of allEntries) {
      const lines = await db
        .select()
        .from(journalEntryLines)
        .where(eq(journalEntryLines.journalEntryId, entry.id))
        .innerJoin(accounts, eq(journalEntryLines.accountId, accounts.id));
      result.push({
        ...entry,
        reconciliationLocked: lockedEntries.has(entry.id),
        lines: lines.map(l => ({ ...l.journal_entry_lines, account: l.accounts })),
      });
    }
    return result;
  }

  async getJournalEntry(id: number) {
    const [entry] = await db.select().from(journalEntries).where(eq(journalEntries.id, id));
    if (!entry) return undefined;
    const lines = await db
      .select()
      .from(journalEntryLines)
      .where(eq(journalEntryLines.journalEntryId, id))
      .innerJoin(accounts, eq(journalEntryLines.accountId, accounts.id));
    return {
      ...entry,
      reconciliationLocked: (await this.lockedJournalEntries(id)).has(id),
      lines: lines.map(l => ({ ...l.journal_entry_lines, account: l.accounts })),
    };
  }

  async createJournalEntry(entry: InsertJournalEntry, lines: InsertJournalEntryLine[]): Promise<JournalEntry & { lines: JournalEntryLine[] }> {
    return createJournal(db, entry, lines);
  }

  async updateJournalEntry(id: number, status: "posted" | "void", actor: string): Promise<JournalEntry | undefined> {
    return changeJournalStatus(db, id, status, actor);
  }

  async deleteJournalEntry(id: number, actor: string): Promise<boolean> {
    return Boolean(await changeJournalStatus(db, id, "delete", actor));
  }

  async getNextJournalEntryNumber(): Promise<string> {
    const currentYear = new Date().getFullYear();
    const [lastEntry] = await db
      .select({ entryNumber: journalEntries.entryNumber })
      .from(journalEntries)
      .where(sql`${journalEntries.entryNumber} LIKE ${`JE-${currentYear}-%`}`)
      .orderBy(desc(journalEntries.entryNumber))
      .limit(1);
    
    if (!lastEntry) {
      return `JE-${currentYear}-0001`;
    }
    
    const lastNumber = parseInt(lastEntry.entryNumber.split('-')[2] || '0');
    const nextNumber = (lastNumber + 1).toString().padStart(4, '0');
    return `JE-${currentYear}-${nextNumber}`;
  }
}

export const storage = new DatabaseStorage();
