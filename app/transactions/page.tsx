import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AuthButton } from "@/components/auth-button";
import { AddTransactionPanel } from "@/components/add-transaction-panel";
import { TransactionsTable } from "@/components/transactions-table";
import { createClient } from "@/lib/supabase/server";

export default async function TransactionsPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#f6f1ea] text-slate-900">
          <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 pb-20 pt-10">
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
                  Family Cash Flow
                </p>
                <h1 className="font-display text-3xl text-slate-900 md:text-4xl">
                  Transactions
                </h1>
              </div>
            </header>
            <section className="mt-8 rounded-3xl border border-white/70 bg-white/80 p-6 text-sm text-slate-500 shadow-sm">
              Loading transactions…
            </section>
          </div>
        </main>
      }
    >
      <TransactionsContent />
    </Suspense>
  );
}

async function TransactionsContent() {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData.user) {
    redirect("/auth/login");
  }

  const today = new Date();
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const startOfNextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);

  const [
    transactionsResult,
    profilesResult,
    categoriesResult,
    creditDebtRulesResult,
    monthTransactionsResult,
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, amount, category_id, credit_rule_id, date, notes, user_id, type")
      .order("date", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, email")
      .order("email", { ascending: true }),
    supabase
      .from("categories")
      .select("id, name, monthly_budget, is_essential, icon, color")
      .order("name"),
    supabase
      .from("recurring_rules")
      .select("id, name")
      .eq("type", "debt")
      .eq("debt_subtype", "credit")
      .order("name"),
    supabase
      .from("transactions")
      .select("id, amount, category_id, type")
      .gte("date", startOfMonth.toISOString())
      .lt("date", startOfNextMonth.toISOString()),
  ]);

  const transactions = transactionsResult.data ?? [];
  const profiles = profilesResult.data ?? [];
  const categories = categoriesResult.data ?? [];
  const creditDebtRules = creditDebtRulesResult.data ?? [];
  const monthTransactions = monthTransactionsResult.data ?? [];

  const spentByCategory = new Map<string, number>();
  monthTransactions.forEach((transaction) => {
    if (transaction.type === "income") {
      return;
    }
    if (!transaction.category_id) {
      return;
    }
    const current = spentByCategory.get(transaction.category_id) ?? 0;
    spentByCategory.set(transaction.category_id, current + Number(transaction.amount));
  });

  const categoriesWithSpent = categories.map((category) => ({
    ...category,
    monthly_budget: Number(category.monthly_budget ?? 0),
    spent_this_month: spentByCategory.get(category.id) ?? 0,
    is_essential: Boolean(category.is_essential),
    icon: category.icon ?? null,
    color: category.color ?? null,
  }));

  return (
    <main className="min-h-screen bg-[#f6f1ea] text-slate-900">
      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 pb-20 pt-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">
              Family Cash Flow
            </p>
            <h1 className="font-display text-3xl text-slate-900 md:text-4xl">
              Transactions
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/" className="text-sm font-semibold text-slate-600 hover:text-slate-900">
              Back to dashboard
            </Link>
            <AuthButton />
          </div>
        </header>

        <section className="mt-8 rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm">
          <TransactionsTable
            transactions={transactions}
            categories={categories}
            creditDebtRules={creditDebtRules}
            profiles={profiles}
          />
        </section>
      </div>
      <AddTransactionPanel categories={categoriesWithSpent} creditDebtRules={creditDebtRules} />
    </main>
  );
}
