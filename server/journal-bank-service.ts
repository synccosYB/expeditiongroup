import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  accounts, auditLogs, bankAccounts, bankReconciliations, bankTransactions, journalEntries, journalEntryLines,
  type BankAccount, type BankTransaction, type JournalEntry, type JournalEntryLine,
} from "@shared/schema";
import { moneyToCents } from "@shared/checkwriter";
import type { db } from "./db";

type Database = Pick<typeof db, "transaction">;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type EntryValues = typeof journalEntries.$inferInsert;
type LineValues = Omit<typeof journalEntryLines.$inferInsert, "journalEntryId">;

export class JournalBankConflict extends Error {}

const accountName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const money = (cents: number) => (cents / 100).toFixed(2);
const amount = (value: string | null | undefined) => moneyToCents(value?.trim() || "0");
const movement = (bank: BankAccount, transaction: Pick<BankTransaction, "amount" | "transactionType">) =>
  (bank.accountType === "credit_card" ? -1 : 1) *
  (transaction.transactionType === "deposit" ? 1 : -1) * amount(transaction.amount);

async function lockBanks(tx: Tx, ids: number[]) {
  if (!ids.length) return [];
  return tx.select().from(bankAccounts).where(inArray(bankAccounts.id, ids)).orderBy(bankAccounts.id).for("update");
}

async function changeBalance(tx: Tx, bankId: number, cents: number) {
  await tx.update(bankAccounts).set({
    currentBalance: sql`(COALESCE(NULLIF(${bankAccounts.currentBalance}, ''), '0')::numeric + ${money(cents)}::numeric)::text`,
    updatedAt: new Date(),
  }).where(eq(bankAccounts.id, bankId));
}

async function journalBankLines(tx: Tx, lines: JournalEntryLine[]) {
  if (!lines.length) return [];
  const chart = await tx.select().from(accounts).where(inArray(accounts.id, lines.map(line => line.accountId)));
  const chartById = new Map(chart.map(account => [account.id, account]));
  const banks = await tx.select().from(bankAccounts);
  return lines.flatMap(line => {
    const account = chartById.get(line.accountId);
    if (!account) return [];
    const linked = banks.filter(bank => bank.linkedAccountId === line.accountId);
    const matching = linked.length ? linked : banks.filter(bank => {
      if (bank.linkedAccountId || account.accountType !== (bank.accountType === "credit_card" ? "liability" : "asset")) return false;
      const name = accountName(bank.name);
      const chartName = accountName(account.name);
      return chartName === name || chartName === `${name} ${accountName(bank.accountType)}`;
    });
    if (matching.length > 1) throw new JournalBankConflict(`More than one bank register matches ${account.name}`);
    if (!matching.length) return [];
    let net: number;
    try {
      net = amount(line.debit) - amount(line.credit);
    } catch {
      throw new JournalBankConflict("A journal line has an invalid amount. Review the entry before posting.");
    }
    return net ? [{ line, bank: matching[0], net }] : [];
  });
}

async function matchingRegisterRows(tx: Tx, bankId: number, date: Date, net: number) {
  const incoming = net > 0;
  return tx.select().from(bankTransactions).where(and(
    eq(bankTransactions.bankAccountId, bankId),
    isNull(bankTransactions.journalEntryLineId),
    sql`${bankTransactions.transactionDate}::date = ${date.toISOString().slice(0, 10)}::date`,
    sql`CASE WHEN btrim(${bankTransactions.amount}) ~ '^[0-9]+([.][0-9]+)?$'
      THEN btrim(${bankTransactions.amount})::numeric END = ${money(Math.abs(net))}::numeric`,
    incoming
      ? inArray(bankTransactions.transactionType, ["deposit", "refund"])
      : inArray(bankTransactions.transactionType, ["withdrawal", "check", "payment", "transfer"]),
  ));
}

