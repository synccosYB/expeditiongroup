import { copyDefaultProjectFolders } from "./user-preferences";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  documents, associates, checklistInstances, checklistTemplates, projects,
  type Associate, type InsertAssociate, type InsertChecklistTemplate, type InsertProject,
} from "@shared/schema";
import { findPermitDefault, permitChecklistItemsSchema, permitTypeKey } from "@shared/municipal-permits";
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

async function copyPermitDefault(tx: Transaction, project: typeof projects.$inferSelect) {
    if (project.municipalityId === null || !project.permitType) return undefined;
    const templates = await tx.select().from(checklistTemplates)
      .where(eq(checklistTemplates.municipalityId, project.municipalityId)).for("share");
    const template = findPermitDefault(templates, project.permitType);
    if (!template) return undefined;

    // The caller holds the project row lock (or has just inserted it).
    // Never overwrite or reset a previously copied checklist.
    const [existing] = await tx.select({ id: checklistInstances.id }).from(checklistInstances)
      .where(and(eq(checklistInstances.projectId, project.id), eq(checklistInstances.templateId, template.id)));
    if (existing) return { id: existing.id, created: false };

    const items = permitChecklistItemsSchema.parse(template.items)
      .map((item) => ({ ...item, completed: false }));
    const [checklist] = await tx.insert(checklistInstances).values({
      projectId: project.id,
      templateId: template.id,
      name: template.name,
      items,
    }).returning({ id: checklistInstances.id });
    return { id: checklist.id, created: true };
}

export async function createPermitProject(database: Database, project: InsertProject, defaultFoldersUserId?: string) {
  return database.transaction(async (tx) => {
    const [created] = await tx.insert(projects)
      .values({ ...project, ...await projectMunicipality(tx, project) }).returning();
    const checklist = await copyPermitDefault(tx, created);
    const defaultFolderCount = defaultFoldersUserId
      ? await copyDefaultProjectFolders(tx, created.id, defaultFoldersUserId) : 0;
    return { ...created, ...(checklist ? { defaultChecklistId: checklist.id } : {}),
      ...(defaultFolderCount ? { defaultFolderCount } : {}) };
  });
}

export async function updatePermitProject(database: Database, id: number, project: Partial<InsertProject>) {
  return database.transaction(async (tx) => {
    const [updated] = await tx.update(projects)
      .set({ ...project, ...await projectMunicipality(tx, project), updatedAt: new Date() })
      .where(eq(projects.id, id)).returning();
    if (!updated) return undefined;
    const checklist = project.municipalityId !== undefined || project.permitType !== undefined
      ? await copyPermitDefault(tx, updated) : undefined;
    return checklist?.created ? { ...updated, defaultChecklistId: checklist.id } : updated;
  });
}

export async function applyPermitDefault(database: Database, id: number) {
  return database.transaction(async (tx) => {
    const [project] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
    if (!project) return undefined;
    const checklist = await copyPermitDefault(tx, project);
    if (!checklist) throw new MunicipalWorkflowError("No default checklist matches this project's municipality and permit type.");
    return checklist;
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

  if (previous?.parentAssociateId && parent == null && type !== "municipality") {
    const [linked] = await tx.select().from(checklistTemplates).where(eq(checklistTemplates.municipalityId, previous.id));
    if (linked) throw new MunicipalWorkflowError("Remove department defaults before unlinking this department.");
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

async function validateDefault(tx: Transaction, template: Partial<InsertChecklistTemplate>, previous?: typeof checklistTemplates.$inferSelect) {
  if (template.municipalityId == null && template.permitType == null) return;
  if (template.municipalityId == null || template.permitType == null) {
    throw new MunicipalWorkflowError("A default checklist needs both a municipality and a permit type.");
  }
  if (!template.name?.trim()) throw new MunicipalWorkflowError("Enter a checklist name.");
  const items = permitChecklistItemsSchema.parse(template.items);
  const [owner] = await tx.select().from(associates).where(eq(associates.id, template.municipalityId)).for("share");
  if (!owner || (owner.type !== "municipality" && !owner.parentAssociateId)) {
    throw new MunicipalWorkflowError("Select an existing municipality or linked department.");
  }
  const refs = new Set(items.flatMap(item => item.referenceId ? [item.referenceId] : []));
  if (refs.size) {
    const files = await tx.select({ id: documents.id }).from(documents)
      .where(and(eq(documents.associateId, owner.id), inArray(documents.id, Array.from(refs))));
    if (files.length !== refs.size) throw new MunicipalWorkflowError("Choose reference documents from this associate.");
  }
  if (previous?.municipalityId === template.municipalityId && previous.permitType != null &&
      permitTypeKey(previous.permitType) === permitTypeKey(template.permitType)) return;
  // Serialize changes to default labels within a municipality, so equivalent
  // permit labels cannot race each other into separate templates.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(1938462302, ${template.municipalityId})`);
  const existing = await tx.select().from(checklistTemplates)
    .where(eq(checklistTemplates.municipalityId, template.municipalityId));
  if (existing.some(t => t.id !== previous?.id && t.permitType != null &&
      permitTypeKey(t.permitType) === permitTypeKey(template.permitType!))) {
    throw new MunicipalWorkflowError("This municipality already has a default checklist for that permit type. Edit the existing checklist.");
  }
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
    await validateDefault(tx, { ...previous, ...template }, previous);
    const [updated] = await tx.update(checklistTemplates).set({ ...template, updatedAt: new Date() })
      .where(eq(checklistTemplates.id, id)).returning();
    return updated;
  });
}
