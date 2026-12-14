import { sql } from "drizzle-orm";
import type { db } from "./db";

export async function migrateVendorOverpaymentSchema(database: Pick<typeof db, "transaction">) {
  await database.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(1938462302)`);
    const { rows } = await tx.execute(sql`
      SELECT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'vendor_credits'::regclass AND conname = 'vendor_credits_source_check'
      ) AS installed
    `);
    if (rows[0]?.installed) return;

    await tx.execute(sql`
      ALTER TABLE bill_payments ADD COLUMN IF NOT EXISTS request_id uuid CONSTRAINT bill_payments_request_id_unique UNIQUE
    `);
    await tx.execute(sql`
      ALTER TABLE vendor_credits
        ADD COLUMN IF NOT EXISTS source_bill_payment_id integer
          CONSTRAINT vendor_credits_source_bill_payment_id_unique UNIQUE
          CONSTRAINT vendor_credits_source_bill_payment_id_bill_payments_id_fk REFERENCES bill_payments(id),
        ALTER COLUMN account_id DROP NOT NULL,
        ADD CONSTRAINT vendor_credits_source_check CHECK ((account_id IS NULL) <> (source_bill_payment_id IS NULL))
    `);
  });
}
