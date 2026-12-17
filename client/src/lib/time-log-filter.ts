import { formatDateForInput, parseLocalDateFromISO } from "./dateUtils.ts";

export type TimeLogFilter = {
  searchQuery: string; typeFilter: string; userFilter: string; dateFrom: string; dateTo: string;
};
type Log = {
  userId: string; userName: string; description: string; projectName: string;
  date: string; type: string | null; totalHours: number;
};

export function filterTimeLogs<T extends Log>(logs: readonly T[], filters: TimeLogFilter): T[] {
  const { searchQuery, typeFilter, userFilter, dateFrom, dateTo } = filters;
  const search = searchQuery.trim().toLowerCase();
  return logs.filter(log => {
    if (userFilter !== "all" && userFilter !== `user:${log.userId}`) return false;
    if (typeFilter !== "all" && log.type !== typeFilter) return false;
    if (search && ![log.description, log.projectName, log.userName].some(value => value.toLowerCase().includes(search))) return false;
    if (dateFrom || dateTo) {
      const date = parseLocalDateFromISO(log.date);
      if (!date || !Number.isFinite(date.getTime())) return false;
      const ymd = formatDateForInput(date);
      if (dateFrom && ymd < dateFrom || dateTo && ymd > dateTo) return false;
    }
    return true;
  });
}

export function sumTimeLogHours(logs: readonly Pick<Log, "totalHours">[]) {
  return logs.reduce((sum, log) => sum + log.totalHours, 0);
}
