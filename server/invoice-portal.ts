type Bill = {
  id: number; clientId: number | null; projectId: number | null;
  status: string; isVisibleToClient: boolean | null;
  project?: {clientId: number; id: number; isVisibleToClient: boolean | null} | null;
};

export type Decision = {invoiceId: number; clientId: number; projectId: number | null; allowed: boolean};

export function invoiceAccess(bill: Bill, clientId: number, enabled: boolean, decision?: Decision) {
  const bound = bill.clientId === clientId && (!bill.projectId ||
    (bill.project?.id === bill.projectId && bill.project.clientId === clientId));
  const valid = decision && decision.invoiceId === bill.id && decision.clientId === clientId &&
    decision.projectId === bill.projectId;
  const mode = decision ? (valid && decision.allowed ? "share" : "hide") : "default";
  const issued = bill.status === "sent" || bill.status === "paid";
  const available = !!(enabled && bound && issued && bill.isVisibleToClient);
  const visible = available && (mode === "share" ||
    (mode === "default" && (!bill.projectId || !!bill.project?.isVisibleToClient)));
  return { visible, mode, available };
}

export function portalInvoice<T extends Bill>(bill: T, showProjects: boolean) {
  if (showProjects && bill.project?.isVisibleToClient) return bill;
  return { ...bill, project: null, projectId: null };
}
