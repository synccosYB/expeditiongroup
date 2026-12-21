import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { getTableConfig } from "drizzle-orm/pg-core";
import { users, projects, tasks } from "../../shared/schema";

test("task project identity is independent of parent project and employee assignment", async t => {
  process.env.DATABASE_URL = "postgresql://unused:unused@127.0.0.1:1/disposable";
  const { DatabaseStorage } = await import("../storage");
  const { db, pool } = await import("../db");
  const pg = new PGlite();
  const database = drizzle(pg);
  t.mock.method(db, "select", database.select.bind(database));
  t.after(async () => { await pool.end(); await pg.close(); });
  for (const table of [users, projects, tasks]) {
    const { name, columns } = getTableConfig(table);
    const defs = columns.map(c => '"' + c.name + '" ' + (c.enumValues ? "text" : c.getSQLType()));
    await pg.exec("CREATE TABLE " + name + " (" + defs.join(", ") + ")");
  }
  await pg.exec(`
    INSERT INTO projects (id,name,parent_project_id) VALUES (129,'TEST Root',NULL),(135,'TEST Child',129);
    INSERT INTO users (id,first_name) VALUES ('staff','TEST');
    INSERT INTO tasks (id,title,project_id,status,due_date,assignee_id,associate_id)
    VALUES (1,'First',129,'todo',CURRENT_DATE,'staff',9),
           (2,'Second',129,'todo',CURRENT_DATE,NULL,9),
           (3,'Third',135,'todo',CURRENT_DATE,NULL,9);
  `);
  const storage = new DatabaseStorage();
  const all = await storage.getTasks();
  for (const rows of [all, await storage.getOverdueTasks(), await storage.getTasksByAssociateId(9)]) {
    assert.equal(rows.length,3);
    for (const row of rows) {
      assert.equal(row.project?.id,row.projectId);
      assert.equal(row.project?.name,row.projectId === 129 ? "TEST Root" : "TEST Child");
    }
  }
  assert.equal(all.find(r=>r.id===1)?.assignee?.firstName,"TEST");
  assert.equal(all.find(r=>r.id===2)?.assignee,undefined);
});
