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
