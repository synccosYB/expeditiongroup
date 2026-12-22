import test from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pg-proxy";
import { invoices, projects } from "../../shared/schema";

test("invoice joins preserve root and child projects and allow unassigned invoices", async () => {
  const columns = Object.keys(getTableColumns(projects));
  const db = drizzle(async () => ({
    rows: [1, 2, null].map((id) => {
      const project: Record<string, unknown> = {
        id, parentProjectId: id === 2 ? 1 : null, name: id ? "Site " + id : null,
      };
      return [id, ...columns.map(key => project[key] ?? null)];
    }),
  }));
  const rows = await db.select({ projectId: invoices.projectId, project: getTableColumns(projects) })
    .from(invoices).leftJoin(projects, eq(invoices.projectId, projects.id));
  assert.deepEqual(rows.map(row => row.project?.name ?? null), ["Site 1", "Site 2", null]);
  assert.equal(rows[2].project, null);
});
