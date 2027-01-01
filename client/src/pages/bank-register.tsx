import { isPurchaseAccount } from "@shared/purchase-accounts";
import type { CheckRecord } from "@shared/checkwriter";
import { CheckRecordActions } from "@/components/bill-checkwriter";
import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute, Link, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, ArrowLeft, ArrowUpRight, ArrowDownLeft, ArrowLeftRight, MoreHorizontal, Pencil, Trash2, ClipboardList, Search, Filter, X, UserCheck, UserMinus, Receipt, FileText, Banknote, ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/loading-skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, apiRequest, queryClient } from "@/lib/queryClient";
import { isUnauthorizedError } from "@/lib/authUtils";
import type { BankAccount, BankTransaction, Vendor, Account } from "@shared/schema";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { format } from "date-fns";
import { formatDateForInput, parseLocalDateFromISO } from "@/lib/dateUtils";

const transactionFormSchema = z.object({
  transactionDate: z.string().min(1, "Date is required"),
  transactionType: z.enum(["deposit", "withdrawal", "transfer", "check", "owner_contribution", "owner_distribution"]),
  amount: z.string().min(1, "Amount is required"),
  payee: z.string().optional(),
  description: z.string().optional(),
  reference: z.string().optional(),
  checkNumber: z.string().optional(),
  vendorId: z.string().optional(),
  accountId: z.string().optional(),
  transferToBankAccountId: z.string().optional(),
});

type TransactionFormData = z.infer<typeof transactionFormSchema>;

type TransactionWithRelations = BankTransaction & {
  vendor?: Vendor;
  account?: Account;
  linkedExpenseId?: number | null;
  linkedBillPaymentId?: number | null;
  linkedBillId?: number | null;
  linkedDepositId?: number | null;
  linkedJournalEntryId?: number;
};

function getLinkedRecord(transaction: TransactionWithRelations) {
  if (transaction.linkedJournalEntryId) {
    return { href: `/journal-entries?entry=${transaction.linkedJournalEntryId}`, label: "Open journal entry" };
  }
  if (transaction.linkedBillId) {
    return { href: `/bills/${transaction.linkedBillId}`, label: "Open bill" };
  }
  if (transaction.linkedExpenseId) {
    return { href: `/expenses?highlight=${transaction.linkedExpenseId}`, label: "Open expense" };
  }
  if (transaction.linkedDepositId) {
    return { href: `/deposits?highlight=${transaction.linkedDepositId}`, label: "Open deposit" };
  }
}

