import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { projects, folders, folderTemplates, insertProjectSchema } from "@shared/schema";
import { defaultFolderPreferenceSchema } from "@shared/project-folder-defaults";
import { createPermitProject } from "../municipal-permits";
import { getLastLogins, getProjectFolderPreferences, migrateUserPreferences, recordSuccessfulLogin, saveProjectFolderPreference } from "../user-preferences";
import type { db } from "../db";

test("login records are truthful, defaults belong to the creator, and folders copy atomically", async t => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const database = drizzle(pg) as unknown as typeof db;

  await pg.exec(`
    CREATE TABLE users (id varchar PRIMARY KEY);
    INSERT INTO users VALUES ('alice'), ('bob'), ('carol');
    CREATE TABLE audit_logs (user_id varchar, action text, created_at timestamp);
    INSERT INTO audit_logs VALUES ('alice','login','2026-12-10 12:00'), ('alice','login','2026-12-11 12:00'), ('bob','view','2026-12-15 12:00');
  `);
  for (const table of [projects, folderTemplates, folders]) {
    const { name, columns } = getTableConfig(table);
    const definitions = columns.map(column => {
      if (column.primary) return '"id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY';
      const type = column.enumValues ? "text" : column.getSQLType();
      const defaultValue = typeof column.default === "string" ? ` DEFAULT '${column.default}'` : "";
      return `"${column.name}" ${type}${column.notNull ? " NOT NULL" : ""}${defaultValue}`;
    });
    await pg.exec(`CREATE TABLE "${name}" (${definitions.join(", ")})`);
  }

  await migrateUserPreferences(database);
  await migrateUserPreferences(database);
  const historical = await getLastLogins(database);
  assert.equal(historical.length, 1);
  assert.equal(historical[0].userId, "alice");
  assert.equal(historical[0].lastLoginAt.toISOString(), "2026-12-11T12:00:00.000Z");
  await recordSuccessfulLogin(database, "bob", new Date("2026-12-16T14:00:00Z"));
  await recordSuccessfulLogin(database, "bob", new Date("2026-12-16T13:00:00Z"));
  assert.equal((await getLastLogins(database)).find(l => l.userId === "bob")?.lastLoginAt.toISOString(), "2026-12-16T14:00:00.000Z");
  assert.equal((await getLastLogins(database)).some(l => l.userId === "carol"), false);

  assert.equal(defaultFolderPreferenceSchema.safeParse({ name: "Duplicate", folderNames: ["Plans", " plans "] }).success, false);
  assert.equal(defaultFolderPreferenceSchema.safeParse({ name: "Empty", folderNames: [] }).success, false);
  await saveProjectFolderPreference(database, "alice", { name: "Alice preset", folderNames: ["Plans", "Permits"] });
  await saveProjectFolderPreference(database, "bob", { name: "Bob preset", folderNames: ["Billing"] });
  const alice = await getProjectFolderPreferences(database, "alice");
  const bob = await getProjectFolderPreferences(database, "bob");
  assert.notEqual(alice.templateId, bob.templateId);
  assert.equal((await getProjectFolderPreferences(database, "carol")).templateId, null);

  const projectData = (name: string) => insertProjectSchema.parse({ clientId: 1, name });
  const getFolders = async (id: number) => (await database.select().from(folders).where(eq(folders.projectId, id))).map(f => f.name).sort();
  const p1 = await createPermitProject(database, projectData("Alice project"), "alice");
  const p2 = await createPermitProject(database, projectData("Bob project"), "bob");
  const p3 = await createPermitProject(database, projectData("No preference"), "carol");
  const p4 = await createPermitProject(database, projectData("Opt-out"));
  assert.equal(p1.defaultFolderCount, 2);
  assert.deepEqual(await getFolders(p1.id), ["Permits", "Plans"]);
  assert.deepEqual(await getFolders(p2.id), ["Billing"]);
  assert.deepEqual(await getFolders(p3.id), []);
  assert.deepEqual(await getFolders(p4.id), []);

  await saveProjectFolderPreference(database, "alice", { templateId: bob.templateId });
  const p5 = await createPermitProject(database, projectData("New preference"), "alice");
  assert.deepEqual(await getFolders(p5.id), ["Billing"]);
  assert.deepEqual(await getFolders(p1.id), ["Permits", "Plans"]);
  await saveProjectFolderPreference(database, "alice", { templateId: null });
  assert.equal((await getProjectFolderPreferences(database, "alice")).templateId, null);
  const [associate] = await database.insert(folderTemplates).values({ name: "Associate", entityType: "associate", folderNames: ["Other"] }).returning();
  await assert.rejects(saveProjectFolderPreference(database, "alice", { templateId: associate.id }), /valid project/);

  // A failure inserting folders must roll back the new project instead of leaving a partial project.
  await saveProjectFolderPreference(database, "alice", { templateId: bob.templateId });
  await pg.exec("ALTER TABLE folders ADD CONSTRAINT reject_billing CHECK (name <> 'Billing') NOT VALID");
  const before = (await database.select().from(projects)).length;
  await assert.rejects(createPermitProject(database, projectData("Must roll back"), "alice"));
  assert.equal((await database.select().from(projects)).length, before);
  await database.delete(folderTemplates).where(eq(folderTemplates.id, bob.templateId!));
  assert.equal((await getProjectFolderPreferences(database, "alice")).templateId, null);
  assert.equal((await getProjectFolderPreferences(database, "bob")).templateId, null);
  assert.equal((await getProjectFolderPreferences(database, "alice")).templates.some(t => t.id === bob.templateId), false);
  assert.deepEqual(await getFolders(p2.id), ["Billing"]);
  assert.deepEqual(await getFolders(p5.id), ["Billing"]);
  assert.deepEqual(await getFolders(p1.id), ["Permits", "Plans"]);
  const p6 = await createPermitProject(database, projectData("After preset deletion"), "bob");
  assert.deepEqual(await getFolders(p6.id), []);
});
