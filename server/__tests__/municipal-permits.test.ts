import { associateLinks } from "../associate-links";
import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  associates, checklistInstances, checklistTemplates, insertChecklistTemplateSchema,
  insertProjectSchema, projects,
} from "../../shared/schema";
import { migrateLegacyMunicipalities, migrateMunicipalSchema } from "../municipal-schema";
import {
  applyPermitDefault, createMunicipalAssociate, createPermitProject, createPermitTemplate,
  updateMunicipalAssociate, updatePermitProject, updatePermitTemplate,
} from "../municipal-permits";

test("municipal workflows on an existing database", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const database = drizzle(pg);
  const serviceDb = database as unknown as Parameters<typeof createPermitProject>[0];

  await pg.exec("CREATE TYPE associate_type AS ENUM ('engineer', 'village_contact')");
  const newColumns = new Set(["parent_associate_id", "municipality_id", "permit_type"]);
  for (const table of [associates, projects, checklistTemplates, checklistInstances]) {
    const { name, columns } = getTableConfig(table);
    const definitions = columns.filter((column) => !newColumns.has(column.name)).map((column) => {
      if (column.primary) return '"id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY';
      if (column.name === "type") return '"type" associate_type NOT NULL';
      if (column.name === "template_id") return '"template_id" integer REFERENCES checklist_templates (id)';
      const type = column.enumValues ? "text" : column.getSQLType();
      const defaultValue = typeof column.default === "string" ? ` DEFAULT '${column.default}'` : "";
      return `"${column.name}" ${type}${column.notNull ? " NOT NULL" : ""}${defaultValue}`;
    });
    await pg.exec(`CREATE TABLE "${name}" (${definitions.join(", ")})`);
  }

  await pg.exec(`
    INSERT INTO projects (client_id, name, municipality) VALUES (1, 'Existing project', 'Legacy municipality');
    INSERT INTO associates (name, type, email) VALUES ('Building Department', 'village_contact', 'building@example.test');
    INSERT INTO checklist_templates (name, items) VALUES ('Legacy template', '[]');
    INSERT INTO checklist_instances (project_id, template_id, name, items) VALUES (1, 1, 'Existing checklist', '[]');
  `);
  await migrateMunicipalSchema(serviceDb);
  await migrateMunicipalSchema(serviceDb);

  const ramapo = await createMunicipalAssociate(serviceDb, { name: "Town of Ramapo", type: "municipality" });
  const other = await createMunicipalAssociate(serviceDb, { name: "Other Town", type: "municipality" });
  const department = await updateMunicipalAssociate(serviceDb, 1, { parentAssociateId: ramapo.id });
  assert.equal(department?.parentAssociateId, ramapo.id);
  assert.equal(department?.email, "building@example.test");
  const clerk = await createMunicipalAssociate(serviceDb, {
    name: "Clerk's Office", type: "village_contact", parentAssociateId: ramapo.id,
  });
  assert.equal(clerk.parentAssociateId, ramapo.id);
  await assert.rejects(updateMunicipalAssociate(serviceDb, ramapo.id, { parentAssociateId: other.id }), /cannot be listed/);
  await assert.rejects(updateMunicipalAssociate(serviceDb, ramapo.id, { type: "engineer" }), /still linked|is linked/);
  await assert.rejects(createMunicipalAssociate(serviceDb, { name: "Subdepartment", type: "engineer", parentAssociateId: clerk.id }), /existing municipality/);

  const template = await createPermitTemplate(serviceDb, insertChecklistTemplateSchema.parse({
    municipalityId: ramapo.id, permitType: "Road  Opening", name: "Road opening documents",
    items: [{ id: "site-plan", text: "Site plan", completed: true }, { id: "insurance", text: "Insurance certificate" }],
  }));
  await assert.rejects(createPermitTemplate(serviceDb, {
    municipalityId: ramapo.id, permitType: "road opening", name: "Duplicate", items: template.items,
  }));
  await assert.rejects(createPermitTemplate(serviceDb, {
    municipalityId: ramapo.id, permitType: "Road Opening Permit", name: "Alias duplicate", items: template.items,
  }), /already has a default/);
  await assert.rejects(createPermitTemplate(serviceDb, {
    municipalityId: ramapo.id, permitType: "Building", name: "Empty", items: [],
  }));
  await pg.exec(`
    CREATE TABLE documents (id integer, associate_id integer, file_name text);
    CREATE TABLE folders (associate_id integer, name text);
    CREATE TABLE notes (id integer, associate_id integer, project_id integer);
    CREATE TABLE tasks (id integer, title text, project_id integer, related_associate_id integer, associate_id integer);
    CREATE TABLE project_associates (project_id integer, associate_id integer);
    INSERT INTO documents VALUES (11, ${clerk.id}, 'Sample.pdf');
  `);
  const dept = await createPermitTemplate(serviceDb, {
    municipalityId: clerk.id, permitType: "Building", name: "Clerk forms",
    items: [{ id: "form", kind: "document", text: "Signed form", referenceId: 11 }],
  });
  await assert.rejects(updateMunicipalAssociate(serviceDb, clerk.id, { parentAssociateId: null }), /department defaults/);
  await assert.rejects(createPermitTemplate(serviceDb, {
    municipalityId: other.id, permitType: "Building", name: "Wrong reference", items: dept.items,
  }), /reference documents/);
  const dependencies = (id: number) => associateLinks(database as unknown as Parameters<typeof associateLinks>[0], id);
  assert.deepEqual((await dependencies(clerk.id)).map(d => d.label), ["Default checklist · Clerk forms", "Document · Sample.pdf"]);
  assert.deepEqual(await dependencies(other.id), []);
  const standalone = await createMunicipalAssociate(serviceDb, { name: "Standalone", type: "engineer" });
  await assert.rejects(createPermitTemplate(serviceDb, {
    municipalityId: standalone.id, permitType: "Building", name: "Invalid municipality", items: template.items,
  }), /existing municipality/);

  const create = (name: string, municipalityId: number, permitType: string) =>
    createPermitProject(serviceDb, insertProjectSchema.parse({ clientId: 1, name, municipalityId, permitType }));

  const matched = await create("Road project", ramapo.id, " ROAD OPENING ");
  assert.ok((await dependencies(ramapo.id)).some(d => d.href === "/projects/" + matched.id));
  await pg.exec(`
    INSERT INTO project_associates VALUES (${matched.id}, ${ramapo.id});
    INSERT INTO tasks VALUES (1, 'Inspect', ${matched.id}, NULL, ${ramapo.id}), (2, 'Review', ${matched.id}, ${clerk.id}, NULL);
  `);
  assert.equal((await dependencies(ramapo.id)).filter(d => d.label.startsWith("Project")).length, 1);
  assert.ok((await dependencies(ramapo.id)).some(d => d.label === "Task · Inspect"));
  assert.ok((await dependencies(clerk.id)).some(d => d.label === "Task · Review"));
  assert.equal(matched.municipality, "Town of Ramapo");
  assert.ok("defaultChecklistId" in matched);
  const [copy] = await database.select().from(checklistInstances).where(eq(checklistInstances.projectId, matched.id));
  assert.equal(copy.name, template.name);
  assert.equal(copy.templateId, template.id);
  assert.deepEqual(copy.items, [
    { id: "site-plan", text: "Site plan", completed: false },
    { id: "insurance", text: "Insurance certificate", completed: false },
  ]);
  const otherMunicipality = await create("Different municipality", other.id, "Road Opening");
  const otherPermit = await create("Different permit", ramapo.id, "Demolition");
  for (const project of [otherMunicipality, otherPermit]) {
    assert.equal("defaultChecklistId" in project, false);
  }

  await updatePermitTemplate(serviceDb, template.id, {
    items: [{ id: "revised", text: "Updated site plan", completed: false }],
  });
  await updatePermitProject(serviceDb, matched.id, { permitType: "Demolition" });
  const [unchanged] = await database.select().from(checklistInstances).where(eq(checklistInstances.id, copy.id));
  assert.deepEqual(unchanged.items, copy.items);
  await updatePermitProject(serviceDb, 1, { name: "Edited legacy project" });
  const [legacy] = await database.select().from(projects).where(eq(projects.id, 1));
  assert.equal(legacy.municipality, "Legacy municipality");

  const existing = await updatePermitProject(serviceDb, otherPermit.id, { permitType: "Road Opening Permit" });
  assert.ok(existing && "defaultChecklistId" in existing);
  const result = await applyPermitDefault(serviceDb, otherPermit.id);
  assert.equal(result?.created, false);
  const copies = await database.select().from(checklistInstances).where(eq(checklistInstances.projectId, otherPermit.id));
  assert.equal(copies.length, 1);
  assert.deepEqual(copies[0].items, [{ id: "revised", text: "Updated site plan", completed: false }]);
  await updatePermitProject(serviceDb, otherPermit.id, { permitType: "Road Opening" });
  const repeated = await database.select().from(checklistInstances).where(eq(checklistInstances.projectId, otherPermit.id));
  assert.equal(repeated.length, 1);
  const legacyApplied = await updatePermitProject(serviceDb, 1, { municipalityId: ramapo.id, permitType: "Road Opening" });
  assert.ok(legacyApplied && "defaultChecklistId" in legacyApplied);
  await assert.rejects(applyPermitDefault(serviceDb, otherMunicipality.id), /No default checklist/);

  await pg.exec("ALTER TABLE checklist_instances ADD CONSTRAINT reject_new_checklist CHECK (id < 0) NOT VALID");
  await assert.rejects(create("Must roll back", ramapo.id, "Road Opening"));
  const failedProjects = await database.select().from(projects).where(eq(projects.name, "Must roll back"));
  assert.equal(failedProjects.length, 0);

  await pg.exec("ALTER TABLE checklist_instances DROP CONSTRAINT reject_new_checklist");
  await database.delete(checklistTemplates).where(eq(checklistTemplates.id, template.id));
  const [detached] = await database.select().from(checklistInstances).where(eq(checklistInstances.id, copy.id));
  assert.equal(detached.templateId, null);
  assert.deepEqual(detached.items, copy.items);

  const legacyVillage = await createMunicipalAssociate(serviceDb, { name: "Village of Nyack", type: "village_contact", email: "village@example.test" });
  const legacyDepartment = await createMunicipalAssociate(serviceDb, { name: "Town of Ramapo - Public Works", type: "village_contact" });
  const legacyProject = await createPermitProject(serviceDb, { clientId: 1, name: "Nyack job", municipality: "village of nyack" });
  await migrateLegacyMunicipalities(serviceDb);
  const [promoted] = await database.select().from(associates).where(eq(associates.id, legacyVillage.id));
  assert.equal(promoted.type, "municipality");
  assert.equal(promoted.email, "village@example.test");
  const [linkedDepartment] = await database.select().from(associates).where(eq(associates.id, legacyDepartment.id));
  assert.equal(linkedDepartment.parentAssociateId, ramapo.id);
  const [linkedProject] = await database.select().from(projects).where(eq(projects.id, legacyProject.id));
  assert.equal(linkedProject.municipalityId, legacyVillage.id);
  await updateMunicipalAssociate(serviceDb, legacyDepartment.id, { parentAssociateId: null });
  await migrateLegacyMunicipalities(serviceDb);
  const [unlinked] = await database.select().from(associates).where(eq(associates.id, legacyDepartment.id));
  assert.equal(unlinked.parentAssociateId, null);
});
