import { sql } from "drizzle-orm";
import type { db } from "./db";

// Only migrate the explicitly identified local government records. Preserve IDs,
// contact details, existing links and any manually assigned parent.
const legacyMunicipalities = [
  { name: "Town of Ramapo", departments: ["Town of Ramapo - Building Dept", "Town of Ramapo - Public Works", "Town of Ramapo Assessor's Office"] },
  { name: "Town of Clarkstown", departments: ["Town of Clarkstown - Engineering department", "Town Of Clarkstown Assessors office", "Town of Clarkstown - Highway Department"] },
  { name: "Town of Haverstraw", departments: ["Town Of Haverstraw - Building dept"] },
  { name: "Rockland County", departments: ["Rockland County Office of Buildings and Codes", "Rockland County Planning Department", "Rockland County Fire & Emergency Services", "Rockland County - Department Of Health", "Rockland County - Highway Department"] },
  ...["Village of Nyack", "Village Of Airmont", "Village Of Spring Valley", "Village of Pomona", "Village of Montebello", "Village Of Suffern", "Village of New Hempstead", "Village of Chesnut Ridge", "Village of weslly hills"].map(name => ({ name, departments: [] })),
];

export async function migrateLegacyMunicipalities(database: Pick<typeof db, "transaction">) {
  await database.transaction(async tx => {
    await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(1938462301)`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS municipal_data_migrations (name text PRIMARY KEY)`);
    const { rows: applied } = await tx.execute(sql`SELECT name FROM municipal_data_migrations WHERE name = 'legacy-associates-v1'`);
    if (applied.length) return;

    for (const group of legacyMunicipalities) {
      const { rows: parents } = await tx.execute(sql`
        SELECT id, type FROM associates WHERE lower(trim(name)) = lower(${group.name})
        AND parent_associate_id IS NULL
      `);
      if (parents.length > 1) continue; // ambiguous: leave for manual review
      let parentId = parents[0]?.id as number | undefined;
      if (parentId !== undefined) {
        if (parents[0].type !== "municipality" && parents[0].type !== "village_contact") continue;
        await tx.execute(sql`UPDATE associates SET type = 'municipality' WHERE id = ${parentId}`);
      } else {
        if (!group.departments.length) continue;
        const { rows: departments } = await tx.execute(sql`
          SELECT id FROM associates WHERE type = 'village_contact' AND parent_associate_id IS NULL
          AND lower(trim(name)) IN (${sql.join(group.departments.map(name => sql`lower(${name})`), sql`, `)})
        `);
        if (!departments.length) continue;
        const { rows: inserted } = await tx.execute(sql`INSERT INTO associates (name, type) VALUES (${group.name}, 'municipality') RETURNING id`);
        parentId = inserted[0].id as number;
      }
      if (group.departments.length) {
        await tx.execute(sql`
          UPDATE associates SET parent_associate_id = ${parentId} WHERE type = 'village_contact'
          AND parent_associate_id IS NULL
          AND lower(trim(name)) IN (${sql.join(group.departments.map(name => sql`lower(${name})`), sql`, `)})
        `);
      }
      await tx.execute(sql`
        UPDATE projects SET municipality_id = ${parentId}
        WHERE municipality_id IS NULL AND lower(trim(municipality)) = lower(${group.name})
      `);
    }
    await tx.execute(sql`INSERT INTO municipal_data_migrations (name) VALUES ('legacy-associates-v1')`);
  });
}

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