async function addRegisterLines(tx: Tx, entry: JournalEntry, lines: JournalEntryLine[], backfill = false) {
  const mapped = await journalBankLines(tx, lines);
  const locked = new Map((await lockBanks(tx, mapped.map(row => row.bank.id))).map(bank => [bank.id, bank]));
  for (const { line, bank, net } of mapped) {
    const currentBank = locked.get(bank.id);
    if (!currentBank || currentBank.linkedAccountId !== bank.linkedAccountId || currentBank.accountType !== bank.accountType || currentBank.name !== bank.name)
      throw new JournalBankConflict("The linked bank account changed. Reopen the entry and try again.");
    if ((await matchingRegisterRows(tx, bank.id, entry.entryDate, net)).length) {
      if (backfill) continue;
      throw new JournalBankConflict("A matching amount and date already exist in the bank register. Review that transaction before posting.");
    }
    const [saved] = await tx.insert(bankTransactions).values({
      bankAccountId: bank.id,
      journalEntryLineId: line.id,
      transactionDate: entry.entryDate,
      transactionType: net > 0 ? "deposit" : "withdrawal",
      payee: entry.entryNumber,
      description: line.description || entry.memo,
      reference: entry.entryNumber,
      amount: money(Math.abs(net)),
      isCleared: false,
      isReconciled: false,
    }).onConflictDoNothing({ target: bankTransactions.journalEntryLineId }).returning();
    if (saved) await changeBalance(tx, bank.id, movement(currentBank, saved));
  }
}

async function sourceTransactions(tx: Tx, lines: JournalEntryLine[]) {
  if (!lines.length) return [];
  return tx.select().from(bankTransactions).where(inArray(bankTransactions.journalEntryLineId, lines.map(line => line.id)));
}

function completed(transaction: BankTransaction, status?: string | null) {
  return status === "completed" || (status == null && transaction.isReconciled === true);
}

async function removeRegisterLines(tx: Tx, entry: JournalEntry, lines: JournalEntryLine[]) {
  const source = await sourceTransactions(tx, lines);
  const mapped = entry.status === "posted" ? await journalBankLines(tx, lines.filter(line =>
    !source.some(transaction => transaction.journalEntryLineId === line.id),
  )) : [];
  const ids = [...source.map(transaction => transaction.bankAccountId), ...mapped.map(row => row.bank.id)];
  const banks = new Map((await lockBanks(tx, ids)).map(bank => [bank.id, bank]));
  const fresh = await sourceTransactions(tx, lines);
  const possibleLegacy = (await Promise.all(mapped.map(({ bank, net }) =>
    matchingRegisterRows(tx, bank.id, entry.entryDate, net),
  ))).flat();
  for (const transaction of [...fresh, ...possibleLegacy]) {
    const [reconciliation] = transaction.reconciliationId == null ? [] :
      await tx.select({ status: bankReconciliations.status }).from(bankReconciliations)
        .where(eq(bankReconciliations.id, transaction.reconciliationId));
    if (completed(transaction, reconciliation?.status)) {
      const message = transaction.journalEntryLineId
        ? "This journal entry is included in a completed reconciliation."
        : "A matching bank transaction is included in a completed reconciliation. Review it before changing this journal entry.";
      throw new JournalBankConflict(message);
    }
  }
  for (const transaction of fresh) {
    const bank = banks.get(transaction.bankAccountId);
    if (!bank) throw new JournalBankConflict("The linked bank account could not be found.");
    await tx.delete(bankTransactions).where(eq(bankTransactions.id, transaction.id));
    await changeBalance(tx, bank.id, -movement(bank, transaction));
  }
}

export async function createJournal(database: Database, entry: EntryValues, lines: LineValues[]) {
  return database.transaction(async tx => {
    const [saved] = await tx.insert(journalEntries).values(entry).returning();
    const created = await tx.insert(journalEntryLines).values(lines.map(line => ({ ...line, journalEntryId: saved.id }))).returning();
    if (saved.status === "posted") await addRegisterLines(tx, saved, created);
    return { ...saved, lines: created };
  });
}

