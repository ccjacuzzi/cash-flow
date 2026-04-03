"use client";

import { useActionState, useEffect, useMemo, useState } from "react";

import {
  addCategory,
  applyRecurringRuleShift,
  confirmRecurringRuleOccurrence,
  deleteCategory,
  transferBudget,
  updateCategoryBudget,
} from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Category, DailyProjection } from "@/lib/cashflow";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

type TransactionSummary = {
  id: string;
  amount: number;
  categoryName: string;
  date: string;
  notes?: string | null;
  type?: "expense" | "income";
};

type ProjectionRow = Omit<DailyProjection, "date"> & {
  date: string;
  variableSpent: number;
};

type DetailItem = {
  id: string;
  label: string;
  amount: number;
  meta?: string;
  kind: "rule" | "transaction";
  ruleId?: string;
  occurrenceDateKey?: string;
  originalDateKey?: string;
  isConfirmed?: boolean;
  isOverride?: boolean;
};

type SuggestionRow = {
  ruleId: string;
  ruleName: string;
  fromDate: string;
  toDate: string;
  impact: number;
  problemDate: string;
};

type Props = {
  categories: Category[];
  dailyProjections: ProjectionRow[];
  recentTransactions: TransactionSummary[];
  suggestions: SuggestionRow[];
  lowBalanceThreshold: number;
  hasThresholdRisk: boolean;
  dailyDetails: Record<
    string,
    {
      income: DetailItem[];
      bills: DetailItem[];
      variable: DetailItem[];
    }
  >;
};

