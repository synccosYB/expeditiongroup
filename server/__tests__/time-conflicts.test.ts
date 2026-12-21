import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { getTableConfig } from "drizzle-orm/pg-core";
import { timeLogs, timeEntries } from "../../shared/schema";
import { checkWorkTime, TimeConflictError } from "../time-conflicts";

test("cross-project previews and atomic saves use the same owner and interval", async t => {
  process.env.DATABASE_URL = "postgresql://unused:unused@127.0.0.1:1/disposable";
  const { DatabaseStorage } = await import("../storage");
  const { db, pool } = await import("../db");
  const pg = new PGlite();
  const database = drizzle(pg);
  t.mock.method(db, "transaction", database.transaction.bind(database));
  t.mock.method(db, "execute", database.execute.bind(database));
  t.after(async () => { await pool.end(); await pg.close(); });
  for (const table of [timeLogs, timeEntries]) {
    const { name, columns } = getTableConfig(table);
    const definitions = columns.map(c => c.primary ? "id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY"
      : '"' + c.name + '" ' + (c.enumValues ? "text" : c.getSQLType()));
    await pg.exec("CREATE TABLE " + name + " (" + definitions.join(", ") + ")");
  }
  await pg.exec(`CREATE TABLE projects(id int, name text, address text);
    INSERT INTO projects VALUES (1,'TEST A',null),(2,'TEST B',null);
    CREATE TABLE tasks(id int, title text);
    INSERT INTO tasks VALUES (8, 'TEST checklist');`);
  const store = new DatabaseStorage();
  const date = new Date("2026-12-21T12:00:00Z");
  const work = { userId:"staff", date, startTime:"09:05", endTime:"10:05" };
  const log = { ...work, projectId:1, taskDescription:"TEST permit", totalHours:"1" };
  const entry = { ...work, projectId:2, taskId:8, totalMinutes:60, isBillable:false };
  const conflict = (e: unknown) => e instanceof TimeConflictError && e.status === 409;
  const [one, two] = await Promise.allSettled([store.createTimeLog(log),store.createTimeEntry(entry)]);
  assert.equal(one.status, "fulfilled");
  assert.ok(two.status === "rejected" && conflict(two.reason));
  const preview = await checkWorkTime(db, "staff", { date,startTime:"09:00",endTime:"09:10" });
  assert.match(preview[0], /TEST A.*TEST permit.*9:05 AM.*10:05 AM.*#1/);
  await assert.rejects(store.createTimeEntry({...entry,startTime:"09:10",endTime:"09:15"}),conflict);
  await assert.rejects(store.createTimeLog({...log,startTime:"09:00",endTime:"11:00"}),conflict);
  await assert.rejects(store.createTimeLog({...log,endTime:null}),TimeConflictError);
  await assert.rejects(store.createTimeEntry({...entry,startTime:"10:05"}),TimeConflictError);
  await store.createTimeEntry({...entry,userId:"someone-else"});
  const next = await store.createTimeEntry({...entry,startTime:"10:05",endTime:"11:05"});
  assert.deepEqual(await checkWorkTime(db,"admin",work,{source:"log",id:1}),[]);
  await store.updateTimeLog(1,{endTime:"10:05"});
  await assert.rejects(store.updateTimeEntry(next.id,{startTime:"09:55"}),conflict);
  await assert.rejects(store.updateTimeLog(1,{endTime:"10:10"}),conflict);
  const both = await checkWorkTime(db,"staff",{date,startTime:"09:55",endTime:"10:10"});
  assert.equal(both.length,2);
  assert.match(both[1],/TEST B.*TEST checklist/);
  await store.createTimeLog({...log,startTime:"23:45",endTime:"00:45"});
  await assert.rejects(store.createTimeEntry({...entry,date:new Date("2026-12-22"),startTime:"00:30",endTime:"01:30"}),conflict);
  await store.createTimeEntry({...entry,date:new Date("2026-12-22"),startTime:"00:45",endTime:"01:45"});
  assert.equal((await pg.query("SELECT * FROM time_logs")).rows.length,2);
  assert.equal((await pg.query("SELECT * FROM time_entries")).rows.length,3);
});
