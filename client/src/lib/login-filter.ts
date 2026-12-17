export type LoginPeriod = "all" | "today" | "24h" | "7d" | "30d" | "custom" | "unknown";
export type UserScope = "all" | "staff" | "client" | `user:${string}`;

type LoginUser = { id: string; role: string; lastLoginAt: string | Date | null; email: string };

function loginTime(value: LoginUser["lastLoginAt"]) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

export function filterUsersByLogin<T extends LoginUser>(
  users: readonly T[], period: LoginPeriod, scope: UserScope,
  customFrom = "", customTo = "", now = new Date(),
): T[] {
  const end = now.getTime();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const min = period === "today" ? today.getTime()
    : period === "24h" ? end - 86400000
    : period === "7d" ? end - 7 * 86400000
    : period === "30d" ? end - 30 * 86400000
    : period === "custom" && customFrom ? new Date(customFrom).getTime() : -Infinity;
  const max = period === "custom" && customTo ? new Date(customTo).getTime()
    : period === "all" || period === "custom" ? Infinity : end;
  return users.filter(user => {
    if (scope.startsWith("user:") && user.id !== scope.slice(5)) return false;
    if (scope === "staff" && user.role !== "admin" && user.role !== "super_admin") return false;
    if (scope === "client" && user.role !== "client") return false;
    if (period === "all") return true;
    const time = loginTime(user.lastLoginAt);
    if (period === "unknown") return time === null;
    return time !== null && time >= min && time <= max;
  }).sort((a, b) => (loginTime(b.lastLoginAt) ?? -Infinity) - (loginTime(a.lastLoginAt) ?? -Infinity)
    || a.email.localeCompare(b.email));
}
