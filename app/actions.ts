"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { doesRuleApply, type RecurringRule } from "@/lib/cashflow";

type TransactionActionState = {
  status: "idle" | "success" | "error";
  error?: string;
  submittedAt?: number;
};

type RuleActionState = {
  status: "idle" | "success" | "error";
  error?: string;
};

type UpdateRuleState = {
  status: "idle" | "success" | "error";
  error?: string;
  ruleId?: string;
};

type ApplyShiftState = {
  status: "idle" | "success" | "error";
  error?: string;
  ruleId?: string;
};

type ConfirmRuleState = {
  status: "idle" | "success" | "error";
  error?: string;
  ruleId?: string;
  occurrenceDate?: string;
};

type BudgetActionState = {
  status: "idle" | "success" | "error";
  error?: string;
};

type CategoryActionState = {
  status: "idle" | "success" | "error";
  error?: string;
};

type DeleteCategoryState = {
  status: "idle" | "success" | "error";
  error?: string;
  categoryId?: string;
};

type UpdateTransactionState = {
  status: "idle" | "success" | "error";
  error?: string;
  transactionId?: string;
};

type DeleteTransactionState = {
  status: "idle" | "success" | "error";
  error?: string;
  transactionId?: string;
};

type TransferBudgetState = {
  status: "idle" | "success" | "error";
  error?: string;
};

type ImportRulesState = {
  status: "idle" | "success" | "error";
  error?: string;
  imported?: number;
};

type ExportRulesState = {
  status: "idle" | "success" | "error";
  error?: string;
  csv?: string;
};

const allowedDebtSubtypes = new Set(["tax", "credit", "loan"]);

async function ensureProfile(supabase: Awaited<ReturnType<typeof createClient>>, user: { id: string; email?: string | null }) {
  const { data: existing } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .limit(1);

  if (!existing || existing.length === 0) {
    await supabase.from("profiles").insert({
      id: user.id,
      email: user.email ?? null,
    });
  }
}