export function CashFlowTabs({
  categories,
  dailyProjections,
  recentTransactions,
  suggestions,
  lowBalanceThreshold,
  hasThresholdRisk,
  dailyDetails,
}: Props) {
  const [active, setActive] = useState<"overview" | "cashflow">("overview");
  const [editingCategories, setEditingCategories] = useState(false);
  const [detailDateKey, setDetailDateKey] = useState<string | null>(null);
  const [detailType, setDetailType] = useState<"income" | "bills" | "variable">("income");
  const [budgetState, budgetAction] = useActionState(updateCategoryBudget, {
    status: "idle",
    error: "",
  });
  const [categoryState, categoryAction] = useActionState(addCategory, {
    status: "idle",
    error: "",
  });
  const [deleteState, deleteAction] = useActionState(deleteCategory, {
    status: "idle",
    error: "",
    categoryId: "",
  });
  const [transferState, transferAction] = useActionState(transferBudget, {
    status: "idle",
    error: "",
  });
  const [shiftState, shiftAction] = useActionState(applyRecurringRuleShift, {
    status: "idle",
    error: "",
    ruleId: "",
  });
  const [occurrenceShiftState, occurrenceShiftAction] = useActionState(applyRecurringRuleShift, {
    status: "idle",
    error: "",
    ruleId: "",
  });
  const [confirmState, confirmAction] = useActionState(confirmRecurringRuleOccurrence, {
    status: "idle",
    error: "",
    ruleId: "",
    occurrenceDate: "",
  });
  const [appliedShiftIds, setAppliedShiftIds] = useState<Set<string>>(new Set());
  const [shiftMessage, setShiftMessage] = useState("");
  const [editingOccurrence, setEditingOccurrence] = useState<{
    ruleId: string;
    occurrenceDateKey: string;
  } | null>(null);

  useEffect(() => {
    if (shiftState.status === "success" && shiftState.ruleId) {
      setAppliedShiftIds((prev) => new Set(prev).add(shiftState.ruleId ?? ""));
      setShiftMessage("Shift applied. Projection updated.");
      const timer = window.setTimeout(() => {
        setShiftMessage("");
      }, 2500);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [shiftState.ruleId, shiftState.status]);

  const sortedCategories = useMemo(() => {
    return [...categories].sort((a, b) => {
      if (a.is_essential !== b.is_essential) {
        return a.is_essential ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [categories]);

  const overspentEssential = useMemo(() => {
    return categories.filter(
      (category) =>
        category.is_essential && category.spent_this_month > category.monthly_budget,
    );
  }, [categories]);

  const categoriesWithRemaining = useMemo(() => {
    return categories.filter(
      (category) => category.monthly_budget - category.spent_this_month > 0,
    );
  }, [categories]);
  const todayKey = new Date().toISOString().slice(0, 10);
  const detailDate = detailDateKey ? new Date(`${detailDateKey}T00:00:00`) : null;
  const isReachedDate = Boolean(detailDateKey && detailDateKey <= todayKey);
  const detailItems =
    detailDateKey && dailyDetails[detailDateKey]
      ? dailyDetails[detailDateKey][detailType]
      : [];
  const detailTitle =
    detailType === "income"
      ? "Income"
      : detailType === "bills"
        ? "Bills"
        : "Variable spend";
  const hasSuggestions = suggestions.length > 0;

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center gap-2 rounded-full bg-white/70 p-1 shadow-sm backdrop-blur">
        <button
          type="button"
          onClick={() => setActive("overview")}
          className={cn(
            "rounded-full px-4 py-2 text-sm font-semibold transition",
            active === "overview"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900",
          )}
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => setActive("cashflow")}
          className={cn(
            "rounded-full px-4 py-2 text-sm font-semibold transition",
            active === "cashflow"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900",
          )}
        >
          Cash Flow
        </button>
      </div>

      {active === "overview" ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm lg:col-span-2">
            <h3 className="font-display text-xl text-slate-900">Suggested bill shifts</h3>
            <p className="mt-1 text-sm text-slate-500">
              Keep balances above {currencyFormatter.format(lowBalanceThreshold)}.
            </p>
            <div className="mt-4 space-y-3">
              {shiftMessage ? (
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700">
                  {shiftMessage}
                </div>
              ) : null}
              {!hasSuggestions ? (
                <p className="text-sm text-slate-500">
                  {hasThresholdRisk
                    ? "No available shifts avoid going below the threshold."
                    : "All projected balances stay above the threshold."}
                </p>
              ) : (
                suggestions.map((suggestion) => {
                  if (appliedShiftIds.has(suggestion.ruleId)) {
                    return null;
                  }
                  const fromDate = new Date(suggestion.fromDate);
                  const toDate = new Date(suggestion.toDate);
                  const problemDate = new Date(suggestion.problemDate);
                  const isApplied =
                    shiftState.status === "success" && shiftState.ruleId === suggestion.ruleId;
                  return (
                  <div
                    key={`${suggestion.ruleId}-${suggestion.toDate}`}
                    className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3"
                  >
                    <p className="text-sm font-semibold text-emerald-900">
                      Move {suggestion.ruleName} to {toDate.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                    <p className="mt-1 text-xs text-emerald-800">
                      From {fromDate.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })} to avoid dipping below the threshold on{" "}
                      {problemDate.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}.
                    </p>
                    <form action={shiftAction} className="mt-3 flex items-center gap-3">
                      <input type="hidden" name="ruleId" value={suggestion.ruleId} />
                      <input type="hidden" name="originalDate" value={suggestion.fromDate} />
                      <input type="hidden" name="newDate" value={suggestion.toDate} />
                      <Button type="submit" size="sm">
                        {isApplied ? "Applied" : "Apply shift"}
                      </Button>
                      {shiftState.status === "error" && shiftState.ruleId === suggestion.ruleId ? (
                        <span className="text-xs text-rose-600">{shiftState.error}</span>
                      ) : null}
                    </form>
                  </div>
                  );
                })
              )}
            </div>
          </section>
          <section className="rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm">
            <h3 className="font-display text-xl text-slate-900">
              Variable expenses
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Essential categories are pinned at the top.
            </p>
            {overspentEssential.length > 0 ? (
              <form
                action={transferAction}
                className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4"
              >
                <p className="text-sm font-semibold text-amber-900">
                  One or more essential budgets are over the limit.
                </p>
                <p className="mt-1 text-xs text-amber-700">
                  Transfer funds from another category to keep essential spending covered.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700">
                      Overspent
                    </label>
                    <select
                      name="toCategoryId"
                      className="h-10 w-full rounded-md border border-amber-200 bg-white px-3 text-sm text-slate-900"
                      required
                    >
                      {overspentEssential.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700">
                      Pull from
                    </label>
                    <select
                      name="fromCategoryId"
                      className="h-10 w-full rounded-md border border-amber-200 bg-white px-3 text-sm text-slate-900"
                      required
                    >
                      {categoriesWithRemaining.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700">
                      Amount
                    </label>
                    <Input
                      name="amount"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      className="h-10 text-sm"
                      required
                    />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button type="submit" size="sm">
                    Transfer budget
                  </Button>
                  {transferState.status === "error" ? (
                    <span className="text-xs text-rose-600">{transferState.error}</span>
                  ) : null}
                  {transferState.status === "success" ? (
                    <span className="text-xs text-emerald-600">Transferred.</span>
                  ) : null}
                </div>
              </form>
            ) : null}
            <div className="mt-6 space-y-4">
              {sortedCategories.map((category) => {
                const spent = category.spent_this_month;
                const budget = category.monthly_budget;
                const percent = budget > 0 ? Math.min(100, (spent / budget) * 100) : 0;

                return (
                  <div key={category.id} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {category.name}
                        </span>
                        {category.is_essential ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            Essential
                          </span>
                        ) : null}
                      </div>
                      <span className="text-slate-500">
                        {currencyFormatter.format(spent)} / {currencyFormatter.format(budget)}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          percent > 90 ? "bg-rose-500" : "bg-emerald-500",
                        )}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    {editingCategories ? (
                      <form action={budgetAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="categoryId" value={category.id} />
                        <Input
                          name="monthlyBudget"
                          type="number"
                          step="0.01"
                          min="0"
                          defaultValue={budget}
                          className="h-8 w-32 text-xs"
                        />
                        <Button type="submit" size="sm" variant="outline">
                          Update
                        </Button>
                      </form>
                    ) : null}
                    {editingCategories ? (
                      <form action={deleteAction} className="flex items-center gap-2">
                        <input type="hidden" name="categoryId" value={category.id} />
                        <Button type="submit" size="sm" variant="destructive">
                          Remove
                        </Button>
                        {deleteState.status === "error" && deleteState.categoryId === category.id ? (
                          <span className="text-xs text-rose-600">{deleteState.error}</span>
                        ) : null}
                      </form>
                    ) : null}
                  </div>
                );
              })}
              {sortedCategories.length === 0 ? (
                <p className="text-sm text-slate-500">No categories yet.</p>
              ) : null}
            </div>

            {editingCategories ? (
              <form action={categoryAction} className="mt-6 rounded-2xl border border-slate-200 bg-white p-4">
                <h4 className="text-sm font-semibold text-slate-900">Add category</h4>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Input name="name" placeholder="Name" required className="h-9 text-sm" />
                  <Input
                    name="monthlyBudget"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Monthly budget"
                    required
                    className="h-9 text-sm"
                  />
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Input name="icon" placeholder="Icon (optional)" className="h-9 text-sm" />
                  <Input name="color" placeholder="Color (optional)" className="h-9 text-sm" />
                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input type="checkbox" name="isEssential" className="h-4 w-4 rounded border-slate-300" />
                    Essential
                  </label>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <Button type="submit" size="sm">
                    Add category
                  </Button>
                  {categoryState.status === "error" ? (
                    <span className="text-xs text-rose-600">{categoryState.error}</span>
                  ) : null}
                  {categoryState.status === "success" ? (
                    <span className="text-xs text-emerald-600">Added!</span>
                  ) : null}
                </div>
              </form>
            ) : null}
            <div className="mt-4 flex justify-end">
              <Button
                type="button"
                size="sm"
                variant={editingCategories ? "secondary" : "outline"}
                onClick={() => setEditingCategories((current) => !current)}
              >
                {editingCategories ? "Done editing" : "Edit categories"}
              </Button>
            </div>
          </section>

          <section className="rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm">
            <h3 className="font-display text-xl text-slate-900">Recent activity</h3>
            <p className="mt-1 text-sm text-slate-500">
              Latest transactions logged this month.
            </p>
            <div className="mt-6 space-y-3">
              {recentTransactions.length === 0 ? (
                <p className="text-sm text-slate-500">No transactions yet.</p>
              ) : (
                recentTransactions.map((transaction) => (
                  <div
                    key={transaction.id}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {transaction.categoryName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(transaction.date).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })}
                        {transaction.notes ? ` · ${transaction.notes}` : ""}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "text-sm font-semibold",
                        transaction.type === "income" ? "text-emerald-600" : "text-slate-900",
                      )}
                    >
                      {transaction.type === "income" ? "+" : "-"}
                      {currencyFormatter.format(transaction.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      ) : (
        <section className="mt-6 rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="font-display text-xl text-slate-900">30-day projection</h3>
              <p className="mt-1 text-sm text-slate-500">
                How income and bills affect your running balance.
              </p>
            </div>
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
              Preview
            </span>
          </div>
          <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200">
            <div className="grid grid-cols-[1.1fr_0.9fr_0.7fr_0.7fr_0.8fr_1fr] gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Date</span>
              <span>Starting Balance</span>
              <span>Income</span>
              <span>Bills</span>
              <span>Variable Spend</span>
              <span className="text-right">Ending Balance</span>
            </div>
            <div className="max-h-[420px] overflow-y-auto">
              {dailyProjections.map((projection) => (
                (() => {
                  const rowKey = new Date(projection.date).toISOString().slice(0, 10);
                  const isToday = rowKey === todayKey;
                  const isBelowThreshold = projection.balance < lowBalanceThreshold;
                  const incomeItems = dailyDetails[rowKey]?.income ?? [];
                  const billItems = dailyDetails[rowKey]?.bills ?? [];
                  const variableItems = dailyDetails[rowKey]?.variable ?? [];
                  return (
                    <div
                      key={projection.date}
                      className={cn(
                        "grid grid-cols-[1.1fr_0.9fr_0.7fr_0.7fr_0.8fr_1fr] gap-2 border-b border-slate-100 px-4 py-3 text-sm",
                        isToday && isBelowThreshold
                          ? "bg-rose-100 text-rose-900"
                          : isToday
                            ? "bg-emerald-50 text-emerald-900"
                            : isBelowThreshold
                              ? "bg-rose-50 text-rose-900"
                              : "text-slate-600",
                      )}
                    >
                      <span>
                        {new Date(projection.date).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                      <span className="font-semibold text-slate-700">
                        {currencyFormatter.format(projection.openingBalance)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (incomeItems.length === 0) return;
                          setDetailDateKey(rowKey);
                          setDetailType("income");
                        }}
                        disabled={incomeItems.length === 0}
                        className={cn(
                          "text-left text-emerald-600",
                          incomeItems.length > 0 ? "hover:underline" : "cursor-default opacity-60",
                        )}
                      >
                        {projection.income > 0
                          ? currencyFormatter.format(projection.income)
                          : "—"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (billItems.length === 0) return;
                          setDetailDateKey(rowKey);
                          setDetailType("bills");
                        }}
                        disabled={billItems.length === 0}
                        className={cn(
                          "text-left text-rose-500",
                          billItems.length > 0 ? "hover:underline" : "cursor-default opacity-60",
                        )}
                      >
                        {projection.bills > 0
                          ? currencyFormatter.format(projection.bills)
                          : "—"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (variableItems.length === 0) return;
                          setDetailDateKey(rowKey);
                          setDetailType("variable");
                        }}
                        disabled={variableItems.length === 0}
                        className={cn(
                          "text-left text-amber-600",
                          variableItems.length > 0 ? "hover:underline" : "cursor-default opacity-60",
                        )}
                      >
                        {projection.variableSpent > 0
                          ? `-${currencyFormatter.format(projection.variableSpent)}`
                          : "—"}
                      </button>
                      <span
                        className={cn(
                          "text-right font-semibold",
                          projection.balance < 0 ? "text-rose-600" : "text-slate-900",
                        )}
                      >
                        {currencyFormatter.format(projection.balance)}
                      </span>
                    </div>
                  );
                })()
              ))}
              {dailyProjections.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No rules to project.</p>
              ) : null}
            </div>
          </div>
        </section>
      )}
      {detailDateKey ? (
        <>
          <div
            className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm"
            onClick={() => setDetailDateKey(null)}
          />
          <div
            className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-xl rounded-t-[32px] border border-slate-200 bg-white p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                  {detailDate?.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </p>
                <h3 className="font-display text-2xl text-slate-900">{detailTitle}</h3>
              </div>
              <Button type="button" variant="ghost" onClick={() => setDetailDateKey(null)}>
                Close
              </Button>
            </div>
            <div className="mt-5 space-y-3">
              {detailItems.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
                  No items for this day.
                </p>
              ) : (
                detailItems.map((item) => (
                  <div key={item.id} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                        {item.meta ? (
                          <p className="text-xs text-slate-500">{item.meta}</p>
                        ) : null}
                        {item.isOverride ? (
                          <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-amber-600">
                            Adjusted occurrence
                          </p>
                        ) : null}
                      </div>
                      <span
                        className={cn(
                          "text-sm font-semibold",
                          detailType === "income" ? "text-emerald-600" : detailType === "bills" ? "text-rose-500" : "text-amber-600",
                        )}
                      >
                        {detailType === "income" ? "+" : "-"}
                        {currencyFormatter.format(item.amount)}
                      </span>
                    </div>
                    {item.kind === "rule" && item.ruleId && item.occurrenceDateKey ? (
                      (() => {
                        const isEditing =
                          editingOccurrence?.ruleId === item.ruleId
                          && editingOccurrence?.occurrenceDateKey === item.occurrenceDateKey;
                        const justConfirmed =
                          confirmState.status === "success"
                          && confirmState.ruleId === item.ruleId
                          && confirmState.occurrenceDate === item.occurrenceDateKey;
                        const isConfirmed = item.isConfirmed || justConfirmed;
                        return (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {isConfirmed ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-emerald-700">
                                Confirmed
                              </span>
                            ) : null}
                            {!isConfirmed && isReachedDate ? (
                              <form action={confirmAction}>
                                <input type="hidden" name="ruleId" value={item.ruleId} />
                                <input type="hidden" name="occurrenceDate" value={item.occurrenceDateKey} />
                                <Button type="submit" size="sm" variant="secondary">
                                  Confirm
                                </Button>
                              </form>
                            ) : null}
                            {!isConfirmed && isReachedDate ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setEditingOccurrence(
                                    isEditing
                                      ? null
                                      : {
                                          ruleId: item.ruleId ?? "",
                                          occurrenceDateKey: item.occurrenceDateKey ?? "",
                                        },
                                  )}
                              >
                                {isEditing ? "Cancel edit" : "Edit occurrence"}
                              </Button>
                            ) : null}
                            {confirmState.status === "error"
                            && confirmState.ruleId === item.ruleId
                            && confirmState.occurrenceDate === item.occurrenceDateKey ? (
                                <span className="text-xs text-rose-600">{confirmState.error}</span>
                              ) : null}
                            {isEditing && item.originalDateKey ? (
                              <form
                                action={occurrenceShiftAction}
                                className="mt-2 grid w-full gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3"
                              >
                                <input type="hidden" name="ruleId" value={item.ruleId} />
                                <input type="hidden" name="originalDate" value={item.originalDateKey} />
                                <label className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                                  New date
                                </label>
                                <Input
                                  name="newDate"
                                  type="date"
                                  defaultValue={item.occurrenceDateKey}
                                  className="h-9 text-xs"
                                  required
                                />
                                <label className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                                  Amount override (optional)
                                </label>
                                <Input
                                  name="amountOverride"
                                  type="number"
                                  step="0.01"
                                  className="h-9 text-xs"
                                  placeholder="Leave blank to keep default"
                                />
                                <div className="flex flex-wrap items-center gap-2">
                                  <Button type="submit" size="sm">
                                    Save edit
                                  </Button>
                                  {occurrenceShiftState.status === "error"
                                  && occurrenceShiftState.ruleId === item.ruleId ? (
                                      <span className="text-xs text-rose-600">
                                        {occurrenceShiftState.error}
                                      </span>
                                    ) : null}
                                  {occurrenceShiftState.status === "success"
                                  && occurrenceShiftState.ruleId === item.ruleId ? (
                                      <span className="text-xs text-emerald-600">
                                        Updated.
                                      </span>
                                    ) : null}
                                </div>
                              </form>
                            ) : null}
                          </div>
                        );
                      })()
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
