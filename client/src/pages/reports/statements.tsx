import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { formatCurrency, exportPDF } from "@/components/report-shell";
import { billingDate } from "@shared/client-retainers";
import { statement, type Ledger } from "@shared/statement";

const fields = ["opening", "billed", "cash", "credit", "customer", "due"] as const;
const labels = ["Opening", "Invoiced", "Payments", "Retainers", "Applied credit", "Due"];
const money = (n: number) => formatCurrency(n / 100);
const date = (s: string) =>
  s ? s.slice(5, 7) + "/" + s.slice(8) + "/" + s.slice(0, 4) : "Undated";
const control =
  "mt-1 block min-w-0 w-full rounded-md border bg-background p-2 text-sm";
function excel(rows: (string | number)[][]) {
  const xml = rows
    .map(
      (row) =>
        "<Row>" +
        row
          .map(
            (value) =>
              '<Cell><Data ss:Type="' +
              (typeof value === "number" ? "Number" : "String") +
              '">' +
              String(value)
                .replaceAll("&", "&amp;")
                .replaceAll("<", "&lt;")
                .replaceAll(">", "&gt;") +
              "</Data></Cell>",
          )
          .join("") +
        "</Row>",
    )
    .join("");
  const file = new Blob(
    [
      '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Statement"><Table>' +
        xml +
        "</Table></Worksheet></Workbook>",
    ],
    { type: "application/vnd.ms-excel" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "statement.xml";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function Statements() {
  const [start, S] = useState(""),
    [end, E] = useState(billingDate()),
    [client, C] = useState(""),
    [project, P] = useState(""),
    [mode, M] = useState("open"),
    [children, H] = useState(true);
  const { data, isError, refetch, isFetching } = useQuery<Ledger>({
    queryKey: ["/api/reports/statements"],
    staleTime: 0,
    refetchOnMount: "always",
  });
  if (isError)
    return (
      <div role="alert">
        Unable to load statements.{" "}
        <Button onClick={() => refetch()}>Retry</Button>
      </div>
    );
  if (!data) return <p>Loading statements…</p>;
  const clients = new Map(
    data.bills
      .filter((b) => b.clientId)
      .map((b) => [String(b.clientId), b.client]),
  );
  const invalid = !end || start > end;
  const rows = invalid
    ? []
    : statement(data, start, end, client, project, children, mode);
  const scope = invalid?[]:statement(data,start,end,client,project,children,"all");
  const available=scope.reduce((sum,r)=>sum+r.available,0);
  const creditText="Unused credit in scope "+money(available)+" (not deducted)";
  const totals = fields.map((f) => rows.reduce((n, r) => n + r[f], 0));
  const head = ["Client", "Project", "Invoice", "Date", ...labels];
  const body = rows.map((r) => [
    r.client,
    r.project,
    r.number + (r.review ? " *" : ""),
    date(r.date),
    ...fields.map((f) => r[f] / 100),
  ]);
  const summary = [
    clients.get(client) || "All clients",
    data.projects.find((p) => String(p.id) === project)?.name || "All projects",
    project && children ? "Including subprojects" : "",
    mode === "open" ? "Outstanding" : mode === "paid" ? "Paid" : "All invoices",
    start ? date(start) : "Inception",
    "to",
    date(end),
  ]
    .filter(Boolean)
    .join(" · ")
    .replace(" · to · ", " to ");
  const review = rows.some((r) => r.review);
  const note =
    "* Review payment history before sending. Totals reflect recorded allocations.";
  const disabled = (!rows.length&&!available) || isFetching;
  return (
    <section className="min-w-0 space-y-4 text-sm print:text-xs">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link className="text-primary print:hidden" href="/reports">
            ← Reports
          </Link>
          <Link className="ml-3 text-primary underline print:hidden" href={"/customer-credits?client="+client}>Customer credits</Link>
          <h1 className="text-2xl font-semibold">Statement Center</h1>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() =>
              excel([
                [summary],[creditText],
                head,
                ...body,
                ["Total", "", "", "", ...totals.map((t) => t / 100)],
                ...(review ? [[note]] : []),
              ])
            }
          >
            Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() =>
              exportPDF({
                title: "Expedition Group • Statement",
                subtitle: summary,
                filename: "statement.pdf",
                head,
                body: [
                  ...body.map((r) =>
                    r.map((c) =>
                      typeof c === "number" ? formatCurrency(c) : c,
                    ),
                  ),
                  ["Total", "", "", "", ...totals.map(money)],
                  ["Unused","credit","","",money(available)],
                  ...(review ? [["*", "Review", "payment", "history"]] : []),
                ],
              })
            }
          >
            PDF
          </Button>
          <Button size="sm" disabled={disabled} onClick={() => window.print()}>
            Print
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3 lg:grid-cols-5 print:hidden">
        <label className="col-span-2 lg:col-span-1">
          Client
          <select
            className={control}
            value={client}
            onChange={(e) => {
              C(e.target.value);
              P("");
            }}
          >
            <option value="">All clients</option>
            {[...clients]
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name} · #{id}
                </option>
              ))}
          </select>
        </label>
        <label className="col-span-2 lg:col-span-1">
          Project
          <select
            className={control}
            value={project}
            onChange={(e) => P(e.target.value)}
          >
            <option value="">All projects</option>
            {data.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.parentProjectId ? "↳ " : ""}
                {p.name} · #{p.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            className={control}
            value={start}
            onChange={(e) => S(e.target.value)}
          />
        </label>
        <label>
          Through
          <input
            type="date"
            className={control}
            value={end}
            onChange={(e) => E(e.target.value)}
          />
        </label>
        <label className="col-span-2 lg:col-span-1">
          Show
          <select
            className={control}
            value={mode}
            onChange={(e) => M(e.target.value)}
          >
            <option value="open">Outstanding</option>
            <option value="all">All invoices</option>
            <option value="paid">Paid</option>
          </select>
        </label>
        <div className="col-span-full flex flex-wrap items-center justify-between gap-2">
          <label>
            <input
              type="checkbox"
              checked={children}
              disabled={!project}
              onChange={(e) => H(e.target.checked)}
            />{" "}
            Include subprojects
          </label>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              S("");
              E(billingDate());
              P("");
              C("");
              H(true);
              M("open");
            }}
          >
            All outstanding balances
          </Button>
        </div>
      </div>
      {invalid ? (
        <p role="alert">Select an end date on or after the start date.</p>
      ) : (
        <>
          <p className="break-words text-muted-foreground">
            {summary} · {rows.length} invoices
          </p>
          <p className="rounded-md border p-2">{creditText}</p>
          {review && <p role="alert">{note}</p>}
          {!rows.length ? (
            <p>No matching invoices. Adjust the filters above.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6 print:grid-cols-6">
                {labels.map((label, i) => (
                  <div
                    key={label}
                    className={
                      "rounded-lg border p-3 " +
                      (i === 5
                        ? "bg-muted"
                        : "")
                    }
                  >
                    <div>{label}</div>
                    <strong className="break-all tabular-nums">
                      {money(totals[i])}
                    </strong>
                  </div>
                ))}
              </div>
              <table className="hidden w-full table-fixed text-left text-xs lg:table print:table print:text-[9px]">
                <thead>
                  <tr>
                    {head.map((h, i) => (
                      <th key={h} className={i >= 4 ? "text-right" : ""}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {body.map((r, i) => (
                    <tr
                      key={rows[i].id}
                      className="break-inside-avoid border-t"
                    >
                      {r.map((v, j) => (
                        <td
                          key={j}
                          className={
                            "py-2 [overflow-wrap:anywhere] " +
                            (j >= 4 ? "text-right tabular-nums" : "")
                          }
                        >
                          {typeof v === "number" ? formatCurrency(v) : v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="space-y-2 lg:hidden print:hidden">
                {rows.map((r) => (
                  <article
                    key={r.id}
                    className="rounded-lg border p-3 break-words"
                  >
                    <strong>
                      {r.number}
                      {r.review ? " *" : ""} · {date(r.date)}
                    </strong>
                    <p>
                      {r.client} · {r.project}
                    </p>
                    <dl className="mt-2 grid grid-cols-2 gap-1">
                      {fields.map((f, i) => (
                        <div key={f}>
                          {labels[i]} <b className="break-all">{money(r[f])}</b>
                        </div>
                      ))}
                    </dl>
                  </article>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
