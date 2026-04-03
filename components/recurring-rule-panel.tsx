"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";

import {
  addRecurringRule,
  applyRecurringRuleShift,
  exportRecurringRules,
  importRecurringRules,
  updateRecurringRule,
} from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  doesRuleApply,
  type RecurringRule,
  type RecurringRuleOverride,
} from "@/lib/cashflow";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function getUpcomingOccurrences(rule: RecurringRule, count = 3) {
  const results: Date[] = [];
  const start = new Date();
  const scanLimit = 120;
  for (let offset = 0; offset < scanLimit && results.length < count; offset += 1) {
    const date = new Date(start);
    date.setDate(date.getDate() + offset);
    if (doesRuleApply(rule, date)) {
      results.push(date);
    }
  }
  return results;
}

type Props = {
  rules: RecurringRule[];
  overrides: RecurringRuleOverride[];
};

type RuleItem = {
  id: string;
  title: string;
  detail: string;
  amount: number;
};

export function RecurringRulePanel({ rules, overrides }: Props) {
  const [frequency, setFrequency] = useState<"monthly" | "bi-weekly">("monthly");
  const [filter, setFilter] = useState<"all" | "income" | "fixed" | "debt">("all");
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editFrequency, setEditFrequency] = useState<"monthly" | "bi-weekly">("monthly");
  const [editingRules, setEditingRules] = useState(false);
  const [ruleType, setRuleType] = useState<"income" | "fixed" | "debt">("fixed");
  const [editRuleType, setEditRuleType] = useState<"income" | "fixed" | "debt">("fixed");
  const [debtSubtype, setDebtSubtype] = useState<"tax" | "credit" | "loan">("credit");
  const [editDebtSubtype, setEditDebtSubtype] = useState<"tax" | "credit" | "loan">("credit");
  const [isFlexible, setIsFlexible] = useState(false);
  const [editIsFlexible, setEditIsFlexible] = useState(false);
  const [state, formAction] = useActionState(addRecurringRule, {
    status: "idle",
    error: "",
  });
  const [updateState, updateAction] = useActionState(updateRecurringRule, {
    status: "idle",
    error: "",
    ruleId: "",
  });
  const [importState, importAction] = useActionState(importRecurringRules, {
    status: "idle",
    error: "",
    imported: 0,
  });
  const [exportState, exportAction] = useActionState(exportRecurringRules, {
    status: "idle",
    error: "",
    csv: "",
  });
  const [overrideState, overrideAction] = useActionState(applyRecurringRuleShift, {
    status: "idle",
    error: "",
    ruleId: "",
  });
  const templateCsvRef = useRef<string>(
    [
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
    ].join(","),
  );

  useEffect(() => {
    if (exportState.status === "success" && exportState.csv) {
      const blob = new Blob([exportState.csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "recurring_rules_export.csv";
      link.click();
      URL.revokeObjectURL(url);
    }
  }, [exportState.csv, exportState.status]);

  const downloadTemplate = () => {
    const blob = new Blob([templateCsvRef.current], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "recurring_rules_template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (state.status === "success") {
      formRef.current?.reset();
      setFrequency("monthly");
      setRuleType("fixed");
      setDebtSubtype("credit");
      setIsFlexible(false);
    }
  }, [state.status]);

  useEffect(() => {
    if (updateState.status === "success" && updateState.ruleId === editingRuleId) {
      setEditingRuleId(null);
    }
  }, [editingRuleId, updateState.ruleId, updateState.status]);

  const displayRules = useMemo<RuleItem[]>(() => {
    return rules
      .filter((rule) => (filter === "all" ? true : rule.type === filter))
      .map((rule) => {
        const amount = Number(rule.amount ?? 0);
        const title = rule.name;
        let detail = "";

        if (rule.frequency === "monthly") {
          if (rule.is_last_day_of_month) {
            detail = "Monthly · last day";
          } else {
            detail = `Monthly · day ${rule.due_day_of_month ?? "?"}`;
          }
        } else {
          detail = rule.anchor_date
            ? `Bi-weekly · from ${new Date(rule.anchor_date).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}`
            : "Bi-weekly";
        }

        if (rule.type === "debt" && rule.debt_subtype) {
          detail = `${detail} · ${rule.debt_subtype[0].toUpperCase()}${rule.debt_subtype.slice(1)}`;
        }

        if (rule.is_flexible && rule.min_day_of_month && rule.max_day_of_month) {
          detail = `${detail} · flexible ${rule.min_day_of_month}-${rule.max_day_of_month}`;
        }

        return {
          id: rule.id,
          title,
          detail,
          amount,
        };
      });
  }, [filter, rules]);
  const ruleLookup = useMemo(() => {
    return new Map(rules.map((rule) => [rule.id, rule]));
  }, [rules]);

  return (
    <section className="rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl text-slate-900">Recurring rules</h3>
          <p className="mt-1 text-sm text-slate-500">
            Add income and fixed bills so the cash flow projection updates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-full bg-white/70 p-1 text-xs font-semibold text-slate-600">
          {(["all", "income", "fixed", "debt"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={
                filter === value
                  ? "rounded-full bg-slate-900 px-3 py-1 text-white"
                  : "rounded-full px-3 py-1 hover:text-slate-900"
              }
            >
              {value === "all" ? "All" : value === "income" ? "Income" : value === "fixed" ? "Fixed" : "Debt"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 max-h-[420px] space-y-3 overflow-y-auto pr-1">
        {displayRules.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
            No recurring rules yet.
          </p>
        ) : (
          displayRules.map((rule) => {
            const ruleEntity = ruleLookup.get(rule.id);
            if (!ruleEntity) return null;
            return (
            <div key={rule.id} className="space-y-3">
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{rule.title}</p>
                  <p className="text-xs text-slate-500">{rule.detail}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={
                      rule.amount >= 0
                        ? "text-sm font-semibold text-emerald-600"
                        : "text-sm font-semibold text-rose-500"
                    }
                  >
                    {rule.amount >= 0 ? "+" : "-"}
                    {currencyFormatter.format(Math.abs(rule.amount))}
                  </span>
                  {editingRules ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingRuleId(rule.id);
                        const match = rules.find((item) => item.id === rule.id);
                        setEditFrequency(match?.frequency ?? "monthly");
                        setEditRuleType(match?.type ?? "fixed");
                        setEditDebtSubtype(match?.debt_subtype ?? "credit");
                        setEditIsFlexible(Boolean(match?.is_flexible));
                      }}
                    >
                      Edit
                    </Button>
                  ) : null}
                </div>
              </div>
              {editingRuleId === rule.id ? (
                <div className="space-y-3">
                  <form
                    action={updateAction}
                    className="rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <input type="hidden" name="id" value={ruleEntity.id} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor={`edit-name-${rule.id}`}>Name</Label>
                        <Input
                          id={`edit-name-${rule.id}`}
                          name="name"
                          defaultValue={ruleEntity.name}
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`edit-amount-${rule.id}`}>Amount</Label>
                        <Input
                          id={`edit-amount-${rule.id}`}
                          name="amount"
                          type="number"
                          step="0.01"
                          defaultValue={ruleEntity.amount ?? 0}
                          required
                        />
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-4">
                      <div className="space-y-2">
                        <Label htmlFor={`edit-type-${rule.id}`}>Type</Label>
                      <select
                        id={`edit-type-${rule.id}`}
                        name="type"
                        value={editRuleType}
                        onChange={(event) =>
                          setEditRuleType(event.target.value as "income" | "fixed" | "debt")
                        }
                        className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
                      >
                        <option value="income">Income</option>
                        <option value="fixed">Fixed</option>
                        <option value="debt">Debt</option>
                      </select>
                    </div>
                      <div className="space-y-2">
                        <Label htmlFor={`edit-frequency-${rule.id}`}>Frequency</Label>
                        <select
                          id={`edit-frequency-${rule.id}`}
                          name="frequency"
                          value={editFrequency}
                          onChange={(event) =>
                            setEditFrequency(event.target.value as "monthly" | "bi-weekly")
                          }
                          className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
                        >
                          <option value="monthly">Monthly</option>
                          <option value="bi-weekly">Bi-weekly</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`edit-day-${rule.id}`}>Due day</Label>
                        <select
                          id={`edit-day-${rule.id}`}
                          name="dueDay"
                          disabled={editFrequency !== "monthly"}
                          className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm disabled:bg-slate-100"
                          defaultValue={ruleEntity.due_day_of_month ?? ""}
                        >
                          <option value="" disabled>
                            Select day
                          </option>
                          {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                            <option key={day} value={day}>
                              {day}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`edit-anchor-${rule.id}`}>Anchor date</Label>
                      <Input
                        id={`edit-anchor-${rule.id}`}
                        name="anchorDate"
                        type="date"
                        disabled={editFrequency !== "bi-weekly"}
                      defaultValue={ruleEntity.anchor_date ?? ""}
                        className="disabled:bg-slate-100"
                      />
                    </div>
                  </div>

                  {editRuleType === "debt" ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div className="space-y-2">
                        <Label htmlFor={`edit-debt-subtype-${rule.id}`}>Debt subtype</Label>
                        <select
                          id={`edit-debt-subtype-${rule.id}`}
                          name="debtSubtype"
                          value={editDebtSubtype}
                          onChange={(event) =>
                            setEditDebtSubtype(event.target.value as "tax" | "credit" | "loan")
                          }
                          className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
                          required
                        >
                          <option value="tax">Tax</option>
                          <option value="credit">Credit</option>
                          <option value="loan">Loan</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`edit-debt-balance-${rule.id}`}>Debt balance</Label>
                        <Input
                          id={`edit-debt-balance-${rule.id}`}
                          name="debtBalance"
                          type="number"
                          step="0.01"
                          defaultValue={ruleEntity.debt_balance ?? ""}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`edit-interest-${rule.id}`}>Interest rate (%)</Label>
                        <Input
                          id={`edit-interest-${rule.id}`}
                          name="interestRate"
                          type="number"
                          step="0.01"
                          defaultValue={ruleEntity.interest_rate ?? ""}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        name="isFlexible"
                        checked={editIsFlexible}
                        onChange={(event) => setEditIsFlexible(event.target.checked)}
                        disabled={editFrequency !== "monthly"}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Flexible payment window
                    </label>
                    <Input
                      name="minDay"
                      type="number"
                      min="1"
                      max="31"
                      placeholder="Earliest day"
                      disabled={!editIsFlexible || editFrequency !== "monthly"}
                      defaultValue={ruleEntity.min_day_of_month ?? ""}
                    />
                    <Input
                      name="maxDay"
                      type="number"
                      min="1"
                      max="31"
                      placeholder="Latest day"
                      disabled={!editIsFlexible || editFrequency !== "monthly"}
                      defaultValue={ruleEntity.max_day_of_month ?? ""}
                    />
                  </div>

                    <div className="mt-3 flex items-center gap-2">
                      <input
                        id={`edit-last-day-${rule.id}`}
                        name="isLastDay"
                        type="checkbox"
                        defaultChecked={Boolean(
                        ruleEntity.is_last_day_of_month,
                      )}
                        disabled={editFrequency !== "monthly" || editIsFlexible}
                        className="h-4 w-4 rounded border border-slate-300"
                      />
                      <Label htmlFor={`edit-last-day-${rule.id}`}>Last day of the month</Label>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <Button type="submit" size="sm">
                        Save changes
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingRuleId(null)}
                      >
                        Cancel
                      </Button>
                      {updateState.status === "error" && updateState.ruleId === rule.id ? (
                        <span className="text-xs text-rose-600">{updateState.error}</span>
                      ) : null}
                      {updateState.status === "success" && updateState.ruleId === rule.id ? (
                        <span className="text-xs text-emerald-600">Saved.</span>
                      ) : null}
                    </div>
                  </form>

                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                      Upcoming instances
                    </p>
                    <div className="mt-3 space-y-3">
                      {getUpcomingOccurrences(ruleEntity).map((date) => {
                        const originalDateKey = date.toISOString().slice(0, 10);
                        const override = overrides.find(
                          (item) => item.rule_id === rule.id
                            && new Date(item.original_date).toISOString().slice(0, 10) === originalDateKey,
                        );
                        return (
                          <form
                            key={`${rule.id}-${originalDateKey}`}
                            action={overrideAction}
                            className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <p className="text-sm font-semibold text-slate-900">
                                  {date.toLocaleDateString("en-US", {
                                    month: "short",
                                    day: "numeric",
                                  })}
                                </p>
                                <p className="text-xs text-slate-500">
                                  Default {currencyFormatter.format(Math.abs(ruleEntity.amount))}
                                </p>
                              </div>
                              {override ? (
                                <span className="text-xs font-semibold text-emerald-600">
                                  Overridden
                                </span>
                              ) : null}
                            </div>
                            <input type="hidden" name="ruleId" value={ruleEntity.id} />
                            <input type="hidden" name="originalDate" value={originalDateKey} />
                            <div className="mt-3 grid gap-3 sm:grid-cols-3 sm:items-end">
                              <div className="space-y-2">
                                <Label className="text-xs text-slate-500" htmlFor={`override-date-${rule.id}-${originalDateKey}`}>
                                  New date
                                </Label>
                                <Input
                                  id={`override-date-${rule.id}-${originalDateKey}`}
                                  name="newDate"
                                  type="date"
                                  defaultValue={
                                    override
                                      ? new Date(override.new_date).toISOString().slice(0, 10)
                                      : originalDateKey
                                  }
                                  className="bg-white"
                                />
                              </div>
                              <div className="space-y-2">
                                <Label className="text-xs text-slate-500" htmlFor={`override-amount-${rule.id}-${originalDateKey}`}>
                                  Override amount
                                </Label>
                                <Input
                                  id={`override-amount-${rule.id}-${originalDateKey}`}
                                  name="amountOverride"
                                  type="number"
                                  step="0.01"
                                  defaultValue={
                                    override?.amount_override ?? ruleEntity.amount
                                  }
                                  className="bg-white"
                                />
                              </div>
                              <Button type="submit" size="sm">
                                Save override
                              </Button>
                            </div>
                            {overrideState.status === "error" && overrideState.ruleId === ruleEntity.id ? (
                              <p className="mt-2 text-xs text-rose-600">{overrideState.error}</p>
                            ) : null}
                          </form>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
            );
          })
        )}
      </div>

      {editingRules ? (
        <form
          ref={formRef}
          action={formAction}
          className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="rule-name">Name</Label>
              <Input id="rule-name" name="name" placeholder="Paycheck" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rule-amount">Amount</Label>
              <Input
                id="rule-amount"
                name="amount"
                type="number"
                step="0.01"
                placeholder="1500"
                required
              />
              <p className="text-xs text-slate-400">Use negative numbers for bills.</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="rule-type">Type</Label>
              <select
                id="rule-type"
                name="type"
                value={ruleType}
                onChange={(event) =>
                  setRuleType(event.target.value as "income" | "fixed" | "debt")
                }
                className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
              >
                <option value="income">Income</option>
                <option value="fixed">Fixed</option>
                <option value="debt">Debt</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="rule-frequency">Frequency</Label>
              <select
                id="rule-frequency"
                name="frequency"
                value={frequency}
                onChange={(event) =>
                  setFrequency(event.target.value as "monthly" | "bi-weekly")
                }
                className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
              >
                <option value="monthly">Monthly</option>
                <option value="bi-weekly">Bi-weekly</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="rule-day">Due day</Label>
              <select
                id="rule-day"
                name="dueDay"
                disabled={frequency !== "monthly"}
                className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm disabled:bg-slate-100"
                defaultValue=""
              >
                <option value="" disabled>
                  Select day
                </option>
                {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="rule-anchor">Anchor date</Label>
              <Input
                id="rule-anchor"
                name="anchorDate"
                type="date"
                disabled={frequency !== "bi-weekly"}
                className="disabled:bg-slate-100"
              />
            </div>
          </div>

          {ruleType === "debt" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="rule-debt-subtype">Debt subtype</Label>
                <select
                  id="rule-debt-subtype"
                  name="debtSubtype"
                  value={debtSubtype}
                  onChange={(event) =>
                    setDebtSubtype(event.target.value as "tax" | "credit" | "loan")
                  }
                  className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm"
                  required
                >
                  <option value="tax">Tax</option>
                  <option value="credit">Credit</option>
                  <option value="loan">Loan</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="rule-debt-balance">Debt balance</Label>
                <Input id="rule-debt-balance" name="debtBalance" type="number" step="0.01" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="rule-interest">Interest rate (%)</Label>
                <Input id="rule-interest" name="interestRate" type="number" step="0.01" />
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                name="isFlexible"
                checked={isFlexible}
                onChange={(event) => setIsFlexible(event.target.checked)}
                disabled={frequency !== "monthly"}
                className="h-4 w-4 rounded border-slate-300"
              />
              Flexible payment window
            </label>
            <Input
              name="minDay"
              type="number"
              min="1"
              max="31"
              placeholder="Earliest day"
              disabled={!isFlexible || frequency !== "monthly"}
            />
            <Input
              name="maxDay"
              type="number"
              min="1"
              max="31"
              placeholder="Latest day"
              disabled={!isFlexible || frequency !== "monthly"}
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              id="rule-last-day"
              name="isLastDay"
              type="checkbox"
              disabled={frequency !== "monthly" || isFlexible}
              className="h-4 w-4 rounded border border-slate-300"
            />
            <Label htmlFor="rule-last-day">Last day of the month</Label>
          </div>

          <Button type="submit" className="w-full sm:w-auto">
            Add recurring rule
          </Button>
          {state.status === "error" ? (
            <p className="text-sm text-rose-600" role="alert">
              {state.error}
            </p>
          ) : null}
        </form>
      ) : null}

      {editingRules ? (
        <form
          action={importAction}
          className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-white/70 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">Import CSV</p>
              <p className="text-xs text-slate-500">
                Use headers from the recurring_rules export.
              </p>
            </div>
            <input
              type="file"
              name="csv"
              accept=".csv,text/csv"
              className="text-xs text-slate-600"
              required
            />
            <Button type="submit" size="sm" variant="outline">
              Import
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>Need a template?</span>
            <Button type="button" size="sm" variant="ghost" onClick={downloadTemplate}>
              Download CSV template
            </Button>
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs">
            {importState.status === "error" ? (
              <span className="text-rose-600">{importState.error}</span>
            ) : null}
            {importState.status === "success" ? (
              <span className="text-emerald-600">
                Imported {importState.imported} rules.
              </span>
            ) : null}
          </div>
        </form>
      ) : null}

      {editingRules ? (
        <form action={exportAction} className="mt-3 flex justify-end">
          <Button type="submit" size="sm" variant="outline">
            Export CSV
          </Button>
          {exportState.status === "error" ? (
            <span className="ml-3 text-xs text-rose-600">{exportState.error}</span>
          ) : null}
        </form>
      ) : null}

      <div className="mt-4 flex justify-end">
        <Button
          type="button"
          size="sm"
          variant={editingRules ? "secondary" : "outline"}
          onClick={() => {
            setEditingRules((current) => !current);
            setEditingRuleId(null);
          }}
        >
          {editingRules ? "Done editing" : "Edit recurring rules"}
        </Button>
      </div>
    </section>
  );
}
