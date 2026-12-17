import assert from "node:assert/strict";
import test from "node:test";
import { filterTimeLogs, sumTimeLogHours, type TimeLogFilter } from "./time-log-filter.ts";

const logs = [
  { id: "log-1", userId: "a", userName: "Alice", description: "Permit", projectName: "A", date: "2026-12-17T00:00:00Z", type: "office", totalHours: 1.25 },
  { id: "entry-1", userId: "a", userName: "Alice", description: "Follow up", projectName: "B", date: "2026-12-17T00:00:00Z", type: "road", totalHours: 0.5 },
  { id: "entry-2", userId: "b", userName: "Bob", description: "Permit", projectName: "A", date: "2026-12-17T00:00:00Z", type: "office", totalHours: 2 },
  { id: "log-2", userId: "a", userName: "Alice", description: "Permit", projectName: "A", date: "2026-12-16T00:00:00Z", type: "office", totalHours: 3 },
];
const base: TimeLogFilter = { searchQuery: "", typeFilter: "all", userFilter: "all", dateFrom: "", dateTo: "" };
const select = (filters: Partial<TimeLogFilter>) => filterTimeLogs(logs, { ...base, ...filters });
test("all users preserves both legacy logs and entries; individual selection uses user ID", () => {
  assert.equal(sumTimeLogHours(select({})), 6.75);
  assert.deepEqual(select({ userFilter: "user:a" }).map(log => log.id), ["log-1", "entry-1", "log-2"]);
  assert.equal(sumTimeLogHours(select({ userFilter: "user:a" })), 4.75);
  assert.equal(sumTimeLogHours(select({ userFilter: "user:b" })), 2);
  assert.equal(sumTimeLogHours(select({ userFilter: "user:missing" })), 0);
});
test("user, inclusive date, location type and search are intersected without altering source totals", () => {
  const result = select({ userFilter: "user:a", dateFrom: "2026-12-17", dateTo: "2026-12-17", typeFilter: "office", searchQuery: "permit" });
  assert.deepEqual(result.map(log => log.id), ["log-1"]);
  assert.equal(sumTimeLogHours(result), 1.25);
  assert.deepEqual(select({ searchQuery: "bob" }).map(log => log.id), ["entry-2"]);
  assert.equal(sumTimeLogHours(logs), 6.75);
});
