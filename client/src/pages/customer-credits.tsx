import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/components/report-shell";
import { billingDate } from "@shared/client-retainers";
import { statement, type Ledger } from "@shared/statement";
import { apiRequest } from "@/lib/queryClient";

const money = (n: number) => formatCurrency(n / 100);
const field =
  "mt-1 block w-full min-w-0 rounded-md border bg-background px-3 py-2";
const endpoint = "/api/reports/statements";
type Row = ReturnType<typeof statement>[number];
type Refund = {
  id: number;
  date: string;
  cents: number;
  reference: string | null;
};
function UseCredit({
  source,
  rows,
  refund,
  close,
  finish,
}: {
  source: Row;
  rows: Row[];
  refund: boolean;
  close: () => void;
  finish: (msg: string) => void;
}) {
  const [dest, setDest] = useState(""),
    [amount, setAmount] = useState(""),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [operationId] = useState(() => crypto.randomUUID());
  const cache = useQueryClient();
  const options = useQuery<Refund[]>({
    queryKey: ["/api/customer-credits/refunds/" + source.clientId],
    enabled: refund,
    staleTime: 0,
  });
  const targets = rows.filter(
    (r) =>
      r.clientId === source.clientId &&
      r.id !== source.id &&
      r.due > 0 &&
      r.status === "sent",
  );
  const target = targets.find((t) => String(t.id) === dest);
  const banks = options.data?.filter((b) => b.cents <= source.available);
  const bank = banks?.find((b) => String(b.id) === dest);
  const max = Math.min(source.available, target?.due ?? 0);
  const cents = refund
    ? (bank?.cents ?? 0)
    : /^\d+(\.\d{1,2})?$/.test(amount)
      ? Math.round(Number(amount) * 100)
      : 0;
  const valid =
    !!reason.trim() && cents > 0 && (refund ? !!bank : cents <= max);
  async function submit() {
    if (!valid || busy) return;
    const title = refund
      ? "Link existing refund #" + bank!.id
      : "Apply to " + target!.number + " · " + target!.project;
    if (
      !window.confirm(
        source.client +
          " · " +
          source.number +
          "\n" +
          title +
          "\n" +
          money(cents) +
          " · " +
          money(source.available - cents) +
          " remaining credit\nThis entry is permanent. Confirm?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await apiRequest("POST", "/api/customer-credits", {
        operationId,
        sourceId: source.id,
        clientId: source.clientId,
        expectedAvailable: source.available,
        targetId: target?.id ?? null,
        bankId: bank?.id ?? null,
        amountCents: cents,
        note: reason.trim(),
      });
      await cache.invalidateQueries();
      finish(
        (refund ? "Refund linked" : "Credit applied") +
          " · " +
          money(cents) +
          " · " +
          source.client,
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Check credit history before retrying.",
      );
      setBusy(false);
      await cache.invalidateQueries({ queryKey: [endpoint] });
    }
  }
  return (
    <div className="mt-3 space-y-3 border-t pt-3">
      {refund ? (
        <p>
          Link a refund already paid and reconciled under Accounts Receivable
          with the same payee name. This sends no money.
        </p>
      ) : (
        <p>
          Only open invoices for {source.client} are eligible. Verify the
          project before applying.
        </p>
      )}
      <fieldset disabled={busy} className="grid min-w-0 gap-3 md:grid-cols-2">
        <label className="min-w-0">
          {refund ? "Reconciled withdrawal" : "Destination invoice"}
          <select
            value={dest}
            className={field}
            onChange={(e) => {
              setDest(e.target.value);
              setAmount("");
            }}
          >
            <option value="">Select {refund ? "withdrawal" : "invoice"}</option>
            {refund
              ? banks?.map((b) => (
                  <option key={b.id} value={b.id}>
                    #{b.id} · {b.date} · {b.reference} · {money(b.cents)}
                  </option>
                ))
              : targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.number} · {t.project} · {money(t.due)}
                  </option>
                ))}
          </select>
        </label>
        {!refund && (
          <label>
            Amount · up to {money(max)}
            <input
              className={field}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </label>
        )}
        <label>
          Reason or reference
          <input
            className={field}
            maxLength={250}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      </fieldset>
      {refund ? (
        options.isError ? (
          <p role="alert">Unable to load bank records.</p>
        ) : options.isFetching ? (
          <p>Checking withdrawals…</p>
        ) : (
          !banks?.length && <p>No eligible refund. Credit remains available.</p>
        )
      ) : !targets.length ? (
        <p>No eligible invoice. Credit remains available.</p>
      ) : amount && (!cents || cents > max) ? (
        <p role="alert">
          Enter a positive amount up to {money(max)} with at most two decimals.
        </p>
      ) : null}
      {valid && (
        <p>
          Remaining credit {money(source.available - cents)}{" "}
          {target && " · Invoice due " + money(target.due - cents)}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !valid} onClick={submit}>
          {busy ? "Saving…" : refund ? "Review refund" : "Review application"}
        </Button>
        <Button variant="outline" disabled={busy} onClick={close}>
          Keep credit
        </Button>
      </div>
    </div>
  );
}

