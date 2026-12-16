import { and, eq, sql } from "drizzle-orm";
import { folderTemplates, folders, userProjectFolderDefaults, userLoginActivity } from "@shared/schema";
import { folderNamesSchema, type DefaultFolderPreference, type ProjectFolderPreferences } from "@shared/project-folder-defaults";
import type { db } from "./db";

type Database = Pick<typeof db, "select" | "transaction" | "insert">;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export class FolderPreferenceError extends Error {}

export async function migrateUserPreferences(database: Pick<typeof db, "transaction">) {
  await database.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(1938462303)`);
    await tx.execute(sql`
      CREATE TABLE IF NOT EXISTS user_project_folder_defaults (
        user_id varchar PRIMARY KEY CONSTRAINT user_project_folder_defaults_user_id_users_id_fk REFERENCES users(id) ON DELETE CASCADE,
        template_id integer NOT NULL CONSTRAINT user_project_folder_defaults_template_id_folder_templates_id_fk REFERENCES folder_templates(id) ON DELETE CASCADE
      )
    `);
    await tx.execute(sql`
      CREATE TABLE IF NOT EXISTS user_login_activity (
        user_id varchar PRIMARY KEY CONSTRAINT user_login_activity_user_id_users_id_fk REFERENCES users(id) ON DELETE CASCADE,
        last_login_at timestamptz NOT NULL
      )
    `);
    // Backfill only verified historical login events, never activity or account creation dates.
    await tx.execute(sql`
        INSERT INTO user_login_activity (user_id, last_login_at)
        SELECT a.user_id, max(a.created_at) AT TIME ZONE 'UTC'
        FROM audit_logs a INNER JOIN users u ON u.id = a.user_id
        WHERE a.action = 'login' AND a.created_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM user_login_activity l WHERE l.user_id = a.user_id)
        GROUP BY a.user_id
        ON CONFLICT (user_id) DO NOTHING
    `);
  });
}

export async function recordSuccessfulLogin(database: Pick<Database, "insert">, userId: string, at = new Date()) {
  await database.insert(userLoginActivity).values({ userId, lastLoginAt: at })
    .onConflictDoUpdate({
      target: userLoginActivity.userId,
      set: { lastLoginAt: sql`greatest(${userLoginActivity.lastLoginAt}, ${at.toISOString()}::timestamptz)` },
    });
}

export async function getLastLogins(database: Pick<Database, "select">) {
  return await database.select().from(userLoginActivity);
}

export async function getProjectFolderPreferences(database: Pick<Database, "select">, userId: string): Promise<ProjectFolderPreferences> {
  const [preference] = await database.select().from(userProjectFolderDefaults).where(eq(userProjectFolderDefaults.userId, userId));
  const catalog = await database.select().from(folderTemplates)
    .where(eq(folderTemplates.entityType, "project")).orderBy(folderTemplates.name);
  const templates = catalog.flatMap(template => {
    const result = folderNamesSchema.safeParse(template.folderNames);
    return result.success ? [{ id: template.id, name: template.name, folderNames: result.data }] : [];
  });
  return { templateId: templates.some(template => template.id === preference?.templateId) ? preference!.templateId : null, templates };
}

export async function saveProjectFolderPreference(database: Pick<Database, "transaction">, userId: string, preference: DefaultFolderPreference) {
  return database.transaction(async tx => {
    if ("templateId" in preference && preference.templateId === null) {
      await tx.delete(userProjectFolderDefaults).where(eq(userProjectFolderDefaults.userId, userId));
      return;
    }
    let templateId: number;
    if ("templateId" in preference) {
      const [template] = await tx.select().from(folderTemplates)
        .where(and(eq(folderTemplates.id, preference.templateId!), eq(folderTemplates.entityType, "project"))).for("share");
      if (!template || !folderNamesSchema.safeParse(template.folderNames).success) {
        throw new FolderPreferenceError("Select a valid project folder preset.");
      }
      templateId = template.id;
    } else {
      const [template] = await tx.insert(folderTemplates).values({
        name: preference.name, entityType: "project", folderNames: preference.folderNames,
      }).returning();
      templateId = template.id;
    }
    await tx.insert(userProjectFolderDefaults).values({ userId, templateId })
      .onConflictDoUpdate({ target: userProjectFolderDefaults.userId, set: { templateId } });
  });
}

// Runs inside the same transaction as project creation. Existing project folders are untouched.
export async function copyDefaultProjectFolders(tx: Transaction, projectId: number, userId: string) {
  const [template] = await tx.select({ folderNames: folderTemplates.folderNames })
    .from(userProjectFolderDefaults)
    .innerJoin(folderTemplates, eq(userProjectFolderDefaults.templateId, folderTemplates.id))
    .where(and(eq(userProjectFolderDefaults.userId, userId), eq(folderTemplates.entityType, "project")))
    .for("share");
  if (!template) return 0;
  const names = folderNamesSchema.safeParse(template.folderNames);
  if (!names.success) throw new FolderPreferenceError("Your default folder preset is invalid. Update it in Settings.");
  await tx.insert(folders).values(names.data.map(name => ({ projectId, name })));
  return names.data.length;
}