export async function changeJournalStatus(database: Database, id: number, status: "posted" | "void" | "delete", actor: string) {
  return database.transaction(async tx => {
    const [entry] = await tx.select().from(journalEntries).where(eq(journalEntries.id, id)).for("update");
    if (!entry) return undefined;
    if (entry.status === status) return entry;
    const lines = await tx.select().from(journalEntryLines).where(eq(journalEntryLines.journalEntryId, id));
    if (status === "posted") {
      if (entry.status !== "draft") throw new JournalBankConflict("Only draft journal entries can be posted.");
      const debits = lines.reduce((sum, line) => sum + amount(line.debit), 0);
      const credits = lines.reduce((sum, line) => sum + amount(line.credit), 0);
      if (lines.length < 2 || debits === 0 || debits !== credits) throw new JournalBankConflict("The journal entry must balance before posting.");
      await addRegisterLines(tx, entry, lines);
    } else {
      await removeRegisterLines(tx, entry, lines);
    }
    if (status === "delete") {
      await tx.insert(auditLogs).values({
        userId: actor, action: "delete", entityType: "journal_entry", entityId: String(id),
        description: `Deleted journal entry ${entry.entryNumber}`,
        metadata: { entry, lines },
        isVisibleToClient: false,
      });
      await tx.delete(journalEntries).where(eq(journalEntries.id, id));
      return entry;
    }
    const [updated] = await tx.update(journalEntries).set({ status, updatedAt: new Date() })
      .where(eq(journalEntries.id, id)).returning();
    return updated;
  });
}

export async function clearJournalRegisterTransaction(database: Database, transaction: BankTransaction, isCleared: boolean) {
  return database.transaction(async tx => {
    await lockBanks(tx, [transaction.bankAccountId]);
    const [current] = await tx.select().from(bankTransactions).where(eq(bankTransactions.id, transaction.id)).for("update");
    if (!current) return undefined;
    const [reconciliation] = current.reconciliationId == null ? [] :
      await tx.select({ status: bankReconciliations.status }).from(bankReconciliations)
        .where(eq(bankReconciliations.id, current.reconciliationId));
    if (completed(current, reconciliation?.status)) throw new JournalBankConflict("This journal entry is included in a completed reconciliation.");
    if (current.isCleared === isCleared) return current;
    const [updated] = await tx.update(bankTransactions).set({ isCleared, updatedAt: new Date() })
      .where(eq(bankTransactions.id, transaction.id)).returning();
    return updated;
  });
}

export async function migrateJournalBankTransactions(database: Database) {
  await database.transaction(async tx => {
    await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(1938462304)`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS journal_bank_migrations (name text PRIMARY KEY)`);
    const { rows: applied } = await tx.execute(sql`SELECT name FROM journal_bank_migrations WHERE name = 'posted-register-v1'`);
    if (applied.length) return;
    const { rows: installed } = await tx.execute(sql`
      SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE
        conrelid = 'bank_transactions'::regclass AND conname = 'bank_transactions_journal_entry_line_id_unique') AS installed
    `);
    if (!installed[0]?.installed) await tx.execute(sql`
      ALTER TABLE bank_transactions
        ADD COLUMN journal_entry_line_id integer
          CONSTRAINT bank_transactions_journal_entry_line_id_unique UNIQUE
          CONSTRAINT bank_transactions_journal_entry_line_id_journal_entry_lines_id_fk REFERENCES journal_entry_lines(id)
    `);
    await tx.select({ id: bankAccounts.id }).from(bankAccounts).orderBy(bankAccounts.id).for("update");
    const entries = await tx.select().from(journalEntries).where(eq(journalEntries.status, "posted")).orderBy(journalEntries.id);
    for (const entry of entries) {
      try {
        const lines = await tx.select().from(journalEntryLines).where(eq(journalEntryLines.journalEntryId, entry.id));
        await addRegisterLines(tx, entry, lines, true);
      } catch (error) {
        if (!(error instanceof JournalBankConflict)) throw error;
        console.warn("Journal register backfill skipped an ambiguous entry", entry.id);
      }
    }
    await tx.execute(sql`INSERT INTO journal_bank_migrations (name) VALUES ('posted-register-v1')`);
  });
}