export default function CustomerCredits() {
  const { data, isError, refetch, isFetching } = useQuery<Ledger>({
    queryKey: [endpoint],
    staleTime: 0,
    refetchOnMount: "always",
  });
  const [filter, F] = useState(
      new URLSearchParams(location.search).get("client") ?? "",
    ),
    [action, A] = useState<{ id: number; refund: boolean } | null>(null),
    [message, M] = useState("");
  if (isError)
    return (
      <p role="alert">
        Unable to load customer credits.{" "}
        <Button onClick={() => refetch()}>Retry</Button>
      </p>
    );
  if (!data) return <p>Checking payments…</p>;
  const rows = statement(data, "", billingDate(), "", "", true, "all");
  const names = new Map(
    rows.filter((r) => r.clientId).map((r) => [String(r.clientId), r.client]),
  );
  const visible = rows.filter((r) => !filter || String(r.clientId) === filter);
  const available = visible.filter((r) => r.available > 0);
  const history = (data.movements ?? [])
    .filter((m) => !filter || String(m.clientId) === filter)
    .sort((a, b) => b.id - a.id);
  const bill = (id: number) =>
    rows.find((r) => r.id === id)?.number ?? "#" + id;
  return (
    <section className="min-w-0 space-y-4 text-sm">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/invoices" className="text-primary">
            ← Invoices
          </Link>
          <h1 className="text-2xl font-semibold">
            Customer Credits &amp; Overpayments
          </h1>
          <p className="text-muted-foreground">
            Unused amounts stay on account until you apply them or link a
            refund.
          </p>
        </div>
        <Link className="text-primary underline" href="/reports/statements">
          Statement Center
        </Link>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1">
          Client
          <select
            className={field}
            value={filter}
            onChange={(e) => {
              F(e.target.value);
              A(null);
              M("");
            }}
          >
            <option value="">All clients</option>
            {[...names]
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, n]) => (
                <option key={id} value={id}>
                  {n} · #{id}
                </option>
              ))}
          </select>
        </label>
        <Button
          variant="outline"
          disabled={isFetching}
          onClick={() => refetch()}
        >
          Refresh
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {[
          ["Available credit", available.reduce((s, r) => s + r.available, 0)],
          [
            "Applied",
            history.reduce((s, m) => s + (m.targetId ? m.amountCents : 0), 0),
          ],
          [
            "Refunded",
            history.reduce((s, m) => s + (m.bankId ? m.amountCents : 0), 0),
          ],
        ].map(([label, n]) => (
          <div
            key={label}
            className="rounded-lg border bg-card p-3 last:col-span-2 md:last:col-span-1"
          >
            {label}
            <strong className="block break-all text-xl tabular-nums">
              {money(Number(n))}
            </strong>
          </div>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
      <h2 className="font-semibold">
        Available by invoice · {available.length}
      </h2>
      {!available.length && <p>No unused overpayments in this view.</p>}
      {available.map((r) => (
        <article
          key={r.id}
          className="min-w-0 break-words rounded-lg border bg-card p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <strong>
                {r.client} · {money(r.available)}
              </strong>
              <p>
                <Link
                  className="text-primary underline"
                  href={"/invoices/" + r.id}
                >
                  {r.number}
                </Link>{" "}
                · {r.project}
              </p>
              <p className="text-muted-foreground">
                Invoiced {money(r.total)} · Payments {money(r.cash)} · Retainer{" "}
                {money(r.credit)}
              </p>
            </div>
            {r.clientId ? (
              <div className="flex flex-wrap gap-2">
                {[false, true].map((refund) => (
                  <Button
                    size="sm"
                    key={String(refund)}
                    variant={refund ? "outline" : "default"}
                    disabled={isFetching || !!action}
                    onClick={() => {
                      A({ id: r.id, refund });
                      M("");
                    }}
                  >
                    {refund ? "Record refund" : "Apply credit"}
                  </Button>
                ))}
              </div>
            ) : (
              <p>Assign a client first.</p>
            )}
          </div>
          {action?.id === r.id && (
            <UseCredit
              key={r.id + ":" + r.available}
              source={r}
              rows={rows}
              refund={action.refund}
              close={() => A(null)}
              finish={(msg) => {
                A(null);
                M(msg);
              }}
            />
          )}
        </article>
      ))}
      <h2 className="font-semibold">Credit history · {history.length}</h2>
      {!history.length && <p>No applications or refunds recorded.</p>}
      {history.map((m) => (
        <div className="rounded-lg border p-3 break-words" key={m.id}>
          <strong>
            {names.get(String(m.clientId))} · {money(m.amountCents)}
          </strong>
          <p>
            {bill(m.sourceId)} →{" "}
            {m.targetId ? bill(m.targetId) : "Bank refund #" + m.bankId}
          </p>
          <p>{m.note}</p>
          <p className="text-xs text-muted-foreground">
            {new Date(m.createdAt).toLocaleString("en-US")} · User {m.actor} ·
            Entry #{m.id}
          </p>
        </div>
      ))}
    </section>
  );
}