export default function BankRegister() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [, params] = useRoute("/bank-register/:id");
  const accountId = params?.id ? parseInt(params.id) : null;
  
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<TransactionWithRelations | null>(null);
  const [deletingTransaction, setDeletingTransaction] = useState<TransactionWithRelations | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterAmountMin, setFilterAmountMin] = useState("");
  const [filterAmountMax, setFilterAmountMax] = useState("");
  const [highlightedTxnId, setHighlightedTxnId] = useState<number | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const txn = params.get("txn");
    if (txn) {
      const id = parseInt(txn);
      if (!isNaN(id)) {
        setHighlightedTxnId(id);
        setTimeout(() => {
          const el = document.querySelector(`[data-testid="transaction-row-${id}"]`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }, 500);
        setTimeout(() => setHighlightedTxnId(null), 3000);
      }
    }
  }, []);

  const { data: bankAccount, isLoading: accountLoading } = useQuery<BankAccount>({
    queryKey: ["/api/bank-accounts", accountId],
    enabled: !!accountId,
  });

  const { data: transactions, isLoading: transactionsLoading } = useQuery<TransactionWithRelations[]>({
    queryKey: ["/api/bank-accounts", accountId, "transactions"],
    enabled: !!accountId,
  });

  const { data: checkRecords } = useQuery<CheckRecord[]>({ queryKey: ["/api/checks"], enabled: !!accountId });
  const checkDetailsById = new Map((checkRecords || []).map(check => [check.id, check.checkDetails]));

  const { data: vendors } = useQuery<Vendor[]>({
    queryKey: ["/api/vendors"],
  });

  const { data: accounts } = useQuery<Account[]>({
    queryKey: ["/api/accounts"],
  });

  const { data: bankAccounts } = useQuery<BankAccount[]>({
    queryKey: ["/api/bank-accounts"],
  });

  const form = useForm<TransactionFormData>({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: {
      transactionDate: formatDateForInput(new Date()),
      transactionType: "withdrawal",
      amount: "",
      payee: "",
      description: "",
      reference: "",
      vendorId: "",
      accountId: "",
      transferToBankAccountId: "",
    },
  });

  const transactionType = form.watch("transactionType");

  const createMutation = useMutation({
    mutationFn: async (data: TransactionFormData) => {
      const dbTransactionType = data.transactionType === "owner_contribution" ? "deposit"
        : data.transactionType === "owner_distribution" ? "withdrawal"
        : data.transactionType;
      const autoMemo = data.transactionType === "owner_contribution" ? "Owner's Contribution"
        : data.transactionType === "owner_distribution" ? "Owner's Distribution"
        : undefined;
      const payload = {
        bankAccountId: accountId,
        transactionDate: new Date(data.transactionDate + 'T12:00:00'),
        transactionType: dbTransactionType,
        amount: data.amount,
        payee: data.payee || (autoMemo ? autoMemo : undefined),
        description: data.description || autoMemo,
        reference: data.reference,
        checkNumber: data.transactionType === "check" ? (data.checkNumber || data.reference || undefined) : undefined,
        vendorId: data.vendorId ? parseInt(data.vendorId) : null,
        accountId: data.accountId ? parseInt(data.accountId) : null,
        transferToBankAccountId: data.transferToBankAccountId ? parseInt(data.transferToBankAccountId) : null,
      };
      return await apiRequest("POST", `/api/bank-accounts/${accountId}/transactions`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts", accountId, "transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      toast({ title: "Transaction created successfully" });
      setIsDialogOpen(false);
      form.reset();
    },
    onError: (error) => {
      if (isUnauthorizedError(error)) {
        toast({
          title: "Unauthorized",
          description: "You are logged out. Logging in again...",
          variant: "destructive",
        });
        setTimeout(() => {
          setLocation("/auth");
        }, 500);
        return;
      }
      toast({
        title: "Error",
        description: "Failed to create transaction",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: TransactionFormData }) => {
      const dbTransactionType = data.transactionType === "owner_contribution" ? "deposit"
        : data.transactionType === "owner_distribution" ? "withdrawal"
        : data.transactionType;
      const autoMemo = data.transactionType === "owner_contribution" ? "Owner's Contribution"
        : data.transactionType === "owner_distribution" ? "Owner's Distribution"
        : undefined;
      const payload = {
        transactionDate: new Date(data.transactionDate + 'T12:00:00'),
        transactionType: dbTransactionType,
        amount: data.amount,
        payee: data.payee || (autoMemo ? autoMemo : undefined),
        description: data.description || autoMemo,
        reference: data.reference,
        checkNumber: data.transactionType === "check" ? (data.checkNumber || data.reference || undefined) : undefined,
        vendorId: data.vendorId ? parseInt(data.vendorId) : null,
        accountId: data.accountId ? parseInt(data.accountId) : null,
        transferToBankAccountId: data.transferToBankAccountId ? parseInt(data.transferToBankAccountId) : null,
      };
      return await apiRequest("PATCH", `/api/bank-transactions/${id}`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts", accountId, "transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      toast({ title: "Transaction updated successfully" });
      setIsDialogOpen(false);
      setEditingTransaction(null);
      form.reset();
    },
    onError: (error) => {
      if (isUnauthorizedError(error)) {
        toast({
          title: "Unauthorized",
          description: "You are logged out. Logging in again...",
          variant: "destructive",
        });
        setTimeout(() => {
          setLocation("/auth");
        }, 500);
        return;
      }
      toast({
        title: "Error",
        description: "Failed to update transaction",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, linkedBillPaymentId }: TransactionWithRelations) => {
      const path = linkedBillPaymentId
        ? `/api/bill-payments/${linkedBillPaymentId}`
        : `/api/bank-transactions/${id}`;
      return apiRequest("DELETE", path);
    },
    onSuccess: (_, transaction) => {
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/bank-transactions"] });
      if (transaction.linkedBillPaymentId) {
        queryClient.invalidateQueries({ queryKey: ["/api/bills"] });
      }
      toast({ title: transaction.linkedBillPaymentId ? "Bill payment deleted" : "Transaction deleted" });
      setDeletingTransaction(null);
    },
    onError: (error) => {
      if (isUnauthorizedError(error)) {
        toast({
          title: "Unauthorized",
          description: "You are logged out. Logging in again...",
          variant: "destructive",
        });
        setTimeout(() => {
          setLocation("/auth");
        }, 500);
        return;
      }
      toast({
        title: "Delete failed",
        description: apiErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const handleOpenDialog = (transaction?: TransactionWithRelations) => {
    if (transaction) {
      setEditingTransaction(transaction);
      form.reset({
        transactionDate: transaction.transactionDate ? formatDateForInput(transaction.transactionDate) : "",
        transactionType: transaction.transactionType as "deposit" | "withdrawal" | "transfer" | "check",
        amount: transaction.amount || "",
        payee: transaction.payee || "",
        description: transaction.description || "",
        reference: transaction.reference || "",
        checkNumber: transaction.checkNumber || "",
        vendorId: transaction.vendorId?.toString() || "",
        accountId: transaction.accountId?.toString() || "",
        transferToBankAccountId: transaction.transferToBankAccountId?.toString() || "",
      });
    } else {
      setEditingTransaction(null);
      form.reset();
    }
    setIsDialogOpen(true);
  };

  const onSubmit = (data: TransactionFormData) => {
    if (editingTransaction) {
      updateMutation.mutate({ id: editingTransaction.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const formatCurrency = (value: string | null) => {
    const num = parseFloat(value || "0");
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(num);
  };

  const getTransactionIcon = (type: string, description?: string | null) => {
    if (description === "Owner's Contribution") {
      return <UserCheck className="h-4 w-4 text-emerald-600" />;
    }
    if (description === "Owner's Distribution") {
      return <UserMinus className="h-4 w-4 text-orange-600" />;
    }
    switch (type) {
      case "deposit":
        return <ArrowDownLeft className="h-4 w-4 text-green-600" />;
      case "withdrawal":
        return <ArrowUpRight className="h-4 w-4 text-red-600" />;
      case "transfer":
        return <ArrowLeftRight className="h-4 w-4 text-blue-600" />;
      case "payment":
        return <ArrowUpRight className="h-4 w-4 text-red-600" />;
      case "check":
        return <ArrowUpRight className="h-4 w-4 text-red-600" />;
      case "refund":
        return <ArrowDownLeft className="h-4 w-4 text-green-600" />;
      default:
        return null;
    }
  };

  const isCreditCard = bankAccount?.accountType === "credit_card";

  const calculateRunningBalance = () => {
    if (!transactions || !bankAccount) return [];
    
    let balance = parseFloat(bankAccount.openingBalance || "0");
    const sorted = [...transactions].sort((a, b) => 
      new Date(a.transactionDate || 0).getTime() - new Date(b.transactionDate || 0).getTime()
    );
    
    return sorted.map(t => {
      const amount = parseFloat(t.amount || "0");
      if (t.transactionType === "deposit" || t.transactionType === "refund") {
        if (isCreditCard) {
          balance -= amount;
        } else {
          balance += amount;
        }
      } else if (t.transactionType === "withdrawal" || t.transactionType === "transfer" || t.transactionType === "check") {
        if (isCreditCard) {
          balance += amount;
        } else {
          balance -= amount;
        }
      } else if (t.transactionType === "payment") {
        if (isCreditCard) {
          balance += amount;
        } else {
          balance -= amount;
        }
      }
      return { ...t, checkDetails: t.checkDetails || checkDetailsById.get(t.id) || null, runningBalance: balance };
    }).reverse();
  };

  const transactionsWithBalance = calculateRunningBalance();

  const hasActiveFilters = searchQuery || filterType !== "all" || filterDateFrom || filterDateTo || filterAmountMin || filterAmountMax;

  const filteredTransactions = transactionsWithBalance.filter(t => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchesSearch = 
        (t.payee || "").toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        (t.reference || "").toLowerCase().includes(q);
      if (!matchesSearch) return false;
    }
    if (filterType !== "all" && t.transactionType !== filterType) return false;
    if (filterDateFrom && t.transactionDate) {
      const txDate = formatDateForInput(t.transactionDate);
      if (txDate < filterDateFrom) return false;
    }
    if (filterDateTo && t.transactionDate) {
      const txDate = formatDateForInput(t.transactionDate);
      if (txDate > filterDateTo) return false;
    }
    if (filterAmountMin) {
      const amt = parseFloat(t.amount || "0");
      if (amt < parseFloat(filterAmountMin)) return false;
    }
    if (filterAmountMax) {
      const amt = parseFloat(t.amount || "0");
      if (amt > parseFloat(filterAmountMax)) return false;
    }
    return true;
  });

  const clearFilters = () => {
    setSearchQuery("");
    setFilterType("all");
    setFilterDateFrom("");
    setFilterDateTo("");
    setFilterAmountMin("");
    setFilterAmountMax("");
  };

  const activeVendors = vendors?.filter(v => v.isActive);
  const purchaseAccounts = accounts?.filter(isPurchaseAccount);
  const revenueAccounts = accounts?.filter(a => a.accountType === "revenue" && a.isActive);
  const equityAccounts = accounts?.filter(a => a.accountType === "equity" && a.isActive);
  const otherBankAccounts = bankAccounts?.filter(b => b.id !== accountId && b.isActive);

  const isLoading = accountLoading || transactionsLoading;

  if (!accountId) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/bank-accounts">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <h1 className="text-3xl font-semibold">Bank Register</h1>
        </div>
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={ClipboardList}
              title="No account selected"
              description="Please select a bank account to view its register"
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/bank-accounts">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-semibold">Bank Register</h1>
            <p className="text-muted-foreground mt-1">Loading...</p>
          </div>
        </div>
        <ListSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/bank-accounts">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-semibold text-foreground">
              {bankAccount?.name || "Bank Register"}
            </h1>
            <p className="text-muted-foreground mt-1">
              {bankAccount?.bankName} • Balance: {formatCurrency(bankAccount?.currentBalance || "0")}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href={`/bank-reconciliation/${accountId}`}>
            <Button variant="outline" data-testid="button-reconcile">
              Reconcile
            </Button>
          </Link>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => handleOpenDialog()} data-testid="button-add-transaction">
                <Plus className="h-4 w-4 mr-2" />
                Add Transaction
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>
                  {editingTransaction ? "Edit Transaction" : "Add Transaction"}
                </DialogTitle>
                <DialogDescription className="sr-only">{editingTransaction ? "Edit transaction details" : "Add a new transaction"}</DialogDescription>
              </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="transactionDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Date *</FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            {...field}
                            data-testid="input-transaction-date"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="transactionType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Type *</FormLabel>
                        <Select onValueChange={(next) => {
                          if (next !== field.value) {
                            form.setValue("accountId", "");
                            form.setValue("vendorId", "");
                            form.setValue("transferToBankAccountId", "");
                          }
                          field.onChange(next);
                        }} value={field.value}>
                          <FormControl>
                            <SelectTrigger data-testid="select-transaction-type">
                              <SelectValue placeholder="Select type" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="deposit">Deposit</SelectItem>
                            <SelectItem value="withdrawal">Withdrawal</SelectItem>
                            <SelectItem value="check">Check</SelectItem>
                            <SelectItem value="transfer">Transfer</SelectItem>
                            <SelectItem value="owner_contribution">Owner's Contribution</SelectItem>
                            <SelectItem value="owner_distribution">Owner's Distribution</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="amount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Amount *</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            {...field}
                            data-testid="input-transaction-amount"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="reference"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Check # / Ref</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Reference"
                            {...field}
                            data-testid="input-transaction-reference"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                {transactionType === "check" && (
                  <FormField
                    control={form.control}
                    name="checkNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Check Number</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Check number"
                            {...field}
                            data-testid="input-transaction-check-number"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                <FormField
                  control={form.control}
                  name="payee"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Payee</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Payee name"
                          {...field}
                          data-testid="input-transaction-payee"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {(transactionType === "withdrawal" || transactionType === "check") && (
                  <>
                    <FormField
                      control={form.control}
                      name="vendorId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Vendor</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select vendor" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {activeVendors?.map((vendor) => (
                                <SelectItem key={vendor.id} value={vendor.id.toString()}>
                                  {vendor.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="accountId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Category</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select category" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {purchaseAccounts?.map((account) => (
                                <SelectItem key={account.id} value={account.id.toString()}>
                                  {account.code} - {account.name}{account.accountType === "asset" ? " (Asset)" : ""}
                                </SelectItem>
                              ))}
                              {equityAccounts && equityAccounts.length > 0 && (
                                <>
                                  <SelectItem value="_equity_separator" disabled>── Equity ──</SelectItem>
                                  {equityAccounts.map((account) => (
                                    <SelectItem key={account.id} value={account.id.toString()}>
                                      {account.code} - {account.name}
                                    </SelectItem>
                                  ))}
                                </>
                              )}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </>
                )}
                {transactionType === "deposit" && (
                  <FormField
                    control={form.control}
                    name="accountId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Category</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {revenueAccounts?.map((account) => (
                              <SelectItem key={account.id} value={account.id.toString()}>
                                {account.code} - {account.name}
                              </SelectItem>
                            ))}
                            {equityAccounts && equityAccounts.length > 0 && (
                              <>
                                <SelectItem value="_equity_separator" disabled>── Equity ──</SelectItem>
                                {equityAccounts.map((account) => (
                                  <SelectItem key={account.id} value={account.id.toString()}>
                                    {account.code} - {account.name}
                                  </SelectItem>
                                ))}
                              </>
                            )}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                {transactionType === "transfer" && (
                  <FormField
                    control={form.control}
                    name="transferToBankAccountId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Transfer To</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select account" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {otherBankAccounts?.map((account) => (
                              <SelectItem key={account.id} value={account.id.toString()}>
                                {account.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                {(transactionType === "owner_contribution" || transactionType === "owner_distribution") && (
                  <FormField
                    control={form.control}
                    name="accountId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Equity Account</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger data-testid="select-equity-account">
                              <SelectValue placeholder="Select equity account" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {equityAccounts?.map((account) => (
                              <SelectItem key={account.id} value={account.id.toString()}>
                                {account.code} - {account.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Memo</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Description"
                          {...field}
                          data-testid="input-transaction-description"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end gap-2 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    data-testid="button-save-transaction"
                  >
                    {editingTransaction ? "Update" : "Create"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search payee, memo, check #..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
            data-testid="input-register-search"
          />
        </div>
        <Button
          variant={showFilters ? "secondary" : "outline"}
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
          data-testid="button-toggle-filters"
        >
          <Filter className="h-4 w-4 mr-2" />
          Filters
          {hasActiveFilters && (
            <Badge variant="default" className="ml-2 h-5 px-1.5 text-xs">
              On
            </Badge>
          )}
        </Button>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="button-clear-filters">
            <X className="h-4 w-4 mr-1" />
            Clear
          </Button>
        )}
        {hasActiveFilters && transactionsWithBalance.length > 0 && (
          <span className="text-sm text-muted-foreground" data-testid="text-filter-count">
            Showing {filteredTransactions.length} of {transactionsWithBalance.length}
          </span>
        )}
      </div>

      {showFilters && (
        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Type</label>
                <Select value={filterType} onValueChange={setFilterType}>
                  <SelectTrigger data-testid="select-filter-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="deposit">Deposit</SelectItem>
                    <SelectItem value="withdrawal">Withdrawal</SelectItem>
                    <SelectItem value="transfer">Transfer</SelectItem>
                    <SelectItem value="payment">Payment</SelectItem>
                    <SelectItem value="check">Check</SelectItem>
                    <SelectItem value="refund">Refund</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">From Date</label>
                <Input
                  type="date"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  data-testid="input-filter-date-from"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">To Date</label>
                <Input
                  type="date"
                  value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                  data-testid="input-filter-date-to"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Min $</label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={filterAmountMin}
                    onChange={(e) => setFilterAmountMin(e.target.value)}
                    data-testid="input-filter-amount-min"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Max $</label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={filterAmountMax}
                    onChange={(e) => setFilterAmountMax(e.target.value)}
                    data-testid="input-filter-amount-max"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          {!transactionsWithBalance || transactionsWithBalance.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={ClipboardList}
                title="No transactions yet"
                description="Add your first transaction to start tracking"
              />
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Search}
                title="No matching transactions"
                description="Try adjusting your search or filters"
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-muted/50">
                  <tr className="text-left text-sm">
                    <th className="p-3 w-10">
                      <Checkbox />
                    </th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Ref</th>
                    <th className="p-3">Payee / Description</th>
                    <th className="p-3 text-right">Payment</th>
                    <th className="p-3 text-right">Deposit</th>
                    <th className="p-3 text-right">Balance</th>
                    <th className="p-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredTransactions.map((transaction) => {
                    const linkedRecord = getLinkedRecord(transaction);
                    return <tr
                      key={transaction.id}
                      className={`hover:bg-muted/30 transition-colors duration-500 ${highlightedTxnId === transaction.id ? "bg-primary/10 ring-2 ring-primary/30" : ""}`}
                      data-testid={`transaction-row-${transaction.id}`}
                    >
                      <td className="p-3">
                        <Checkbox
                          checked={transaction.isCleared ?? false}
                          data-testid={`checkbox-cleared-${transaction.id}`}
                        />
                      </td>
                      <td className="p-3 text-sm">
                        {transaction.transactionDate ? format(parseLocalDateFromISO(transaction.transactionDate)!, "MM/dd/yy") : "-"}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-1">
                          {getTransactionIcon(transaction.transactionType, transaction.description)}
                          <span className="text-sm capitalize">
                            {transaction.description === "Owner's Contribution" ? "Owner's Contribution"
                              : transaction.description === "Owner's Distribution" ? "Owner's Distribution"
                              : transaction.transactionType}
                          </span>
                        </div>
                      </td>
                      <td className="p-3 text-sm text-muted-foreground" data-testid={`text-ref-${transaction.id}`}>
                        {transaction.transactionType === "check" ? (transaction.checkNumber || transaction.reference || "-") : (transaction.reference || "-")}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <div>
                            <p className="font-medium text-sm">{transaction.payee || transaction.description || "-"}</p>
                            {transaction.payee && transaction.description && (
                              <p className="text-xs text-muted-foreground">{transaction.description}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            {transaction.checkDetails && <Link href="/write-check"><Badge variant="outline" className="text-xs cursor-pointer">Check history</Badge></Link>}
                            {transaction.linkedExpenseId && (
                              <Link href={`/expenses?highlight=${transaction.linkedExpenseId}`}>
                                <Badge variant="outline" className="text-xs cursor-pointer hover:bg-muted gap-1" data-testid={`link-expense-${transaction.id}`}>
                                  <Receipt className="h-3 w-3" />
                                  Expense
                                </Badge>
                              </Link>
                            )}
                            {transaction.linkedBillId && (
                              <Link href={`/bills/${transaction.linkedBillId}`}>
                                <Badge variant="outline" className="text-xs cursor-pointer hover:bg-muted gap-1" data-testid={`link-bill-${transaction.id}`}>
                                  <FileText className="h-3 w-3" />
                                  Bill
                                </Badge>
                              </Link>
                            )}
                            {transaction.linkedDepositId && (
                              <Link href={`/deposits?highlight=${transaction.linkedDepositId}`}>
                                <Badge variant="outline" className="text-xs cursor-pointer hover:bg-muted gap-1" data-testid={`link-deposit-${transaction.id}`}>
                                  <Banknote className="h-3 w-3" />
                                  Deposit
                                </Badge>
                              </Link>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-3 text-right text-sm">
                        {transaction.transactionType === "withdrawal" || transaction.transactionType === "transfer" || transaction.transactionType === "payment" || transaction.transactionType === "check"
                          ? formatCurrency(transaction.amount)
                          : "-"}
                      </td>
                      <td className="p-3 text-right text-sm">
                        {transaction.transactionType === "deposit" || transaction.transactionType === "refund"
                          ? formatCurrency(transaction.amount)
                          : "-"}
                      </td>
                      <td className="p-3 text-right font-medium text-sm">
                        {formatCurrency(transaction.runningBalance?.toString() || "0")}
                      </td>
                      <td className="p-3">
                        {transaction.checkDetails ? <CheckRecordActions check={{ id: transaction.id, bankAccountId: transaction.bankAccountId, amount: transaction.amount, checkDetails: transaction.checkDetails }} /> : <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label="Transaction actions">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {linkedRecord && (
                              <DropdownMenuItem asChild>
                                <Link href={linkedRecord.href}>
                                  <ExternalLink className="h-4 w-4 mr-2" />
                                  {linkedRecord.label}
                                </Link>
                              </DropdownMenuItem>
                            )}
                            {!transaction.linkedBillPaymentId && !transaction.linkedJournalEntryId && (
                              <DropdownMenuItem onSelect={() => handleOpenDialog(transaction)}>
                                <Pencil className="h-4 w-4 mr-2" />
                                Edit
                              </DropdownMenuItem>
                            )}
                            {(!linkedRecord || transaction.linkedBillPaymentId) && (
                              <DropdownMenuItem
                                className="text-destructive"
                                onSelect={() => setDeletingTransaction(transaction)}
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                {transaction.linkedBillPaymentId ? "Delete bill payment" : "Delete"}
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>}
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={!!deletingTransaction}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeletingTransaction(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deletingTransaction?.linkedBillPaymentId ? "Delete bill payment" : "Delete transaction"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deletingTransaction?.linkedBillPaymentId
                ? `Delete the ${formatCurrency(deletingTransaction.amount)} payment? This updates the bill and bank register balances.`
                : "Are you sure you want to delete this transaction? This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                if (deletingTransaction && !deleteMutation.isPending) deleteMutation.mutate(deletingTransaction);
              }}
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
