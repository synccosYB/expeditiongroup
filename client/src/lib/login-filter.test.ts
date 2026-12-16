import assert from "node:assert/strict";
import test from "node:test";
import { filterUsersByLogin } from "./login-filter.ts";

const now = new Date("2026-12-16T17:00:00");
const users = [
  { email: "unknown", role: "admin", lastLoginAt: null },
  { email: "week", role: "admin", lastLoginAt: "2026-12-12T13:00:00" },
  { email: "today", role: "super_admin", lastLoginAt: "2026-12-16T12:00:00" },
  { email: "client", role: "client", lastLoginAt: "2026-12-16T14:00:00" },
  { email: "month", role: "admin", lastLoginAt: "2026-12-01T10:00:00" },
  { email: "yesterday", role: "admin", lastLoginAt: "2026-12-15T19:00:00" },
  { email: "old", role: "admin", lastLoginAt: "2026-10-01T10:00:00" },
];
const emails = (period: Parameters<typeof filterUsersByLogin>[1], scope: Parameters<typeof filterUsersByLogin>[2] = "staff", from = "", to = "") =>
  filterUsersByLogin(users, period, scope, from, to, now).map(u => u.email);

test("login filters separate staff, clients, unknowns and time windows; newest first", () => {
  assert.deepEqual(emails("today"), ["today"]);
  assert.deepEqual(emails("24h"), ["today", "yesterday"]);
  assert.deepEqual(emails("7d"), ["today", "yesterday", "week"]);
  assert.deepEqual(emails("30d"), ["today", "yesterday", "week", "month"]);
  assert.deepEqual(emails("unknown"), ["unknown"]);
  assert.deepEqual(emails("today", "client"), ["client"]);
  assert.deepEqual(emails("all", "all"), ["client", "today", "yesterday", "week", "month", "old", "unknown"]);
  assert.equal(users[0].email, "unknown");
});

test("custom time bounds are inclusive and reversed dates match no users", () => {
  assert.deepEqual(emails("custom", "staff", "2026-12-12T13:00", "2026-12-15T19:00"), ["yesterday", "week"]);
  assert.deepEqual(emails("custom", "staff", "2026-12-16T16:00", "2026-12-15T19:00"), []);
});