export async function addTransaction(
  _prevState: TransactionActionState,
  formData: FormData,
): Promise<TransactionActionState> {
  const amountRaw = formData.get("amount");
  const categoryIdRaw = formData.get("categoryId");
  const notesRaw = formData.get("notes");
  const typeRaw = formData.get("type");
  const onCreditRaw = formData.get("onCredit");
  const creditRuleIdRaw = formData.get("creditRuleId");

  const amount = amountRaw ? Number(amountRaw) : NaN;
  const categoryId = categoryIdRaw ? String(categoryIdRaw) : "";
  const notes = notesRaw ? String(notesRaw).trim() : "";
  const type = typeRaw ? String(typeRaw) : "expense";
  const onCredit = onCreditRaw === "on";
  const creditRuleId = creditRuleIdRaw ? String(creditRuleIdRaw) : "";

  if (!Number.isFinite(amount) || amount <= 0) {
    return { status: "error", error: "Enter a valid amount.", submittedAt: Date.now() };
  }

  if (type !== "expense" && type !== "income") {
    return { status: "error", error: "Choose a valid transaction type.", submittedAt: Date.now() };
  }

  if (type === "expense" && !categoryId) {
    return { status: "error", error: "Choose a category for expenses.", submittedAt: Date.now() };
  }

  if (type === "expense" && onCredit && !creditRuleId) {
    return { status: "error", error: "Choose a credit rule.", submittedAt: Date.now() };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  await ensureProfile(supabase, data.user);

  const { data: accountRows } = await supabase
    .from("accounts")
    .select("id")
    .limit(1);

  if (!accountRows || accountRows.length === 0) {
    await supabase.from("accounts").insert({ current_balance: 0 });
  }

  const { error: insertError } = await supabase.from("transactions").insert({
    user_id: data.user.id,
    type,
    category_id: type === "expense" ? categoryId : null,
    credit_rule_id: type === "expense" && onCredit ? creditRuleId : null,
    amount,
    notes: notes.length > 0 ? notes : null,
  });

  if (insertError) {
    return { status: "error", error: insertError.message, submittedAt: Date.now() };
  }

  revalidatePath("/");
  return { status: "success", submittedAt: Date.now() };
}

export async function addRecurringRule(
  _prevState: RuleActionState,
  formData: FormData,
): Promise<RuleActionState> {
  const nameRaw = formData.get("name");
  const amountRaw = formData.get("amount");
  const frequencyRaw = formData.get("frequency");
  const dueDayRaw = formData.get("dueDay");
  const isLastDayRaw = formData.get("isLastDay");
  const anchorDateRaw = formData.get("anchorDate");
  const typeRaw = formData.get("type");
  const debtSubtypeRaw = formData.get("debtSubtype");
  const debtBalanceRaw = formData.get("debtBalance");
  const interestRateRaw = formData.get("interestRate");
  const isFlexibleRaw = formData.get("isFlexible");
  const minDayRaw = formData.get("minDay");
  const maxDayRaw = formData.get("maxDay");

  const name = nameRaw ? String(nameRaw).trim() : "";
  const amount = amountRaw ? Number(amountRaw) : NaN;
  const frequency = frequencyRaw ? String(frequencyRaw) : "monthly";
  const type = typeRaw ? String(typeRaw) : "fixed";
  const dueDay = dueDayRaw ? Number(dueDayRaw) : NaN;
  const isLastDay = isLastDayRaw === "on";
  const anchorDate = anchorDateRaw ? String(anchorDateRaw) : "";
  const debtSubtype = debtSubtypeRaw ? String(debtSubtypeRaw) : "";
  const debtBalance = debtBalanceRaw ? Number(debtBalanceRaw) : NaN;
  const interestRate = interestRateRaw ? Number(interestRateRaw) : NaN;
  const isFlexible = isFlexibleRaw === "on";
  const minDay = minDayRaw ? Number(minDayRaw) : NaN;
  const maxDay = maxDayRaw ? Number(maxDayRaw) : NaN;

  if (!name || !Number.isFinite(amount) || amount === 0) {
    return { status: "error", error: "Name and amount are required." };
  }

  if (frequency !== "monthly" && frequency !== "bi-weekly") {
    return { status: "error", error: "Choose a valid frequency." };
  }

  if (type !== "income" && type !== "fixed" && type !== "debt") {
    return { status: "error", error: "Choose a valid type." };
  }

  if (type === "debt" && !allowedDebtSubtypes.has(debtSubtype)) {
    return { status: "error", error: "Choose a valid debt subtype." };
  }

  if (frequency === "monthly" && !isLastDay && !Number.isFinite(dueDay)) {
    return { status: "error", error: "Pick a due day or last day of month." };
  }

  if (frequency === "bi-weekly" && !anchorDate) {
    return { status: "error", error: "Pick an anchor date." };
  }

  if (isFlexible) {
    if (frequency !== "monthly" || isLastDay) {
      return { status: "error", error: "Flexible payments must be monthly with a due day." };
    }
    if (!Number.isFinite(minDay) || !Number.isFinite(maxDay)) {
      return { status: "error", error: "Add an earliest and latest day for flexible payments." };
    }
    if (minDay < 1 || minDay > 31 || maxDay < 1 || maxDay > 31 || minDay > maxDay) {
      return { status: "error", error: "Flexible day range must be between 1 and 31." };
    }
    if (Number.isFinite(dueDay) && (dueDay < minDay || dueDay > maxDay)) {
      return { status: "error", error: "Due day must fall within the flexible range." };
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  await ensureProfile(supabase, data.user);

  const { error: insertError } = await supabase.from("recurring_rules").insert({
    user_id: data.user.id,
    name,
    amount,
    type,
    debt_subtype: type === "debt" ? debtSubtype : null,
    debt_balance: type === "debt" && Number.isFinite(debtBalance) ? debtBalance : null,
    interest_rate: type === "debt" && Number.isFinite(interestRate) ? interestRate : null,
    frequency,
    due_day_of_month: frequency === "monthly" && !isLastDay ? dueDay : null,
    is_last_day_of_month: frequency === "monthly" ? isLastDay : false,
    anchor_date: frequency === "bi-weekly" ? anchorDate : null,
    is_flexible: isFlexible,
    min_day_of_month: isFlexible ? minDay : null,
    max_day_of_month: isFlexible ? maxDay : null,
  });

  if (insertError) {
    return { status: "error", error: insertError.message };
  }

  revalidatePath("/");
  return { status: "success" };
}

export async function addCategory(
  _prevState: CategoryActionState,
  formData: FormData,
): Promise<CategoryActionState> {
  const nameRaw = formData.get("name");
  const budgetRaw = formData.get("monthlyBudget");
  const essentialRaw = formData.get("isEssential");
  const iconRaw = formData.get("icon");
  const colorRaw = formData.get("color");

  const name = nameRaw ? String(nameRaw).trim() : "";
  const monthlyBudget = budgetRaw ? Number(budgetRaw) : NaN;
  const isEssential = essentialRaw === "on";
  const icon = iconRaw ? String(iconRaw).trim() : "";
  const color = colorRaw ? String(colorRaw).trim() : "";

  if (!name || !Number.isFinite(monthlyBudget) || monthlyBudget < 0) {
    return { status: "error", error: "Name and monthly budget are required." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { error: insertError } = await supabase.from("categories").insert({
    name,
    monthly_budget: monthlyBudget,
    is_essential: isEssential,
    icon: icon.length > 0 ? icon : null,
    color: color.length > 0 ? color : null,
  });

  if (insertError) {
    return { status: "error", error: insertError.message };
  }

  revalidatePath("/");
  return { status: "success" };
}

export async function deleteCategory(
  _prevState: DeleteCategoryState,
  formData: FormData,
): Promise<DeleteCategoryState> {
  const categoryIdRaw = formData.get("categoryId");
  const categoryId = categoryIdRaw ? String(categoryIdRaw) : "";

  if (!categoryId) {
    return { status: "error", error: "Missing category id." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { error: deleteError } = await supabase
    .from("categories")
    .delete()
    .eq("id", categoryId);

  if (deleteError) {
    return { status: "error", error: deleteError.message, categoryId };
  }

  revalidatePath("/");
  return { status: "success", categoryId };
}

export async function updateCategoryBudget(
  _prevState: BudgetActionState,
  formData: FormData,
): Promise<BudgetActionState> {
  const categoryIdRaw = formData.get("categoryId");
  const budgetRaw = formData.get("monthlyBudget");

  const categoryId = categoryIdRaw ? String(categoryIdRaw) : "";
  const monthlyBudget = budgetRaw ? Number(budgetRaw) : NaN;

  if (!categoryId || !Number.isFinite(monthlyBudget) || monthlyBudget < 0) {
    return { status: "error", error: "Enter a valid budget." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { error: updateError } = await supabase
    .from("categories")
    .update({ monthly_budget: monthlyBudget })
    .eq("id", categoryId);

  if (updateError) {
    return { status: "error", error: updateError.message };
  }

  revalidatePath("/");
  return { status: "success" };
}

export async function updateRecurringRule(
  _prevState: UpdateRuleState,
  formData: FormData,
): Promise<UpdateRuleState> {
  const idRaw = formData.get("id");
  const nameRaw = formData.get("name");
  const amountRaw = formData.get("amount");
  const frequencyRaw = formData.get("frequency");
  const dueDayRaw = formData.get("dueDay");
  const isLastDayRaw = formData.get("isLastDay");
  const anchorDateRaw = formData.get("anchorDate");
  const typeRaw = formData.get("type");
  const debtSubtypeRaw = formData.get("debtSubtype");
  const debtBalanceRaw = formData.get("debtBalance");
  const interestRateRaw = formData.get("interestRate");
  const isFlexibleRaw = formData.get("isFlexible");
  const minDayRaw = formData.get("minDay");
  const maxDayRaw = formData.get("maxDay");

  const id = idRaw ? String(idRaw) : "";
  const name = nameRaw ? String(nameRaw).trim() : "";
  const amount = amountRaw ? Number(amountRaw) : NaN;
  const frequency = frequencyRaw ? String(frequencyRaw) : "monthly";
  const type = typeRaw ? String(typeRaw) : "fixed";
  const dueDay = dueDayRaw ? Number(dueDayRaw) : NaN;
  const isLastDay = isLastDayRaw === "on";
  const anchorDate = anchorDateRaw ? String(anchorDateRaw) : "";
  const debtSubtype = debtSubtypeRaw ? String(debtSubtypeRaw) : "";
  const debtBalance = debtBalanceRaw ? Number(debtBalanceRaw) : NaN;
  const interestRate = interestRateRaw ? Number(interestRateRaw) : NaN;
  const isFlexible = isFlexibleRaw === "on";
  const minDay = minDayRaw ? Number(minDayRaw) : NaN;
  const maxDay = maxDayRaw ? Number(maxDayRaw) : NaN;

  if (!id) {
    return { status: "error", error: "Missing rule id." };
  }

  if (!name || !Number.isFinite(amount) || amount === 0) {
    return { status: "error", error: "Name and amount are required.", ruleId: id };
  }

  if (frequency !== "monthly" && frequency !== "bi-weekly") {
    return { status: "error", error: "Choose a valid frequency.", ruleId: id };
  }

  if (type !== "income" && type !== "fixed" && type !== "debt") {
    return { status: "error", error: "Choose a valid type.", ruleId: id };
  }

  if (type === "debt" && !allowedDebtSubtypes.has(debtSubtype)) {
    return { status: "error", error: "Choose a valid debt subtype.", ruleId: id };
  }

  if (frequency === "monthly" && !isLastDay && !Number.isFinite(dueDay)) {
    return { status: "error", error: "Pick a due day or last day of month.", ruleId: id };
  }

  if (frequency === "bi-weekly" && !anchorDate) {
    return { status: "error", error: "Pick an anchor date.", ruleId: id };
  }

  if (isFlexible) {
    if (frequency !== "monthly" || isLastDay) {
      return { status: "error", error: "Flexible payments must be monthly with a due day.", ruleId: id };
    }
    if (!Number.isFinite(minDay) || !Number.isFinite(maxDay)) {
      return { status: "error", error: "Add an earliest and latest day for flexible payments.", ruleId: id };
    }
    if (minDay < 1 || minDay > 31 || maxDay < 1 || maxDay > 31 || minDay > maxDay) {
      return { status: "error", error: "Flexible day range must be between 1 and 31.", ruleId: id };
    }
    if (Number.isFinite(dueDay) && (dueDay < minDay || dueDay > maxDay)) {
      return { status: "error", error: "Due day must fall within the flexible range.", ruleId: id };
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { error: updateError } = await supabase
    .from("recurring_rules")
    .update({
      name,
      amount,
      type,
      debt_subtype: type === "debt" ? debtSubtype : null,
      debt_balance: type === "debt" && Number.isFinite(debtBalance) ? debtBalance : null,
      interest_rate: type === "debt" && Number.isFinite(interestRate) ? interestRate : null,
      frequency,
      due_day_of_month: frequency === "monthly" && !isLastDay ? dueDay : null,
      is_last_day_of_month: frequency === "monthly" ? isLastDay : false,
      anchor_date: frequency === "bi-weekly" ? anchorDate : null,
      is_flexible: isFlexible,
      min_day_of_month: isFlexible ? minDay : null,
      max_day_of_month: isFlexible ? maxDay : null,
    })
    .eq("id", id);

  if (updateError) {
    return { status: "error", error: updateError.message, ruleId: id };
  }

  revalidatePath("/");
  return { status: "success", ruleId: id };
}

export async function applyRecurringRuleShift(
  _prevState: ApplyShiftState,
  formData: FormData,
): Promise<ApplyShiftState> {
  const ruleIdRaw = formData.get("ruleId");
  const originalDateRaw = formData.get("originalDate");
  const newDateRaw = formData.get("newDate");
  const amountOverrideRaw = formData.get("amountOverride");

  const ruleId = ruleIdRaw ? String(ruleIdRaw) : "";
  const originalDate = originalDateRaw ? String(originalDateRaw) : "";
  const newDate = newDateRaw ? String(newDateRaw) : "";
  const amountOverride = amountOverrideRaw !== null && amountOverrideRaw !== ""
    ? Number(amountOverrideRaw)
    : null;

  if (!ruleId || !originalDate || !newDate) {
    return { status: "error", error: "Missing shift details." };
  }

  const original = new Date(originalDate);
  const shifted = new Date(newDate);
  if (Number.isNaN(original.getTime()) || Number.isNaN(shifted.getTime())) {
    return { status: "error", error: "Invalid shift date.", ruleId };
  }

  if (amountOverride !== null && !Number.isFinite(amountOverride)) {
    return { status: "error", error: "Invalid override amount.", ruleId };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  await ensureProfile(supabase, data.user);

  const { data: rule, error: ruleError } = await supabase
    .from("recurring_rules")
    .select(
      "id, name, amount, type, debt_subtype, debt_balance, interest_rate, frequency, due_day_of_month, anchor_date, is_last_day_of_month",
    )
    .eq("id", ruleId)
    .single();

  if (ruleError || !rule) {
    return { status: "error", error: "Rule not found.", ruleId };
  }

  if (!doesRuleApply(rule as RecurringRule, original)) {
    return { status: "error", error: "Original date is not an occurrence for that rule.", ruleId };
  }

  const { error: upsertError } = await supabase
    .from("recurring_rule_overrides")
    .upsert(
      {
        user_id: data.user.id,
        rule_id: ruleId,
        original_date: original.toISOString().slice(0, 10),
        new_date: shifted.toISOString().slice(0, 10),
        amount_override: amountOverride,
      },
      { onConflict: "rule_id,original_date" },
    );

  if (upsertError) {
    return { status: "error", error: upsertError.message, ruleId };
  }

  revalidatePath("/");
  return { status: "success", ruleId };
}

export async function confirmRecurringRuleOccurrence(
  _prevState: ConfirmRuleState,
  formData: FormData,
): Promise<ConfirmRuleState> {
  const ruleIdRaw = formData.get("ruleId");
  const occurrenceDateRaw = formData.get("occurrenceDate");

  const ruleId = ruleIdRaw ? String(ruleIdRaw) : "";
  const occurrenceDate = occurrenceDateRaw ? String(occurrenceDateRaw) : "";

  if (!ruleId || !occurrenceDate) {
    return { status: "error", error: "Missing confirmation details." };
  }

  const occurrence = new Date(occurrenceDate);
  if (Number.isNaN(occurrence.getTime())) {
    return { status: "error", error: "Invalid occurrence date.", ruleId, occurrenceDate };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  await ensureProfile(supabase, data.user);

  const { error: upsertError } = await supabase
    .from("recurring_rule_confirmations")
    .upsert(
      {
        user_id: data.user.id,
        rule_id: ruleId,
        occurrence_date: occurrence.toISOString().slice(0, 10),
        confirmed_at: new Date().toISOString(),
      },
      { onConflict: "rule_id,occurrence_date" },
    );

  if (upsertError) {
    return { status: "error", error: upsertError.message, ruleId, occurrenceDate };
  }

  revalidatePath("/");
  return { status: "success", ruleId, occurrenceDate };
}

function parseCsvRow(row: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < row.length; i += 1) {
    const char = row[i];
    if (char === "\"") {
      if (inQuotes && row[i + 1] === "\"") {
        current += "\"";
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      values.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  values.push(current);
  return values.map((value) => value.trim());
}

export async function importRecurringRules(
  _prevState: ImportRulesState,
  formData: FormData,
): Promise<ImportRulesState> {
  const file = formData.get("csv");
  if (!(file instanceof File)) {
    return { status: "error", error: "Choose a CSV file to import." };
  }

  const text = await file.text();
  const rows = text.split(/\r?\n/).filter((row) => row.trim().length > 0);
  if (rows.length < 2) {
    return { status: "error", error: "CSV file is empty." };
  }

  const headers = parseCsvRow(rows[0]).map((header) => header.toLowerCase());
  const getIndex = (name: string) => headers.indexOf(name);

  const nameIdx = getIndex("name");
  const amountIdx = getIndex("amount");
  const frequencyIdx = getIndex("frequency");
  const dueDayIdx = getIndex("due_day_of_month");
  const lastDayIdx = getIndex("is_last_day_of_month");
  const anchorIdx = getIndex("anchor_date");
  const typeIdx = getIndex("type");
  const debtSubtypeIdx = getIndex("debt_subtype");
  const debtBalanceIdx = getIndex("debt_balance");
  const interestRateIdx = getIndex("interest_rate");
  const isFlexibleIdx = getIndex("is_flexible");
  const minDayIdx = getIndex("min_day_of_month");
  const maxDayIdx = getIndex("max_day_of_month");

  if (nameIdx === -1 || amountIdx === -1 || frequencyIdx === -1) {
    return { status: "error", error: "CSV must include name, amount, frequency." };
  }

  const payload = rows.slice(1).map((row) => {
    const cols = parseCsvRow(row);
    const name = cols[nameIdx] ?? "";
    const amount = Number(cols[amountIdx] ?? 0);
    const frequency = (cols[frequencyIdx] ?? "monthly") as "monthly" | "bi-weekly";
    const dueDay = dueDayIdx >= 0 ? Number(cols[dueDayIdx]) : NaN;
    const isLastDay = lastDayIdx >= 0 ? cols[lastDayIdx] === "true" : false;
    const anchorDate = anchorIdx >= 0 ? cols[anchorIdx] : "";
    const type = typeIdx >= 0 ? (cols[typeIdx] as "income" | "fixed" | "debt") : "fixed";
    const debtSubtypeValue = debtSubtypeIdx >= 0 ? cols[debtSubtypeIdx] : "";
    const debtSubtype = allowedDebtSubtypes.has(debtSubtypeValue) ? debtSubtypeValue : "";
    const debtBalance = debtBalanceIdx >= 0 ? Number(cols[debtBalanceIdx]) : NaN;
    const interestRate = interestRateIdx >= 0 ? Number(cols[interestRateIdx]) : NaN;
    const isFlexible = isFlexibleIdx >= 0 ? cols[isFlexibleIdx] === "true" : false;
    const minDay = minDayIdx >= 0 ? Number(cols[minDayIdx]) : NaN;
    const maxDay = maxDayIdx >= 0 ? Number(cols[maxDayIdx]) : NaN;
    const hasFlexWindow =
      isFlexible &&
      Number.isFinite(minDay) &&
      Number.isFinite(maxDay) &&
      minDay >= 1 &&
      minDay <= 31 &&
      maxDay >= 1 &&
      maxDay <= 31 &&
      minDay <= maxDay;

    return {
      name,
      amount,
      type,
      frequency,
      due_day_of_month: frequency === "monthly" && !isLastDay && Number.isFinite(dueDay) ? dueDay : null,
      is_last_day_of_month: frequency === "monthly" ? isLastDay : false,
      anchor_date: frequency === "bi-weekly" && anchorDate ? anchorDate : null,
      debt_subtype: type === "debt" && debtSubtype ? debtSubtype : null,
      debt_balance: type === "debt" && Number.isFinite(debtBalance) ? debtBalance : null,
      interest_rate: type === "debt" && Number.isFinite(interestRate) ? interestRate : null,
      is_flexible: hasFlexWindow,
      min_day_of_month: hasFlexWindow ? minDay : null,
      max_day_of_month: hasFlexWindow ? maxDay : null,
    };
  }).filter((row) => row.name && Number.isFinite(row.amount));

  if (payload.length === 0) {
    return { status: "error", error: "No valid rows found in CSV." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { error: insertError } = await supabase.from("recurring_rules").insert(payload);
  if (insertError) {
    return { status: "error", error: insertError.message };
  }

  revalidatePath("/");
  return { status: "success", imported: payload.length };
}

export async function exportRecurringRules(
  _prevState: ExportRulesState,
  _formData: FormData,
): Promise<ExportRulesState> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { data: rules, error: rulesError } = await supabase
    .from("recurring_rules")
    .select(
      "id, user_id, name, amount, type, debt_subtype, debt_balance, interest_rate, frequency, due_day_of_month, is_last_day_of_month, anchor_date, is_flexible, min_day_of_month, max_day_of_month, created_at",
    )
    .order("created_at", { ascending: true });

  if (rulesError || !rules) {
    return { status: "error", error: rulesError?.message ?? "Failed to export." };
  }

  const headers = [
    "id",
    "user_id",
    "name",
    "amount",
    "type",
    "debt_subtype",
    "debt_balance",
    "interest_rate",
    "frequency",
    "due_day_of_month",
    "is_last_day_of_month",
    "anchor_date",
    "is_flexible",
    "min_day_of_month",
    "max_day_of_month",
    "created_at",
  ];

  const escapeCsv = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    if (text.includes("\"") || text.includes(",") || text.includes("\n")) {
      return `"${text.replace(/\"/g, "\"\"")}"`;
    }
    return text;
  };

  const lines = [headers.join(",")];
  rules.forEach((rule) => {
    const row = headers.map((header) => escapeCsv((rule as Record<string, unknown>)[header]));
    lines.push(row.join(","));
  });

  return { status: "success", csv: lines.join("\n") };
}

export async function transferBudget(
  _prevState: TransferBudgetState,
  formData: FormData,
): Promise<TransferBudgetState> {
  const fromIdRaw = formData.get("fromCategoryId");
  const toIdRaw = formData.get("toCategoryId");
  const amountRaw = formData.get("amount");

  const fromId = fromIdRaw ? String(fromIdRaw) : "";
  const toId = toIdRaw ? String(toIdRaw) : "";
  const amount = amountRaw ? Number(amountRaw) : NaN;

  if (!fromId || !toId || fromId === toId || !Number.isFinite(amount) || amount <= 0) {
    return { status: "error", error: "Choose two categories and a valid amount." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { data: categories, error: categoryError } = await supabase
    .from("categories")
    .select("id, monthly_budget")
    .in("id", [fromId, toId]);

  if (categoryError || !categories || categories.length < 2) {
    return { status: "error", error: "Unable to load categories." };
  }

  const fromCategory = categories.find((category) => category.id === fromId);
  const toCategory = categories.find((category) => category.id === toId);

  if (!fromCategory || !toCategory) {
    return { status: "error", error: "Categories not found." };
  }

  const fromBudget = Number(fromCategory.monthly_budget ?? 0);
  const toBudget = Number(toCategory.monthly_budget ?? 0);

  if (fromBudget - amount < 0) {
    return { status: "error", error: "Source budget can’t go below zero." };
  }

  const { error: updateFromError } = await supabase
    .from("categories")
    .update({ monthly_budget: fromBudget - amount })
    .eq("id", fromId);

  if (updateFromError) {
    return { status: "error", error: updateFromError.message };
  }

  const { error: updateToError } = await supabase
    .from("categories")
    .update({ monthly_budget: toBudget + amount })
    .eq("id", toId);

  if (updateToError) {
    return { status: "error", error: updateToError.message };
  }

  revalidatePath("/");
  return { status: "success" };
}

export async function updateTransaction(
  _prevState: UpdateTransactionState,
  formData: FormData,
): Promise<UpdateTransactionState> {
  const idRaw = formData.get("id");
  const amountRaw = formData.get("amount");
  const dateRaw = formData.get("date");
  const categoryIdRaw = formData.get("categoryId");
  const notesRaw = formData.get("notes");
  const typeRaw = formData.get("type");
  const onCreditRaw = formData.get("onCredit");
  const creditRuleIdRaw = formData.get("creditRuleId");

  const id = idRaw ? String(idRaw) : "";
  const amount = amountRaw ? Number(amountRaw) : NaN;
  const dateString = dateRaw ? String(dateRaw) : "";
  const categoryId = categoryIdRaw ? String(categoryIdRaw) : "";
  const notes = notesRaw ? String(notesRaw).trim() : "";
  const type = typeRaw ? String(typeRaw) : "expense";
  const onCredit = onCreditRaw === "on";
  const creditRuleId = creditRuleIdRaw ? String(creditRuleIdRaw) : "";

  if (!id || !Number.isFinite(amount) || amount <= 0 || !dateString) {
    return { status: "error", error: "Fill out all fields.", transactionId: id };
  }

  if (type !== "expense" && type !== "income") {
    return { status: "error", error: "Choose a valid type.", transactionId: id };
  }

  if (type === "expense" && !categoryId) {
    return { status: "error", error: "Choose a category.", transactionId: id };
  }

  if (type === "expense" && onCredit && !creditRuleId) {
    return { status: "error", error: "Choose a credit rule.", transactionId: id };
  }

  const parsedDate = new Date(dateString);
  if (Number.isNaN(parsedDate.getTime())) {
    return { status: "error", error: "Invalid date.", transactionId: id };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { error: updateError } = await supabase
    .from("transactions")
    .update({
      amount,
      type,
      category_id: type === "expense" ? categoryId : null,
      credit_rule_id: type === "expense" && onCredit ? creditRuleId : null,
      date: parsedDate.toISOString(),
      notes: notes.length > 0 ? notes : null,
    })
    .eq("id", id);

  if (updateError) {
    return { status: "error", error: updateError.message, transactionId: id };
  }

  revalidatePath("/");
  revalidatePath("/transactions");
  return { status: "success", transactionId: id };
}

export async function deleteTransaction(
  _prevState: DeleteTransactionState,
  formData: FormData,
): Promise<DeleteTransactionState> {
  const idRaw = formData.get("id");
  const id = idRaw ? String(idRaw) : "";

  if (!id) {
    return { status: "error", error: "Missing transaction id." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  const { error: deleteError } = await supabase
    .from("transactions")
    .delete()
    .eq("id", id);

  if (deleteError) {
    return { status: "error", error: deleteError.message, transactionId: id };
  }

  revalidatePath("/");
  revalidatePath("/transactions");
  return { status: "success", transactionId: id };
}

export async function setStartingBalance(formData: FormData) {
  const balanceRaw = formData.get("currentBalance");
  const thresholdRaw = formData.get("lowBalanceThreshold");
  const balance = balanceRaw ? Number(balanceRaw) : NaN;
  const lowBalanceThreshold = thresholdRaw ? Number(thresholdRaw) : NaN;

  if (!Number.isFinite(balance) || !Number.isFinite(lowBalanceThreshold) || lowBalanceThreshold < 0) {
    return;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/auth/login");
  }

  await ensureProfile(supabase, data.user);

  const { data: existing } = await supabase
    .from("accounts")
    .select("id")
    .limit(1);

  if (existing && existing.length > 0) {
    await supabase
      .from("accounts")
      .update({ current_balance: balance, low_balance_threshold: lowBalanceThreshold })
      .eq("id", existing[0].id);
  } else {
    await supabase.from("accounts").insert({
      current_balance: balance,
      low_balance_threshold: lowBalanceThreshold,
    });
  }

  revalidatePath("/");
}
