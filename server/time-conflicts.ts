import { sql } from "drizzle-orm";
import type { db } from "./db";
import { timeProjectLabel } from "../shared/work-duration";

type Reader = Pick<typeof db, "execute">;
type Range = { date?: Date | null; startTime?: string | null; endTime?: string | null };
type Existing = { source: "log" | "entry"; id: number };
export class TimeConflictError extends Error {
  constructor(public status: number, message: string, public conflicts: string[] = []) { super(message); }
}

function minutes(value?: string | null) {
  const m = value?.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::00)?$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function clock(value: number) {
  return (Math.floor(value/60)%12 || 12) + ":" + String(value%60).padStart(2,"0") + (value < 720 ? " AM" : " PM");
}
function interval(day: string, from?: string | null, to?: string | null) {
  const start = minutes(from), end = minutes(to);
  if (start === null || end === null || start === end) return null;
  const base = Date.parse(day + "T00:00:00Z") / 60000;
  return { start: base + start, end: base + end + (end < start ? 1440 : 0),
    label: day.slice(5).replace("-", "/") + "/" + day.slice(0,4) + " · " + clock(start) + "–" + clock(end) + (end < start ? " next day" : "") };
}

// Lock only during writes. An admin editing another person's row checks that owner's schedule.
export async function checkWorkTime(reader: Reader, actor: string, patch: Range, edit?: Existing, writing = false) {
  let owner = actor;
  let day = patch.date?.toISOString().slice(0,10);
  let start = patch.startTime, end = patch.endTime;
  if (edit) {
    const table = edit.source === "log" ? sql`time_logs` : sql`time_entries`;
    const [row] = (await reader.execute(sql`
      SELECT user_id, date::date::text AS day, start_time, end_time FROM ${table}
      WHERE id = ${edit.id} ${writing ? sql`FOR UPDATE` : sql``}`)).rows;
    if (!row) throw new TimeConflictError(404, "Time record not found.");
    owner = String(row.user_id);
    day ??= String(row.day);
    if (start === undefined) start = String(row.start_time);
    if (end === undefined) end = String(row.end_time);
  }
  const requested = day && interval(day, start, end);
  if (!requested) throw new TimeConflictError(400, "Enter a date and distinct start and end times.");
  // A separate statement after the lock sees the first writer's commit under READ COMMITTED.
  if (writing) await reader.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${owner}, 49))`);
  const rows = (await reader.execute(sql`
    WITH work AS (
      SELECT 'log' AS source, id, project_id, date, start_time, end_time, task_description AS description
      FROM time_logs WHERE user_id = ${owner} AND date >= ${day}::date - 1 AND date < ${day}::date + 2
      UNION ALL
      SELECT 'entry', e.id, e.project_id, e.date, e.start_time, e.end_time, t.title
      FROM time_entries e LEFT JOIN tasks t ON t.id = e.task_id
      WHERE e.user_id = ${owner} AND e.date >= ${day}::date - 1 AND e.date < ${day}::date + 2
    )
    SELECT w.source, w.id, w.project_id, w.date::date::text AS day, w.start_time, w.end_time,
           w.description, p.name, p.address FROM work w LEFT JOIN projects p ON p.id = w.project_id
    ORDER BY w.date::date, w.start_time, w.id`)).rows;
  const conflicts: string[] = [];
  for (const row of rows) {
    if (row.source === edit?.source && Number(row.id) === edit?.id) continue;
    const existing = interval(String(row.day), String(row.start_time), String(row.end_time));
    if (!existing || requested.start >= existing.end || requested.end <= existing.start) continue;
    const project = timeProjectLabel(Number(row.project_id), { name: String(row.name ?? ""), address: String(row.address ?? "") });
    conflicts.push(project + " · " + (row.description || "Work") + " · " + existing.label + " · " +
      (row.source === "log" ? "Project log #" : "Task entry #") + row.id);
  }
  if (writing && conflicts.length) throw new TimeConflictError(409, "Conflicting time — " + conflicts[0], conflicts);
  return conflicts;
}
