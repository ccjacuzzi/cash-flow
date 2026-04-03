"use client";

import { useActionState, useEffect, useMemo, useState } from "react";

import { addTransaction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Category } from "@/lib/cashflow";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

type Props = {
  categories: Category[];
  creditDebtRules: { id: string; name: string }[];
};

export function AddTransactionPanel({ categories, creditDebtRules }: Props) {
  const [open, setOpen] = useState(false);
  const [onCredit, setOnCredit] = useState(false);
  const [type, setType] = useState<"expense" | "income">("expense");
  const [state, formAction] = useActionState(addTransaction, {
    status: "idle",
    error: "",
    submittedAt: 0,
  });

  const sortedCategories = useMemo(() => {
    return [...categories].sort((a, b) => {
      if (a.is_essential !== b.is_essential) {
        return a.is_essential ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [categories]);

  useEffect(() => {
    if (state.status === "success") {
      setOpen(false);
      setOnCredit(false);
      setType("expense");
    }
  }, [state.status, state.submittedAt]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-slate-900 text-2xl text-white shadow-lg shadow-slate-900/20 transition hover:scale-[1.02]"
        aria-label="Add transaction"
      >
        +
      </button>

      {open ? (
        <div className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
      ) : null}

      <div
        className={`fixed bottom-0 right-0 left-0 z-50 mx-auto w-full max-w-xl rounded-t-[32px] border border-slate-200 bg-white p-6 shadow-2xl transition duration-300 ${
          open ? "translate-y-0" : "translate-y-full"
        }`}
        role="dialog"
        aria-modal="true"
        aria-hidden={!open}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
              Quick Add
            </p>
            <h2 className="font-display text-2xl text-slate-900">
              Log a transaction
            </h2>
          </div>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Close
          </Button>
        </div>

        <form action={formAction} className="mt-6 space-y-4">
          <input type="hidden" name="type" value={type} />
          <div className="space-y-2">
            <Label>Type</Label>
            <div className="flex gap-2 rounded-full bg-slate-100 p-1 text-sm font-semibold text-slate-600">
              <button
                type="button"
                onClick={() => {
                  setType("expense");
                }}
                className={`flex-1 rounded-full px-3 py-2 transition ${
                  type === "expense" ? "bg-slate-900 text-white" : "hover:text-slate-900"
                }`}
              >
                Expense
              </button>
              <button
                type="button"
                onClick={() => {
                  setType("income");
                  setOnCredit(false);
                }}
                className={`flex-1 rounded-full px-3 py-2 transition ${
                  type === "income" ? "bg-slate-900 text-white" : "hover:text-slate-900"
                }`}
              >
                Income
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="amount">Amount</Label>
            <Input
              id="amount"
              name="amount"
              type="number"
              step="0.01"
              min="0"
              placeholder="12.50"
              required
            />
          </div>

          {type === "expense" ? (
            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              <select
                id="category"
                name="categoryId"
                required
                defaultValue=""
                className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
              >
                <option value="" disabled>
                  Choose a category
                </option>
                {sortedCategories.map((category) => {
                  const remaining = Math.max(
                    0,
                    category.monthly_budget - category.spent_this_month,
                  );
                  return (
                    <option key={category.id} value={category.id}>
                      {category.name} · {currencyFormatter.format(remaining)} left
                    </option>
                  );
                })}
              </select>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="notes">Notes</Label>
            <Input id="notes" name="notes" placeholder="Optional" />
          </div>

          {type === "expense" ? (
            <div className="flex items-center gap-2">
              <input
                id="on-credit"
                name="onCredit"
                type="checkbox"
                checked={onCredit}
                onChange={(event) => setOnCredit(event.target.checked)}
                disabled={creditDebtRules.length === 0}
                className="h-4 w-4 rounded border border-slate-300 disabled:bg-slate-100"
              />
              <Label htmlFor="on-credit">On credit</Label>
              {creditDebtRules.length === 0 ? (
                <span className="text-xs text-slate-500">
                  Add a credit debt rule to enable this.
                </span>
              ) : null}
            </div>
          ) : null}

          {type === "expense" && onCredit && creditDebtRules.length > 0 ? (
            <div className="space-y-2">
              <Label htmlFor="credit-rule">Credit rule</Label>
              <select
                id="credit-rule"
                name="creditRuleId"
                required
                defaultValue=""
                className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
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

          <Button className="w-full" type="submit">
            Add transaction
          </Button>
          {state.status === "error" ? (
            <p className="text-sm text-rose-600" role="alert">
              {state.error}
            </p>
          ) : null}
        </form>
      </div>
    </>
  );
}
