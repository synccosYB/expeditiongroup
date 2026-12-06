import { and, eq, sql } from "drizzle-orm";
import {
  associates, checklistInstances, checklistTemplates, projects,
  type Associate, type InsertAssociate, type InsertChecklistTemplate, type InsertProject,
} from "@shared/schema";
import { permitChecklistItemsSchema } from "@shared/municipal-permits";
import type { db } from "./db";

type Database = Pick<typeof db, "transaction">;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export class MunicipalWorkflowError extends Error {}

async function requireMunicipality(tx: Transaction, id: number) {
  const [municipality] = await tx.select({ name: associates.name })
    .from(associates)
    .where(and(eq(associates.id, id), eq(associates.type, "municipality")))
    .for("share");
  if (!municipality) throw new MunicipalWorkflowError("Select an existing municipality.");
  return municipality;
}

async function projectMunicipality(tx: Transaction, project: Partial<InsertProject>) {
  if (project.municipalityId === undefined) return {};
  if (project.municipalityId === null) return { municipality: project.municipality ?? null };
  return { municipality: (await requireMunicipality(tx, project.municipalityId)).name };
}

export async function createPermitProject(database: Database, project: InsertProject) {
  return database.transaction(async (tx) => {
    const [created] = await tx.insert(projects)
      .values({ ...project, ...await projectMunicipality(tx, project) }).returning();
    if (created.municipalityId === null || !created.permitType) return created;

    const [template] = await tx.select().from(checklistTemplates)
      .where(and(
        eq(checklistTemplates.municipalityId, created.municipalityId),
        sql`lower(${checklistTemplates.permitType}) = lower(${created.permitType})`,
      )).for("share");
    if (!template) return created;

    const items = permitChecklistItemsSchema.parse(template.items)
      .map((item) => ({ ...item, completed: false }));
    const [checklist] = await tx.insert(checklistInstances).values({
      projectId: created.id,
      templateId: template.id,
      name: template.name,
      items,
    }).returning({ id: checklistInstances.id });
    return { ...created, defaultChecklistId: checklist.id };
  });
}

export async function updatePermitProject(database: Database, id: number, project: Partial<InsertProject>) {
  return database.transaction(async (tx) => {
    const [updated] = await tx.update(projects)
      .set({ ...project, ...await projectMunicipality(tx, project), updatedAt: new Date() })
      .where(eq(projects.id, id)).returning();
    return updated;
  });
}

async function validateAssociate(tx: Transaction, fields: Partial<InsertAssociate>, previous?: Associate) {
  const type = fields.type ?? previous?.type;
  const parent = fields.parentAssociateId === undefined ? previous?.parentAssociateId : fields.parentAssociateId;
  if (parent != null) {
    if (type === "municipality" || parent === previous?.id) {
      throw new MunicipalWorkflowError("A municipality cannot be listed as a department.");
    }
    await requireMunicipality(tx, parent);
  }

  if (previous?.type === "municipality" && type !== "municipality") {
    const { rows } = await tx.execute(sql`
      SELECT EXISTS (SELECT 1 FROM associates WHERE parent_associate_id = ${previous.id})
        OR EXISTS (SELECT 1 FROM projects WHERE municipality_id = ${previous.id})
        OR EXISTS (SELECT 1 FROM checklist_templates WHERE municipality_id = ${previous.id})
        AS linked
    `);
    if (rows[0]?.linked) {
      throw new MunicipalWorkflowError("This municipality is linked to departments, projects, or checklist defaults.");
    }
  }
}

export async function createMunicipalAssociate(database: Database, fields: InsertAssociate) {
  return database.transaction(async (tx) => {
    await validateAssociate(tx, fields);
    const [created] = await tx.insert(associates).values(fields).returning();
    return created;
  });
}

export async function updateMunicipalAssociate(database: Database, id: number, fields: Partial<InsertAssociate>) {
  return database.transaction(async (tx) => {
    const [current] = await tx.select().from(associates).where(eq(associates.id, id)).for("update");
    if (!current) return undefined;
    await validateAssociate(tx, fields, current);
    const [updated] = await tx.update(associates).set({ ...fields, updatedAt: new Date() })
      .where(eq(associates.id, id)).returning();
    return updated;
  });
}

async function validateDefault(tx: Transaction, template: Partial<InsertChecklistTemplate>) {
  if (template.municipalityId == null && template.permitType == null) return;
  if (template.municipalityId == null || template.permitType == null) {
    throw new MunicipalWorkflowError("A default checklist needs both a municipality and a permit type.");
  }
  if (!template.name?.trim()) throw new MunicipalWorkflowError("Enter a checklist name.");
  permitChecklistItemsSchema.parse(template.items);
  await requireMunicipality(tx, template.municipalityId);
}

export async function createPermitTemplate(database: Database, template: InsertChecklistTemplate) {
  return database.transaction(async (tx) => {
    await validateDefault(tx, template);
    const [created] = await tx.insert(checklistTemplates).values(template).returning();
    return created;
  });
}

export async function updatePermitTemplate(database: Database, id: number, template: Partial<InsertChecklistTemplate>) {
  return database.transaction(async (tx) => {
    const [previous] = await tx.select().from(checklistTemplates).where(eq(checklistTemplates.id, id)).for("update");
    if (!previous) return undefined;
    await validateDefault(tx, { ...previous, ...template });
    const [updated] = await tx.update(checklistTemplates).set({ ...template, updatedAt: new Date() })
      .where(eq(checklistTemplates.id, id)).returning();
    return updated;
  });
}
