import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AuthButton } from "@/components/auth-button";
import { AddTransactionPanel } from "@/components/add-transaction-panel";
import { CashFlowTabs } from "@/components/cash-flow-tabs";
import { RecurringRulePanel } from "@/components/recurring-rule-panel";
import { setStartingBalance } from "@/app/actions";
import {
  calculateSafeToSpend,
  doesRuleApply,
  generateRescheduleSuggestions,
  type Category,
  type RecurringRule,
  type RecurringRuleOverride,
  type RescheduleSuggestion,
} from "@/lib/cashflow";
import { createClient } from "@/lib/supabase/server";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export default async function Home() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#f6f1ea] text-slate-900">
          <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 pb-20 pt-10">
            <header className="flex items-center justify-between">
              <h1 className="font-display text-3xl text-slate-900 md:text-4xl">
                Safe to Spend
              </h1>
            </header>
            <div className="mt-10 rounded-3xl border border-white/70 bg-white/80 p-6 text-sm text-slate-500">
              Loading your cash flow…
            </div>
          </div>
        </main>
      }
    >
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData.user) {
    redirect("/auth/login");
  }

  const today = new Date();
  const projectionStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const projectionEnd = new Date(projectionStart);
  projectionEnd.setDate(projectionEnd.getDate() + 30);
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const startOfNextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);

  const [
    accountResult,
    categoriesResult,
    rulesResult,
    transactionsResult,
    projectionTransactionsResult,
    overridesResult,
    confirmationsResult,
  ] = await Promise.all([
      supabase
        .from("accounts")
        .select("id, current_balance, low_balance_threshold")
        .limit(1),
      supabase
        .from("categories")
        .select("id, name, monthly_budget, is_essential, icon, color")
        .order("name"),
      supabase
        .from("recurring_rules")
        .select(
          "id, name, amount, type, debt_subtype, debt_balance, interest_rate, frequency, due_day_of_month, anchor_date, is_last_day_of_month, is_flexible, min_day_of_month, max_day_of_month",
        ),
      supabase
        .from("transactions")
        .select("id, amount, category_id, date, notes, type")
        .gte("date", startOfMonth.toISOString())
        .lt("date", startOfNextMonth.toISOString())
        .order("date", { ascending: false }),
      supabase
        .from("transactions")
        .select("id, amount, date, type, category_id, notes")
        .gte("date", projectionStart.toISOString())
        .lt("date", projectionEnd.toISOString())
        .order("date", { ascending: true }),
      supabase
        .from("recurring_rule_overrides")
        .select("id, rule_id, original_date, new_date, amount_override")
        .or(
          `original_date.gte.${projectionStart.toISOString()},original_date.lt.${projectionEnd.toISOString()},new_date.gte.${projectionStart.toISOString()},new_date.lt.${projectionEnd.toISOString()}`,
        ),
      supabase
        .from("recurring_rule_confirmations")
        .select("id, rule_id, occurrence_date, confirmed_at")
        .gte("occurrence_date", projectionStart.toISOString())
        .lt("occurrence_date", projectionEnd.toISOString()),
    ]);

  const account = accountResult.data?.[0] ?? null;
  const categories = (categoriesResult.data ?? []) as Category[];
  const recurringRules: RecurringRule[] = (rulesResult.data ?? []).map((rule) => ({
    ...rule,
    amount: Number(rule.amount ?? 0),
    due_day_of_month: rule.due_day_of_month ?? undefined,
    anchor_date: rule.anchor_date ?? undefined,
    is_last_day_of_month: rule.is_last_day_of_month ?? false,
    is_flexible: rule.is_flexible ?? false,
    min_day_of_month: rule.min_day_of_month ?? null,
    max_day_of_month: rule.max_day_of_month ?? null,
  }));

  const creditDebtRules = recurringRules
    .filter((rule) => rule.type === "debt" && rule.debt_subtype === "credit")
    .map((rule) => ({ id: rule.id, name: rule.name }));
  const transactions = transactionsResult.data ?? [];
  const projectionTransactions = projectionTransactionsResult.data ?? [];
  const ruleOverrides = (overridesResult.data ?? []) as RecurringRuleOverride[];
  const ruleConfirmations = confirmationsResult.data ?? [];
  const confirmedByRuleDate = new Map<string, boolean>();
  ruleConfirmations.forEach((confirmation) => {
    const confirmationDate = new Date(confirmation.occurrence_date).toISOString().slice(0, 10);
    confirmedByRuleDate.set(`${confirmation.rule_id}:${confirmationDate}`, true);
  });

  const spentByCategory = new Map<string, number>();
  transactions.forEach((transaction) => {
    if (transaction.type === "income") {
      return;
    }
    if (!transaction.category_id) {
      return;
    }
    const current = spentByCategory.get(transaction.category_id) ?? 0;
    spentByCategory.set(transaction.category_id, current + Number(transaction.amount));
  });

  const categoriesWithSpent: Category[] = categories.map((category) => ({
    ...category,
    monthly_budget: Number(category.monthly_budget ?? 0),
    spent_this_month: spentByCategory.get(category.id) ?? 0,
  }));

  const variableSpendByDate = new Map<string, number>();
  const variableIncomeByDate = new Map<string, number>();
  projectionTransactions.forEach((transaction) => {
    const key = new Date(transaction.date).toISOString().slice(0, 10);
    if (transaction.type === "income") {
      const current = variableIncomeByDate.get(key) ?? 0;
      variableIncomeByDate.set(key, current + Number(transaction.amount));
      return;
    }
    const current = variableSpendByDate.get(key) ?? 0;
    variableSpendByDate.set(key, current + Number(transaction.amount));
  });

  const currentBalance = Number(account?.current_balance ?? 0);
  const lowBalanceThreshold = Number(account?.low_balance_threshold ?? 0);
  const summary = calculateSafeToSpend(
    currentBalance,
    recurringRules,
    categoriesWithSpent,
    30,
    variableSpendByDate,
    variableIncomeByDate,
    ruleOverrides,
  );
  const hasThresholdRisk = summary.dailyProjections.some(
    (projection) => projection.balance < lowBalanceThreshold,
  );
  const suggestions: RescheduleSuggestion[] = generateRescheduleSuggestions({
    currentBalance,
    rules: recurringRules,
    daysToProject: 30,
    variableSpendByDate,
    variableIncomeByDate,
    overrides: ruleOverrides,
    threshold: lowBalanceThreshold,
  });
  const serializedSuggestions = suggestions.map((suggestion) => ({
    ...suggestion,
    fromDate: suggestion.fromDate.toISOString(),
    toDate: suggestion.toDate.toISOString(),
    problemDate: suggestion.problemDate.toISOString(),
  }));

  const safeTone = summary.safeToSpend > 200
    ? "text-emerald-600"
    : summary.safeToSpend > 0
      ? "text-amber-500"
      : "text-rose-500";

  const categoryLookup = new Map(
    categoriesWithSpent.map((category) => [category.id, category.name]),
  );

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

  const dailyDetails: Record<
    string,
    {
      income: DetailItem[];
      bills: DetailItem[];
      variable: DetailItem[];
    }
  > = {};

  summary.dailyProjections.forEach((projection) => {
    const date = projection.date;
    const dateKey = date.toISOString().slice(0, 10);
    const entry: {
      income: DetailItem[];
      bills: DetailItem[];
      variable: DetailItem[];
    } = {
      income: [],
      bills: [],
      variable: [],
    };

    recurringRules.forEach((rule) => {
      if (!doesRuleApply(rule, date)) return;
      const override = ruleOverrides.find(
        (item) => item.rule_id === rule.id
          && new Date(item.original_date).toISOString().slice(0, 10) === dateKey,
      );
      if (override) return;
      const amount = Number(rule.amount ?? 0);
      const isConfirmed = confirmedByRuleDate.has(`${rule.id}:${dateKey}`);
      const item = {
        id: `rule-${rule.id}-${dateKey}`,
        label: rule.name,
        amount: Math.abs(amount),
        meta: rule.type ?? "fixed",
        kind: "rule" as const,
        ruleId: rule.id,
        occurrenceDateKey: dateKey,
        originalDateKey: dateKey,
        isConfirmed,
        isOverride: false,
      };
      if (amount >= 0) {
        entry.income.push(item);
      } else {
        entry.bills.push(item);
      }
    });

    ruleOverrides.forEach((override) => {
      const newKey = new Date(override.new_date).toISOString().slice(0, 10);
      if (newKey !== dateKey) return;
      const rule = recurringRules.find((item) => item.id === override.rule_id);
      if (!rule) return;
      const isConfirmed = confirmedByRuleDate.has(`${rule.id}:${newKey}`);
      const originalDateKey = new Date(override.original_date).toISOString().slice(0, 10);
      const amount =
        override.amount_override !== null && override.amount_override !== undefined
          ? Number(override.amount_override)
          : Number(rule.amount ?? 0);
      const item = {
        id: `override-${override.id}-${dateKey}`,
        label: `${rule.name} (override)`,
        amount: Math.abs(amount),
        meta: rule.type ?? "fixed",
        kind: "rule" as const,
        ruleId: rule.id,
        occurrenceDateKey: newKey,
        originalDateKey,
        isConfirmed,
        isOverride: true,
      };
      if (amount >= 0) {
        entry.income.push(item);
      } else {
        entry.bills.push(item);
      }
    });

    dailyDetails[dateKey] = entry;
  });

  projectionTransactions.forEach((transaction) => {
    const dateKey = new Date(transaction.date).toISOString().slice(0, 10);
    const entry = dailyDetails[dateKey];
    if (!entry) return;
    if (transaction.type === "income") {
      entry.income.push({
        id: `txn-${transaction.id}`,
        label: transaction.notes?.trim() || "Income transaction",
        amount: Number(transaction.amount),
        meta: "transaction",
        kind: "transaction",
      });
      return;
    }
    entry.variable.push({
      id: `txn-${transaction.id}`,
      label: categoryLookup.get(transaction.category_id ?? "") ?? "Variable expense",
      amount: Number(transaction.amount),
      meta: transaction.notes ?? undefined,
      kind: "transaction",
    });
  });

  const recentTransactions = transactions.slice(0, 5).map((transaction) => ({
    id: transaction.id,
    amount: Number(transaction.amount),
    categoryName: transaction.type === "income"
      ? "Income"
      : categoryLookup.get(transaction.category_id ?? "") ?? "Unknown",
    date: transaction.date,
    notes: transaction.notes,
    type: transaction.type ?? "expense",
  }));

  return (
    <main className="min-h-screen bg-[#f6f1ea] text-slate-900">
      <div className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.18),rgba(255,255,255,0))]" />
        <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 pb-20 pt-10">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
                Family Cash Flow
              </p>
              <h1 className="font-display text-3xl text-slate-900 md:text-4xl">
                Safe to Spend
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <Link href="/transactions" className="text-sm font-semibold text-slate-600 hover:text-slate-900">
                Transactions
              </Link>
              <AuthButton />
            </div>
          </header>

          <section className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="rounded-[32px] border border-white/60 bg-white/80 p-8 shadow-lg shadow-emerald-100/40 backdrop-blur">
              <p className="text-sm font-semibold uppercase tracking-[0.3em] text-slate-400">
                Available right now
              </p>
              <p className={`mt-3 font-display text-5xl md:text-6xl ${safeTone}`}>
                {currencyFormatter.format(summary.safeToSpend)}
              </p>
              <p className="mt-3 text-sm text-slate-500">
                Floor projected over the next 30 days minus essential budgets.
              </p>

              <div className="mt-6 grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                    Current balance
                  </p>
                  <p className="mt-2 text-lg font-semibold text-slate-900">
                    {currencyFormatter.format(currentBalance)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                    Lowest balance ahead
                  </p>
                  <p className="mt-2 text-lg font-semibold text-slate-900">
                    {currencyFormatter.format(summary.projectedFloor)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {summary.projectedFloorDate.toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                    Essential buffer
                  </p>
                  <p className="mt-2 text-lg font-semibold text-slate-900">
                    {currencyFormatter.format(summary.committedVariable)}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div className="relative z-10 rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm">
                <h2 className="font-display text-xl text-slate-900">
                  This month snapshot
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  {today.toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                  })}
                </p>
                <div className="mt-5 space-y-3 text-sm text-slate-600">
                  <div className="flex items-center justify-between">
                    <span>Essential budget remaining</span>
                    <span className="font-semibold text-slate-900">
                      {currencyFormatter.format(summary.committedVariable)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Active recurring rules</span>
                    <span className="font-semibold text-slate-900">
                      {recurringRules.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Transactions logged</span>
                    <span className="font-semibold text-slate-900">
                      {transactions.length}
                    </span>
                  </div>
                </div>
              </div>

              {account ? (
                <div className="rounded-3xl border border-slate-200 bg-white/80 p-6">
                  <h3 className="font-display text-lg text-slate-900">
                    Adjust starting balance
                  </h3>
                  <p className="mt-2 text-sm text-slate-500">
                    Reset your balance to match your bank account today.
                  </p>
                  <form
                    action={setStartingBalance}
                    className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                  >
                    <div className="space-y-2">
                      <label
                        htmlFor="current-balance"
                        className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400"
                      >
                        Current balance
                      </label>
                      <input
                        id="current-balance"
                        type="number"
                        name="currentBalance"
                        step="0.01"
                        min="0"
                        defaultValue={currentBalance}
                        className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <label
                        htmlFor="low-balance-threshold"
                        className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400"
                      >
                        Low balance threshold
                      </label>
                      <input
                        id="low-balance-threshold"
                        type="number"
                        name="lowBalanceThreshold"
                        step="0.01"
                        min="0"
                        defaultValue={lowBalanceThreshold}
                        className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="h-11 rounded-md bg-slate-900 px-6 text-sm font-semibold text-white shadow-sm sm:mt-0"
                    >
                      Update
                    </button>
                  </form>
                </div>
              ) : (
                <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
                  <h3 className="font-display text-lg text-amber-900">
                    Set your starting balance
                  </h3>
                  <p className="mt-2 text-sm text-amber-700">
                    Add your current bank balance once so projections work.
                  </p>
                  <form
                    action={setStartingBalance}
                    className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                  >
                    <div className="space-y-2">
                      <label
                        htmlFor="starting-current-balance"
                        className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700"
                      >
                        Current balance
                      </label>
                      <input
                        id="starting-current-balance"
                        type="number"
                        name="currentBalance"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        className="h-11 w-full rounded-md border border-amber-200 bg-white px-3 text-sm text-slate-900"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <label
                        htmlFor="starting-low-threshold"
                        className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700"
                      >
                        Low balance threshold
                      </label>
                      <input
                        id="starting-low-threshold"
                        type="number"
                        name="lowBalanceThreshold"
                        step="0.01"
                        min="0"
                        placeholder="Low balance"
                        className="h-11 w-full rounded-md border border-amber-200 bg-white px-3 text-sm text-slate-900"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="h-11 rounded-md bg-amber-600 px-6 text-sm font-semibold text-white shadow-sm sm:mt-0"
                    >
                      Save
                    </button>
                  </form>
                </div>
              )}
            </div>
          </section>

          <CashFlowTabs
            categories={categoriesWithSpent}
            dailyProjections={summary.dailyProjections.map((projection) => ({
              ...projection,
              date: projection.date.toISOString(),
            }))}
            recentTransactions={recentTransactions}
            dailyDetails={dailyDetails}
            suggestions={serializedSuggestions}
            lowBalanceThreshold={lowBalanceThreshold}
            hasThresholdRisk={hasThresholdRisk}
          />
          <div className="mt-6">
            <RecurringRulePanel rules={recurringRules} overrides={ruleOverrides} />
          </div>
        </div>
      </div>
      <AddTransactionPanel categories={categoriesWithSpent} creditDebtRules={creditDebtRules} />
    </main>
  );
}
