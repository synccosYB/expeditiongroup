import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import {
  accounts, auditLogs, bankAccounts, bankReconciliations, bankTransactions, journalEntries, journalEntryLines,
} from "../../shared/schema";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  changeJournalStatus, clearJournalRegisterTransaction, createJournal, migrateJournalBankTransactions,
} from "../journal-bank-service";

test("posted journals appear in the bank register and preserve completed reconciliations", async t => {
  const pg = new PGlite();
  const database = drizzle(pg);
  t.after(() => pg.close());
  for (const table of [accounts, auditLogs, bankAccounts, bankReconciliations, bankTransactions, journalEntries, journalEntryLines]) {
    const { name, columns } = getTableConfig(table);
    await pg.exec(`CREATE TABLE "${name}" (${columns
      .filter(column => column.name !== "journal_entry_line_id")
      .map(column => `"${column.name}" ${column.primary ? "serial PRIMARY KEY" : column.enumValues ? "text" : column.getSQLType()}`)
      .join(", ")})`);
  }
  await pg.exec(`ALTER TABLE journal_entry_lines ADD FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE`);
  const serviceDb = database as unknown as Parameters<typeof createJournal>[0];
  const [cash, expense, cardAccount] = await database.insert(accounts).values([
    { code: "1000", name: "Test Bank Checking", accountType: "asset", accountSubtype: "bank" },
    { code: "5000", name: "Office expense", accountType: "expense" },
    { code: "2100", name: "Test card liability", accountType: "liability" },
  ]).returning();
  const [bank, card] = await database.insert(bankAccounts).values([
    { name: "Test Bank", accountType: "checking", currentBalance: "500.00", openingBalance: "500.00" },
    { name: "Card register", linkedAccountId: cardAccount.id, accountType: "credit_card", currentBalance: "100.00" },
  ]).returning();
  const entryDate = new Date("2026-10-22T12:00:00Z");
  const base = { entryDate, memo: "QA office supplies", totalAmount: "43.21" };
  const lines = [{ accountId: cash.id, credit: "43.21" }, { accountId: expense.id, debit: "43.21" }];
  const bankBalance = async (id: number) => Number((await database.select().from(bankAccounts).where(eq(bankAccounts.id, id)))[0].currentBalance);
  const [legacy] = await database.insert(journalEntries).values({ ...base, entryNumber: "QA-LEGACY", status: "posted" }).returning();
  await database.insert(journalEntryLines).values(lines.map(line => ({ ...line, journalEntryId: legacy.id })));
  await migrateJournalBankTransactions(serviceDb);
  await migrateJournalBankTransactions(serviceDb);
  const [legacyMovement] = await database.select().from(bankTransactions);
  assert.equal(legacyMovement.amount, "43.21");
  assert.equal(legacyMovement.reference, "QA-LEGACY");
  assert.equal(legacyMovement.isCleared, false);
  assert.equal(await bankBalance(bank.id), 456.79);
  await changeJournalStatus(serviceDb, legacy.id, "delete", "qa");
  assert.equal((await database.select().from(bankTransactions)).length, 0);
  assert.equal(await bankBalance(bank.id), 500);

  const draft = await createJournal(serviceDb, { ...base, entryNumber: "QA-DRAFT", status: "draft" }, lines);
  assert.equal((await database.select().from(bankTransactions)).length, 0);
  await changeJournalStatus(serviceDb, draft.id, "posted", "qa");
  await changeJournalStatus(serviceDb, draft.id, "posted", "qa");
  const [movement] = await database.select().from(bankTransactions);
  assert.equal(movement.transactionType, "withdrawal");
  assert.equal(movement.bankAccountId, bank.id);
  assert.equal(movement.journalEntryLineId, draft.lines[0].id);
  await clearJournalRegisterTransaction(serviceDb, movement, true);
  const [reconciliation] = await database.insert(bankReconciliations).values({
    bankAccountId: bank.id, statementDate: entryDate, statementEndingBalance: "456.79", status: "in_progress",
  }).returning();
  await database.update(bankTransactions).set({ reconciliationId: reconciliation.id }).where(eq(bankTransactions.id, movement.id));
  await database.update(bankReconciliations).set({ status: "completed" }).where(eq(bankReconciliations.id, reconciliation.id));
  await database.update(bankTransactions).set({ isReconciled: true }).where(eq(bankTransactions.id, movement.id));
  for (const operation of ["delete", "void"] as const)
    await assert.rejects(changeJournalStatus(serviceDb, draft.id, operation, "qa"), /completed reconciliation/);
  await assert.rejects(clearJournalRegisterTransaction(serviceDb, movement, false), /completed reconciliation/);
  assert.equal(await bankBalance(bank.id), 456.79);

  await database.update(bankReconciliations).set({ status: "in_progress" }).where(eq(bankReconciliations.id, reconciliation.id));
  await changeJournalStatus(serviceDb, draft.id, "delete", "qa");
  assert.equal(await bankBalance(bank.id), 500);
  assert.equal((await database.select().from(auditLogs)).length, 2);
  const cardEntry = await createJournal(serviceDb, { ...base, entryNumber: "QA-CARD", status: "posted" }, [
    { accountId: cardAccount.id, credit: "43.21" }, { accountId: expense.id, debit: "43.21" },
  ]);
  assert.equal(await bankBalance(card.id), 143.21);
  await changeJournalStatus(serviceDb, cardEntry.id, "void", "qa");
  assert.equal(await bankBalance(card.id), 100);
  assert.equal((await database.select().from(bankTransactions)).length, 0);

  await database.insert(bankTransactions).values({
    bankAccountId: bank.id, transactionDate: entryDate, transactionType: "withdrawal", amount: "43.21",
  });
  await assert.rejects(createJournal(serviceDb, { ...base, entryNumber: "QA-DUP", status: "posted" }, lines), /matching amount and date/);
  assert.equal((await database.select().from(journalEntries).where(eq(journalEntries.entryNumber, "QA-DUP"))).length, 0);
  assert.equal((await database.select().from(bankTransactions)).length, 1);
});
