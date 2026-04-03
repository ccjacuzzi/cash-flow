"use client";

import { useActionState, useMemo, useState } from "react";

import { deleteTransaction, updateTransaction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

type TransactionRow = {
  id: string;
  amount: number;
  category_id: string | null;
  credit_rule_id?: string | null;
  date: string;
  notes?: string | null;
  user_id?: string | null;
  type?: "expense" | "income" | null;
};

type CategoryOption = {
  id: string;
  name: string;
};

type ProfileOption = {
  id: string;
  email: string | null;
};

type Props = {
  transactions: TransactionRow[];
  categories: CategoryOption[];
  creditDebtRules: { id: string; name: string }[];
  profiles: ProfileOption[];
};

export function TransactionsTable({ transactions, categories, creditDebtRules, profiles }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editOnCredit, setEditOnCredit] = useState(false);
  const [editType, setEditType] = useState<"expense" | "income">("expense");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [showAdditionalFilters, setShowAdditionalFilters] = useState(false);
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense">("all");
  const [creditFilter, setCreditFilter] = useState<"all" | "credit">("all");
  const [amountFilter, setAmountFilter] = useState<
    "all" | "lt-25" | "25-100" | "100-250" | "250-plus"
  >("all");
  const [dateFilter, setDateFilter] = useState<"all" | "7d" | "30d" | "this-month">("all");
  const [dateRangeStart, setDateRangeStart] = useState<string>("");
  const [dateRangeEnd, setDateRangeEnd] = useState<string>("");
  const [state, formAction] = useActionState(updateTransaction, {
    status: "idle",
    error: "",
    transactionId: "",
  });
  const [deleteState, deleteAction] = useActionState(deleteTransaction, {
    status: "idle",
    error: "",
    transactionId: "",
  });

  const categoryLookup = useMemo(() => {
    return new Map(categories.map((category) => [category.id, category.name]));
  }, [categories]);
  const creditRuleLookup = useMemo(() => {
    return new Map(creditDebtRules.map((rule) => [rule.id, rule.name]));
  }, [creditDebtRules]);
  const profileLookup = useMemo(() => {
    return new Map(profiles.map((profile) => [profile.id, profile.email]));
  }, [profiles]);
  const filteredTransactions = useMemo(() => {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfSevenDays = new Date(now);
    startOfSevenDays.setDate(startOfSevenDays.getDate() - 7);
    const startOfThirtyDays = new Date(now);
    startOfThirtyDays.setDate(startOfThirtyDays.getDate() - 30);
    const hasRange = Boolean(dateRangeStart || dateRangeEnd);
    const rangeStart = dateRangeStart ? new Date(`${dateRangeStart}T00:00:00`) : null;
    const rangeEnd = dateRangeEnd ? new Date(`${dateRangeEnd}T23:59:59.999`) : null;

    return transactions.filter((transaction) => {
      if (categoryFilter !== "all" && transaction.category_id !== categoryFilter) {
        return false;
      }

      if (typeFilter !== "all") {
        const entryType = transaction.type === "income" ? "income" : "expense";
        if (entryType !== typeFilter) {
          return false;
        }
      }

      if (creditFilter === "credit" && !transaction.credit_rule_id) {
        return false;
      }

      const amount = Number(transaction.amount);
      switch (amountFilter) {
        case "lt-25":
          if (!(amount < 25)) return false;
          break;
        case "25-100":
          if (!(amount >= 25 && amount <= 100)) return false;
          break;
        case "100-250":
          if (!(amount > 100 && amount <= 250)) return false;
          break;
        case "250-plus":
          if (!(amount > 250)) return false;
          break;
        default:
          break;
      }

      if (!hasRange && dateFilter !== "all") {
        const txnDate = new Date(transaction.date);
        if (Number.isNaN(txnDate.getTime())) {
          return false;
        }
        if (dateFilter === "7d" && txnDate < startOfSevenDays) return false;
        if (dateFilter === "30d" && txnDate < startOfThirtyDays) return false;
        if (dateFilter === "this-month" && txnDate < startOfMonth) return false;
      }

      if (hasRange) {
        const txnDate = new Date(transaction.date);
        if (Number.isNaN(txnDate.getTime())) {
          return false;
        }
        if (rangeStart && txnDate < rangeStart) return false;
        if (rangeEnd && txnDate > rangeEnd) return false;
      }

      return true;
    });
  }, [
    amountFilter,
    categoryFilter,
    creditFilter,
    dateFilter,
    dateRangeEnd,
    dateRangeStart,
    typeFilter,
    transactions,
  ]);

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl text-slate-900">All transactions</h2>
          <p className="mt-1 text-sm text-slate-500">
            Edit amounts, dates, or categories as needed.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-full bg-white/70 p-1 text-xs font-semibold text-slate-600">
        <button
          type="button"
          onClick={() => setCategoryFilter("all")}
          className={
            categoryFilter === "all"
              ? "rounded-full bg-slate-900 px-3 py-1 text-white"
              : "rounded-full px-3 py-1 hover:text-slate-900"
          }
        >
          All
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() =>
              setCategoryFilter((current) => (current === category.id ? "all" : category.id))
            }
            className={
              categoryFilter === category.id
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            {category.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setTypeFilter((current) => (current === "income" ? "all" : "income"))}
          className={
            typeFilter === "income"
              ? "rounded-full bg-slate-900 px-3 py-1 text-white"
              : "rounded-full px-3 py-1 hover:text-slate-900"
          }
        >
          Income
        </button>
        <button
          type="button"
          onClick={() => setShowAdditionalFilters((current) => !current)}
          className="ml-auto rounded-full px-3 py-1 text-slate-500 hover:text-slate-900"
        >
          {showAdditionalFilters ? "Hide additional filters" : "Show additional filters"}
        </button>
      </div>

      {showAdditionalFilters ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600">
        <div className="flex flex-wrap items-center gap-2 rounded-full bg-white/70 p-1">
          <button
            type="button"
            onClick={() => setCreditFilter("all")}
            className={
              creditFilter === "all"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            All spend
          </button>
          <button
            type="button"
            onClick={() =>
              setCreditFilter((current) => (current === "credit" ? "all" : "credit"))
            }
            className={
              creditFilter === "credit"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            On credit
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-full bg-white/70 p-1">
          <button
            type="button"
            onClick={() => setAmountFilter("all")}
            className={
              amountFilter === "all"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            Any amount
          </button>
          <button
            type="button"
            onClick={() =>
              setAmountFilter((current) => (current === "lt-25" ? "all" : "lt-25"))
            }
            className={
              amountFilter === "lt-25"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            Under $25
          </button>
          <button
            type="button"
            onClick={() =>
              setAmountFilter((current) => (current === "25-100" ? "all" : "25-100"))
            }
            className={
              amountFilter === "25-100"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            $25–$100
          </button>
          <button
            type="button"
            onClick={() =>
              setAmountFilter((current) => (current === "100-250" ? "all" : "100-250"))
            }
            className={
              amountFilter === "100-250"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            $100–$250
          </button>
          <button
            type="button"
            onClick={() =>
              setAmountFilter((current) => (current === "250-plus" ? "all" : "250-plus"))
            }
            className={
              amountFilter === "250-plus"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            $250+
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-full bg-white/70 p-1">
          <button
            type="button"
            onClick={() => setDateFilter("all")}
            className={
              dateFilter === "all"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            All time
          </button>
          <button
            type="button"
            onClick={() => setDateFilter((current) => (current === "7d" ? "all" : "7d"))}
            className={
              dateFilter === "7d"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            Last 7 days
          </button>
          <button
            type="button"
            onClick={() => setDateFilter((current) => (current === "30d" ? "all" : "30d"))}
            className={
              dateFilter === "30d"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            Last 30 days
          </button>
          <button
            type="button"
            onClick={() =>
              setDateFilter((current) => (current === "this-month" ? "all" : "this-month"))
            }
            className={
              dateFilter === "this-month"
                ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                : "rounded-full px-3 py-1 hover:text-slate-900"
            }
          >
            This month
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-full bg-white/70 p-1">
          <div className="flex items-center gap-2 px-2 py-1">
            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
              Date range
            </label>
            <input
              type="date"
              value={dateRangeStart}
              onChange={(event) => {
                setDateRangeStart(event.target.value);
                setDateFilter("all");
              }}
              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
              aria-label="Start date"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={dateRangeEnd}
              onChange={(event) => {
                setDateRangeEnd(event.target.value);
                setDateFilter("all");
              }}
              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
              aria-label="End date"
            />
            <button
              type="button"
              onClick={() => {
                setDateRangeStart("");
                setDateRangeEnd("");
              }}
              className="rounded-full px-2 py-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              Clear
            </button>
          </div>
        </div>
      </div>
      ) : null}

      <div className="mt-6 space-y-3">
        {filteredTransactions.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
            No transactions match this filter.
          </p>
        ) : (
          filteredTransactions.map((transaction) => {
            const isEditing = editingId === transaction.id;
            const formattedDate = new Date(transaction.date)
              .toISOString()
              .slice(0, 16);
            const displayType = transaction.type === "income" ? "income" : "expense";
            const categoryLabel = displayType === "income"
              ? "Income"
              : categoryLookup.get(transaction.category_id ?? "") ?? "Unknown";

            return (
              <div key={transaction.id} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {categoryLabel}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(transaction.date).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                      {transaction.notes ? ` · ${transaction.notes}` : ""}
                      {transaction.credit_rule_id
                        ? ` · On credit: ${creditRuleLookup.get(transaction.credit_rule_id) ?? "Unknown"}`
                        : ""}
                      {transaction.user_id
                        ? ` · Entered by ${profileLookup.get(transaction.user_id) ?? "Unknown"}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "text-sm font-semibold",
                        displayType === "income" ? "text-emerald-600" : "text-slate-900",
                      )}
                    >
                      {displayType === "income" ? "+" : "-"}
                      {currencyFormatter.format(Number(transaction.amount))}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (isEditing) {
                          setEditingId(null);
                          setEditOnCredit(false);
                          setEditType("expense");
                        } else {
                          setEditingId(transaction.id);
                          setEditOnCredit(Boolean(transaction.credit_rule_id));
                          setEditType(displayType);
                        }
                      }}
                    >
                      {isEditing ? "Close" : "Edit"}
                    </Button>
                    <form action={deleteAction}>
                      <input type="hidden" name="id" value={transaction.id} />
                      <Button type="submit" size="sm" variant="destructive">
                        Delete
                      </Button>
                    </form>
                  </div>
                </div>

                {isEditing ? (
                  <form
                    action={formAction}
                    className="rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <input type="hidden" name="id" value={transaction.id} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                          Type
                        </label>
                        <select
                          name="type"
                          value={editType}
                          onChange={(event) => {
                            const nextType = event.target.value as "expense" | "income";
                            setEditType(nextType);
                            if (nextType === "income") {
                              setEditOnCredit(false);
                            }
                          }}
                          className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
                        >
                          <option value="expense">Expense</option>
                          <option value="income">Income</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                          Amount
                        </label>
                        <Input
                          name="amount"
                          type="number"
                          step="0.01"
                          defaultValue={Number(transaction.amount)}
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                          Date
                        </label>
                        <Input
                          name="date"
                          type="datetime-local"
                          defaultValue={formattedDate}
                          required
                        />
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {editType === "expense" ? (
                        <div className="space-y-2">
                          <label className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                            Category
                          </label>
                          <select
                            name="categoryId"
                            defaultValue={transaction.category_id ?? ""}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
                          >
                            {categories.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                      <div className="space-y-2">
                        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                          Notes
                        </label>
                        <Input name="notes" defaultValue={transaction.notes ?? ""} />
                      </div>
                    </div>

                    {editType === "expense" ? (
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                          <input
                            id={`on-credit-${transaction.id}`}
                            name="onCredit"
                            type="checkbox"
                            checked={editOnCredit}
                            onChange={(event) => setEditOnCredit(event.target.checked)}
                            disabled={creditDebtRules.length === 0}
                            className="h-4 w-4 rounded border border-slate-300 disabled:bg-slate-100"
                          />
                          <label
                            htmlFor={`on-credit-${transaction.id}`}
                            className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400"
                          >
                            On credit
                          </label>
                          {creditDebtRules.length === 0 ? (
                            <span className="text-xs text-slate-500">
                              Add a credit debt rule to enable this.
                            </span>
                          ) : null}
                        </div>
                        {editOnCredit && creditDebtRules.length > 0 ? (
                          <div className="min-w-[220px] flex-1 space-y-2">
                            <label className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                              Credit rule
                            </label>
                            <select
                              name="creditRuleId"
                              defaultValue={transaction.credit_rule_id ?? ""}
                              className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
                              required
                            >
                              <option value="" disabled>
                                Choose a credit rule
                              </option>
                              {creditDebtRules.map((rule) => (
                                <option key={rule.id} value={rule.id}>
                                  {rule.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <Button type="submit" size="sm">
                        Save
                      </Button>
                      {state.status === "error" && state.transactionId === transaction.id ? (
                        <span className="text-xs text-rose-600">{state.error}</span>
                      ) : null}
                      {state.status === "success" && state.transactionId === transaction.id ? (
                        <span className="text-xs text-emerald-600">Saved.</span>
                      ) : null}
                      {deleteState.status === "error" && deleteState.transactionId === transaction.id ? (
                        <span className="text-xs text-rose-600">{deleteState.error}</span>
                      ) : null}
                      <span
                        className={cn(
                          "text-xs",
                          state.status === "success" && state.transactionId === transaction.id
                            ? "text-emerald-600"
                            : "text-transparent",
                        )}
                      >
                        Saved.
                      </span>
                    </div>
                  </form>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
