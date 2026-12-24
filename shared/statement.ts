export type Charge = {
  id: number;
  number: string;
  date: string;
  clientId: number | null;
  client: string;
  projectId: number | null;
  project: string;
  status: string;
  total: number;
};
export type Allocation = {
  id: number;
  invoiceId: number;
  date: string;
  cents: number;
  reversed?: string;
};
export type ProjectOption = {
  id: number;
  name: string;
  parentProjectId: number | null;
};
export type Ledger = {
  bills: Charge[];
  cash: Allocation[];
  credits: Allocation[];
  projects: ProjectOption[];
};

export function amounts(total: number, paid: number, credits: number) {
  return {
    balanceCents: Math.max(0, total - paid - credits),
    retainerAppliedCents: credits,
  };
}

export function displayedStatus<T extends string>(
  status: T,
  total: number,
  due: number,
) {
  return status === "sent" && total > 0 && due === 0
    ? ("paid" as const)
    : status;
}

export function statement(
  data: Ledger,
  start: string,
  end: string,
  client: string,
  project: string,
  children: boolean,
  mode: string,
) {
  const jobs = new Set([Number(project)]);
  if (project && children) {
    for (const job of data.projects) {
      let parent = job.parentProjectId;
      const seen = new Set<number>();
      while (parent && !seen.has(parent)) {
        if (jobs.has(parent)) {
          jobs.add(job.id);
          break;
        }
        seen.add(parent);
        parent =
          data.projects.find((p) => p.id === parent)?.parentProjectId ?? null;
      }
    }
  }
  function sums(rows: Allocation[], before: boolean) {
    const map = new Map<number, number>();
    const included = (date: string) =>
      before ? !!start && date < start : date <= end;
    for (const row of new Map(rows.map((r) => [r.id, r])).values()) {
      if (included(row.date) && !(row.reversed && included(row.reversed)))
        map.set(row.invoiceId, (map.get(row.invoiceId) ?? 0) + row.cents);
    }
    return (id: number) => map.get(id) ?? 0;
  }
  const paid = sums(data.cash, false),
    oldPaid = sums(data.cash, true);
  const applied = sums(data.credits, false),
    oldApplied = sums(data.credits, true);
  return Array.from(new Map(data.bills.map((b) => [b.id, b])).values())
    .flatMap((b) => {
      if (
        !["sent", "paid"].includes(b.status) ||
        b.date > end ||
        (client && String(b.clientId) !== client) ||
        (project && !jobs.has(b.projectId ?? 0))
      )
        return [];
      const prior = b.date < start;
      const opening = prior
        ? amounts(b.total, oldPaid(b.id), oldApplied(b.id)).balanceCents
        : 0;
      const due = amounts(b.total, paid(b.id), applied(b.id)).balanceCents;
      const cash = paid(b.id) - (prior ? oldPaid(b.id) : 0);
      const credit = applied(b.id) - (prior ? oldApplied(b.id) : 0);
      if (prior && !opening && !cash && !credit) return [];
      if ((mode === "open" && !due) || (mode === "paid" && due)) return [];
      return [
        {
          ...b,
          opening,
          billed: prior ? 0 : b.total,
          cash,
          credit,
          due,
          review:
            (b.status === "paid" && due > 0) ||
            paid(b.id) + applied(b.id) > b.total,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.client.localeCompare(b.client) ||
        a.project.localeCompare(b.project) ||
        a.date.localeCompare(b.date) ||
        a.id - b.id,
    );
}
