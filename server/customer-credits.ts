import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { db } from "./db";
import {
  accounts,
  bankTransactions,
  clients,
  customerCreditUses as uses,
  payments,
} from "@shared/schema";
import { billingDate } from "@shared/client-retainers";
import {
  BillingConflict,
  invoiceSettlement,
  lockInvoice,
  storedCents,
  syncSettledInvoice,
} from "./client-retainer-service";
import { availableCredit } from "@shared/statement";

type Database = Pick<typeof db, "transaction" | "select">;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export async function migrateCustomerCredits(database: Database) {
  await database.transaction(async (tx) => {
    await tx.execute(
      sql.raw(`CREATE TABLE IF NOT EXISTS customer_credit_uses (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, operation_id uuid UNIQUE NOT NULL,
    client_id integer NOT NULL REFERENCES clients(id), source_id integer NOT NULL REFERENCES invoices(id),
    target_id integer REFERENCES invoices(id), bank_id integer UNIQUE REFERENCES bank_transactions(id),
    amount_cents integer NOT NULL, actor varchar NOT NULL REFERENCES users(id), note text NOT NULL,
    created_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT cc_valid CHECK(amount_cents>0 AND num_nonnulls(target_id,bank_id)=1 AND source_id IS DISTINCT FROM target_id)
  )`),
    );
    await tx.execute(
      sql.raw(
        "CREATE INDEX IF NOT EXISTS cc_source ON customer_credit_uses(source_id)",
      ),
    );
    await tx.execute(
      sql.raw(
        "CREATE INDEX IF NOT EXISTS cc_target ON customer_credit_uses(target_id)",
      ),
    );
  });
}

const id = z.number().int().positive().max(2147483647);
const request = z
  .object({
    operationId: z.string().uuid(),
    sourceId: id,
    clientId: id,
    targetId: id.nullable(),
    bankId: id.nullable(),
    amountCents: id,
    expectedAvailable: id,
    note: z.string().trim().min(1).max(250),
  })
  .strict()
  .refine(
    (r) => !!r.targetId !== !!r.bankId && r.targetId !== r.sourceId,
    "Choose a different invoice or a refund.",
  );
const candidates = (tx: Tx) =>
  tx
    .select({
      id: bankTransactions.id,
      payee: bankTransactions.payee,
      date: bankTransactions.transactionDate,
      amount: bankTransactions.amount,
      reference: bankTransactions.reference,
    })
    .from(bankTransactions)
    .innerJoin(accounts, eq(accounts.id, bankTransactions.accountId))
    .leftJoin(uses, eq(uses.bankId, bankTransactions.id))
    .where(
      and(
        isNull(uses.id),
        eq(accounts.accountSubtype, "accounts_receivable"),
        eq(bankTransactions.isReconciled, true),
        isNull(bankTransactions.vendorId),
        isNull(bankTransactions.journalEntryLineId),
        isNull(bankTransactions.linkedTransactionId),
        inArray(bankTransactions.transactionType, [
          "withdrawal",
          "check",
          "payment",
        ]),
      ),
    );
const norm = (s: string | null) => s?.trim().toLowerCase();
export async function refundOptions(database: Database, clientId: number) {
  return database.transaction(async (tx) => {
    const [client] = await tx
      .select()
      .from(clients)
      .where(eq(clients.id, clientId));
    if (!client) return [];
    return (await candidates(tx))
      .filter(
        (b) =>
          norm(b.payee) === norm(client.name) &&
          billingDate(b.date) <= billingDate(),
      )
      .map((b) => ({
        id: b.id,
        date: billingDate(b.date),
        cents: Math.abs(storedCents(b.amount)),
        reference: b.reference,
      }));
  });
}
export async function recordCredit(
  database: Database,
  raw: unknown,
  actor: string,
) {
  const { expectedAvailable, ...r } = request.parse(raw);
  return database.transaction(async (tx) => {
    const ids = [r.sourceId, ...(r.targetId ? [r.targetId] : [])].sort(
      (a, b) => a - b,
    );
    const locked = [];
    for (const id of ids) {
      const invoice = await lockInvoice(tx, id);
      if (
        !invoice ||
        invoice.clientId !== r.clientId ||
        !["sent", "paid"].includes(invoice.status) ||
        (invoice.createdAt && billingDate(invoice.createdAt) > billingDate())
      )
        throw new BillingConflict(
          "Select issued invoices for the same client.",
        );
      locked.push(invoice);
    }
    const [existing] = await tx
      .select()
      .from(uses)
      .where(eq(uses.operationId, r.operationId));
    if (existing) {
      if (
        existing.actor !== actor ||
        existing.sourceId !== r.sourceId ||
        existing.targetId !== r.targetId ||
        existing.bankId !== r.bankId ||
        existing.amountCents !== r.amountCents ||
        existing.note !== r.note
      )
        throw new BillingConflict("This operation has already been used.");
      return existing;
    }
    const source = locked.find((i) => i.id === r.sourceId)!;
    const cash = await tx
      .select()
      .from(payments)
      .where(eq(payments.invoiceId, source.id));
    if (
      !cash.length ||
      cash.some(
        (p) =>
          p.clientId !== r.clientId ||
          billingDate(p.paymentDate) > billingDate() ||
          p.retainerRequestId,
      )
    )
      throw new BillingConflict("Review the original payments first.");
    const state = await invoiceSettlement(tx, source.id);
    const available = availableCredit(
      storedCents(source.total),
      state.cashPaidCents,
      state.appliedCents,
      state.usedCents,
    );
    if (available !== expectedAvailable || r.amountCents > available)
      throw new BillingConflict("Credit changed. Refresh before confirming.");
    const now = new Date();
    if (r.targetId) {
      const target = locked.find((i) => i.id === r.targetId)!;
      const { settledCents } = await invoiceSettlement(tx, target.id);
      if (
        target.status !== "sent" ||
        r.amountCents > storedCents(target.total) - settledCents
      )
        throw new BillingConflict("Amount exceeds the open invoice balance.");
      await syncSettledInvoice(tx, target, settledCents + r.amountCents, now);
    } else {
      await tx
        .select()
        .from(bankTransactions)
        .where(eq(bankTransactions.id, r.bankId!))
        .for("update");
      const [client] = await tx
        .select()
        .from(clients)
        .where(eq(clients.id, r.clientId));
      const bank = (await candidates(tx)).find((b) => b.id === r.bankId);
      if (
        !bank ||
        !client ||
        norm(bank.payee) !== norm(client.name) ||
        Math.abs(storedCents(bank.amount)) !== r.amountCents ||
        billingDate(bank.date) > billingDate() ||
        cash.some((p) => billingDate(p.paymentDate) > billingDate(bank.date))
      )
        throw new BillingConflict(
          "Select an unused reconciled A/R withdrawal for this customer and amount.",
        );
    }
    const [saved] = await tx
      .insert(uses)
      .values({ ...r, actor, createdAt: now })
      .returning();
    return saved;
  });
}
