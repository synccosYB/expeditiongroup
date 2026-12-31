import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useParams, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowLeft, CheckCircle, Loader2, Pencil, Undo2, Save, X } from "lucide-react";
import { format } from "date-fns";
import { parseLocalDateFromISO, formatDateForInput } from "@/lib/dateUtils";
import type { BankReconciliation, BankTransaction } from "@shared/schema";

function safeFormatDate(dateValue: string | Date | null | undefined, formatStr: string): string {
  if (!dateValue) return "N/A";
  try {
    const date = dateValue instanceof Date ? dateValue : parseLocalDateFromISO(dateValue);
    if (!date || isNaN(date.getTime())) return "N/A";
    return format(date, formatStr);
  } catch {
    return "N/A";
  }
}

const incoming = (t: BankTransaction) => t.transactionType === "deposit" || t.transactionType === "refund";
const cents = (value: string) => Math.round(Number(value) * 100);

export default function ReconciliationDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [statementDate, setStatementDate] = useState("");
  const [statementEndingBalance, setStatementEndingBalance] = useState("");
  const [notes, setNotes] = useState("");

  const { data: reconciliation, isLoading: isLoadingRec } = useQuery<BankReconciliation>({
    queryKey: ["/api/reconciliations", parseInt(id!)],
    enabled: !!id,
  });

  const { data: transactions, isLoading: isLoadingTxns } = useQuery<BankTransaction[]>({
    queryKey: ["/api/reconciliations", parseInt(id!), "transactions"],
    enabled: !!id,
  });

  const { data: allReconciliations, isLoading: loadingHistory } = useQuery<BankReconciliation[]>({
    queryKey: ["/api/bank-accounts", reconciliation?.bankAccountId, "reconciliations"],
    enabled: !!reconciliation?.bankAccountId,
  });

  const isLatestCompleted = !!reconciliation && !!allReconciliations &&
    allReconciliations.filter((item) => item.status === "completed")
      .sort((a, b) => new Date(b.statementDate).getTime() - new Date(a.statementDate).getTime() || b.id - a.id)[0]?.id === reconciliation.id;

  const editMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("PATCH", `/api/reconciliations/${id}/completed`, {
        statementDate: new Date(statementDate + "T12:00:00"),
        statementEndingBalance,
        notes: notes || null,
      });
      return response.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/reconciliations", parseInt(id!)] }),
        queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] }),
      ]);
      setEditing(false);
      toast({ title: "Reconciliation updated" });
    },
    onError: (error) => toast({ title: "Unable to edit reconciliation", description: error instanceof Error ? error.message : "The latest reconciliation could not be updated.", variant: "destructive" }),
  });

  const undoMutation = useMutation({
    mutationFn: async () => apiRequest("POST", `/api/reconciliations/${id}/undo`),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/reconciliations"] }),
      ]);
      toast({ title: "Reconciliation undone", description: "Underlying bank transactions were retained and are available to reconcile again. The prior opening balance was restored." });
      navigate(`/bank-reconciliation/${reconciliation!.bankAccountId}`);
    },
    onError: (error) => toast({ title: "Unable to undo reconciliation", description: error instanceof Error ? error.message : "The latest reconciliation could not be undone.", variant: "destructive" }),
  });

  const account = useQuery<{ accountType: string }>({
    queryKey: ["/api/bank-accounts", reconciliation?.bankAccountId],
    enabled: !!reconciliation?.bankAccountId,
  });

  if (isLoadingRec || isLoadingTxns || (reconciliation && (account.isLoading || loadingHistory))) {
    return (
      <div className="flex items-center justify-center h-64" data-testid="loading-reconciliation-detail">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!reconciliation) {
    return (
      <div className="p-6" data-testid="reconciliation-not-found">
        <p className="text-muted-foreground">Reconciliation not found.</p>
        <Button variant="ghost" className="mt-4" onClick={() => window.history.back()} data-testid="button-back-not-found">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Go Back
        </Button>
      </div>
    );
  }

  if (!transactions || !allReconciliations || !account.data) {
    return <p className="p-6">Unable to verify balances. Reload the statement.</p>;
  }
  const checksAndPayments = transactions.filter(t => !incoming(t));
  const depositsAndCredits = transactions.filter(incoming);
  const total = (rows: BankTransaction[]) => rows.reduce((sum, t) => sum + cents(t.amount), 0);
  const payments = total(checksAndPayments);
  const deposits = total(depositsAndCredits);
  const checksTotal = payments / 100;
  const depositsTotal = deposits / 100;
  const movement = (deposits - payments) * (account.data.accountType === "credit_card" ? -1 : 1);
  const previous = allReconciliations.filter(r => r.status === "completed" &&
    new Date(r.statementDate).getTime() < new Date(reconciliation.statementDate).getTime())
    .sort((a,b) => new Date(b.statementDate).getTime() - new Date(a.statementDate).getTime())[0];
  const ending = cents(reconciliation.statementEndingBalance);
  const opening = previous ? cents(previous.statementEndingBalance) : ending - movement;
  const cleared = opening + movement;
  const delta = ending - cleared;

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto" data-testid="reconciliation-detail-page">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => navigate(`/bank-reconciliation/${reconciliation.bankAccountId}`)} data-testid="button-back-to-reconciliation">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Reconciliation
        </Button>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-reconciliation-title">
            Reconciliation Detail
          </h1>
          <p className="text-muted-foreground" data-testid="text-reconciliation-date">
            Statement Date: {safeFormatDate(reconciliation.statementDate, "MMMM d, yyyy")}
          </p>
        </div>
        {reconciliation.status === "completed" && isLatestCompleted && !editing && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => {
              setStatementDate(formatDateForInput(new Date(reconciliation.statementDate)));
              setStatementEndingBalance(reconciliation.statementEndingBalance);
              setNotes(reconciliation.notes || "");
              setEditing(true);
            }} data-testid="button-edit-reconciliation"><Pencil className="mr-2 h-4 w-4" />Edit</Button>
            <Button variant="destructive" onClick={() => {
              if (window.confirm("Undo this latest reconciliation? Its bank transactions will remain in the register, become available to reconcile again, and the prior opening balance will be restored.")) undoMutation.mutate();
            }} disabled={undoMutation.isPending} data-testid="button-undo-reconciliation">
              {undoMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Undo2 className="mr-2 h-4 w-4" />}Undo Reconciliation
            </Button>
          </div>
        )}
        <Badge variant={reconciliation.status === "completed" ? "default" : "secondary"} data-testid="badge-reconciliation-status">
          {reconciliation.status === "completed" ? (
            <>
              <CheckCircle className="mr-1 h-3 w-3" />
              Completed
            </>
          ) : (
            "In Progress"
          )}
        </Badge>
      </div>

      {editing && (
        <Card data-testid="form-edit-reconciliation">
          <CardHeader><CardTitle className="text-base">Edit Reconciliation</CardTitle><CardDescription>Only the latest completed reconciliation can be changed.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="edit-statement-date">Statement Date</Label><Input id="edit-statement-date" type="date" value={statementDate} onChange={(event) => setStatementDate(event.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="edit-ending-balance">Statement Ending Balance</Label><Input id="edit-ending-balance" type="number" step="0.01" value={statementEndingBalance} onChange={(event) => setStatementEndingBalance(event.target.value)} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="edit-reconciliation-notes">Notes</Label><Textarea id="edit-reconciliation-notes" value={notes} onChange={(event) => setNotes(event.target.value)} /></div>
          </CardContent>
          <CardFooter className="justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(false)} disabled={editMutation.isPending}><X className="mr-2 h-4 w-4" />Cancel</Button>
            <Button onClick={() => editMutation.mutate()} disabled={editMutation.isPending || !statementDate || !statementEndingBalance || !Number.isFinite(Number(statementEndingBalance))}>
              {editMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save Changes
            </Button>
          </CardFooter>
        </Card>
      )}
      {reconciliation.status === "completed" && !isLatestCompleted && (
        <p className="text-sm text-muted-foreground">Only the latest completed reconciliation can be edited or undone. Later reconciliations depend on this balance.</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card data-testid="card-opening-balance">
          <CardHeader className="pb-2">
            <CardDescription>Opening Balance{!previous && " (inferred)"}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold" data-testid="text-opening-balance">
              ${(opening / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-statement-ending-balance">
          <CardHeader className="pb-2">
            <CardDescription>Statement Ending Balance</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold" data-testid="text-statement-ending-balance">
              ${parseFloat(reconciliation.statementEndingBalance).toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-cleared-balance">
          <CardHeader className="pb-2">
            <CardDescription>Cleared Balance</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold" data-testid="text-cleared-balance">
              ${(cleared / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-difference">
          <CardHeader className="pb-2">
            <CardDescription>Difference{!previous ? " (inferred)" : delta !== 0 ? " (review required)" : ""}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold" data-testid="text-difference">
              ${(delta / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </p>
          </CardContent>
        </Card>

        {reconciliation.completedAt && (
          <Card data-testid="card-completed-at">
            <CardHeader className="pb-2">
              <CardDescription>Completed On</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold" data-testid="text-completed-at">
                {safeFormatDate(reconciliation.completedAt, "MMM d, yyyy")}
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card data-testid="card-checks-and-payments">
          <CardHeader>
            <CardTitle className="text-base">Checks and Payments ({checksAndPayments.length})</CardTitle>
            <CardDescription>
              Total: ${Math.abs(checksTotal).toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {checksAndPayments.length > 0 ? (
              <div className="border rounded-lg overflow-auto max-h-96">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Payee / Description</TableHead>
                      <TableHead>Check #</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {checksAndPayments.map((txn) => (
                      <TableRow key={txn.id} data-testid={`row-check-payment-${txn.id}`}>
                        <TableCell className="whitespace-nowrap">
                          {safeFormatDate(txn.transactionDate, "MM/dd/yyyy")}
                        </TableCell>
                        <TableCell>{txn.payee || txn.description || "—"}</TableCell>
                        <TableCell>{txn.checkNumber || "—"}</TableCell>
                        <TableCell className="text-right font-mono">
                          ${Math.abs(parseFloat(txn.amount || "0")).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-muted-foreground text-center py-4">No checks or payments</p>
            )}
          </CardContent>
        </Card>

        <Card data-testid="card-deposits-and-credits">
          <CardHeader>
            <CardTitle className="text-base">Deposits and Credits ({depositsAndCredits.length})</CardTitle>
            <CardDescription>
              Total: ${depositsTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {depositsAndCredits.length > 0 ? (
              <div className="border rounded-lg overflow-auto max-h-96">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Payee / Description</TableHead>
                      <TableHead>Check #</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {depositsAndCredits.map((txn) => (
                      <TableRow key={txn.id} data-testid={`row-deposit-credit-${txn.id}`}>
                        <TableCell className="whitespace-nowrap">
                          {safeFormatDate(txn.transactionDate, "MM/dd/yyyy")}
                        </TableCell>
                        <TableCell>{txn.payee || txn.description || "—"}</TableCell>
                        <TableCell>{txn.checkNumber || "—"}</TableCell>
                        <TableCell className="text-right font-mono">
                          ${parseFloat(txn.amount || "0").toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-muted-foreground text-center py-4">No deposits or credits</p>
            )}
          </CardContent>
        </Card>
      </div>

      {reconciliation.notes && (
        <Card data-testid="card-reconciliation-notes">
          <CardHeader>
            <CardTitle className="text-base">Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap" data-testid="text-reconciliation-notes">{reconciliation.notes}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}