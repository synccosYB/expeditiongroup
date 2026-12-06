import { sql } from "drizzle-orm";
import type { db } from "./db";

export async function migrateMunicipalSchema(database: Pick<typeof db, "transaction">) {
  await database.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(1938462301)`);
    const { rows } = await tx.execute(sql`
      SELECT to_regclass('checklist_templates_municipal_default_idx') IS NOT NULL AS installed
    `);
    if (rows[0]?.installed) return;

    await tx.execute(sql`ALTER TYPE associate_type ADD VALUE IF NOT EXISTS 'municipality'`);
    await tx.execute(sql`
      ALTER TABLE associates ADD COLUMN IF NOT EXISTS parent_associate_id integer
        CONSTRAINT associates_parent_associate_id_associates_id_fk REFERENCES associates(id)
    `);
    await tx.execute(sql`
      ALTER TABLE projects
        ADD COLUMN IF NOT EXISTS municipality_id integer
          CONSTRAINT projects_municipality_id_associates_id_fk REFERENCES associates(id),
        ADD COLUMN IF NOT EXISTS permit_type varchar(100)
    `);
    await tx.execute(sql`
      ALTER TABLE checklist_templates
        ADD COLUMN IF NOT EXISTS municipality_id integer
          CONSTRAINT checklist_templates_municipality_id_associates_id_fk REFERENCES associates(id),
        ADD COLUMN IF NOT EXISTS permit_type varchar(100),
        ADD CONSTRAINT checklist_templates_municipal_default_pair
          CHECK ((municipality_id IS NULL) = (permit_type IS NULL))
    `);
    await tx.execute(sql`
      CREATE UNIQUE INDEX checklist_templates_municipal_default_idx
        ON checklist_templates (municipality_id, lower(permit_type)) WHERE municipality_id IS NOT NULL
    `);

    // Preserve project copies when their source template is deleted.
    await tx.execute(sql`
      DO $$
      DECLARE fk_name text;
      BEGIN
        SELECT conname INTO fk_name FROM pg_constraint
          WHERE conrelid = 'checklist_instances'::regclass
            AND confrelid = 'checklist_templates'::regclass AND contype = 'f';
        IF fk_name IS NOT NULL THEN
          EXECUTE format('ALTER TABLE checklist_instances DROP CONSTRAINT %I', fk_name);
        END IF;
        ALTER TABLE checklist_instances ADD CONSTRAINT checklist_instances_template_id_checklist_templates_id_fk
          FOREIGN KEY (template_id) REFERENCES checklist_templates (id) ON DELETE SET NULL;
      END $$;
    `);
  });
}
