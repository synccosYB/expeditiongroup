export function minutesFromHours(hours: number | string) {
  return Math.round(Number(hours) * 60);
}
export function durationText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? hours + "h" + (remainder ? " " + remainder + "m" : "") : remainder + "m";
}

type Span = { userId: string; date: string; startTime: string | null; endTime: string | null };
function minute(value: string | null) {
  const match = value?.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::\d{2})?$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

// Union wall-clock ranges per person. Unclocked work stays in the logged total.
export function clockSummary(rows: readonly Span[]) {
  const groups = new Map<string, [number, number][]>();
  let excluded = 0, covered = 0, overlap = 0;
  for (const row of rows) {
    const start = minute(row.startTime), end = minute(row.endTime);
    const date = Date.parse(row.date.slice(0,10) + "T00:00:00Z") / 60000;
    if (!Number.isFinite(date) || start === null || end === null || end === start) {
      excluded++;
      continue;
    }
    const spans = groups.get(row.userId) ?? [];
    spans.push([date + start, date + end + (end < start ? 1440 : 0)]);
    groups.set(row.userId, spans);
  }
  for (const spans of groups.values()) {
    let last = -Infinity;
    for (const [start, end] of spans.sort((a,b) => a[0] - b[0])) {
      const added = Math.max(0, end - Math.max(start, last));
      covered += added;
      overlap += end - start - added;
      last = Math.max(last, end);
    }
  }
  return { covered, overlap, excluded };
}

// Compare before filtering or paging so hidden projects cannot hide a conflict.
export function overlapIds(rows: readonly (Span & { id: string })[]) {
  const overlaps = new Set<string>();
  const latest = new Map<string, { id: string; end: number }>();
  const ranges = rows.flatMap(row => {
    const start = minute(row.startTime), end = minute(row.endTime);
    const day = Date.parse(row.date.slice(0,10) + "T00:00:00Z") / 60000;
    if (!Number.isFinite(day) || start === null || end === null || start === end) return [];
    return [{ id: row.id, user: row.userId, start: day + start, end: day + end + (end < start ? 1440 : 0) }];
  });
  for (const row of ranges.sort((a,b) => a.start - b.start)) {
    const previous = latest.get(row.user);
    if (previous && previous.end > row.start) {
      overlaps.add(previous.id);
      overlaps.add(row.id);
    }
    if (!previous || row.end > previous.end) latest.set(row.user, row);
  }
  return overlaps;
}

export function timeProjectLabel(id: number, project?: { name: string; address: string | null } | null) {
  const name = project?.name?.trim();
  if (name && !/^unknown project$/i.test(name)) return name;
  const address = project?.address?.trim();
  return address ? address + " (#" + id + ")" : "Project #" + id;
}

type RecordedTime = { date: Date | string; startTime: string | null; endTime: string | null };
function lastMinute(row: RecordedTime) {
  const day = (typeof row.date === "string" ? row.date : row.date.toISOString()).slice(0,10);
  const start = minute(row.startTime), end = minute(row.endTime);
  const overnight = start !== null && end !== null && end < start;
  return Date.parse(day + "T00:00:00Z") / 60000 + (end ?? start ?? -1) + (overnight ? 1440 : 0);
}
export function latestWorkFirst(a: RecordedTime, b: RecordedTime) {
  return lastMinute(b) - lastMinute(a) || (minute(b.startTime) ?? -1) - (minute(a.startTime) ?? -1);
}
