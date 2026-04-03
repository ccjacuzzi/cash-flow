function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function getDate(date: Date) {
  return date.getDate();
}

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function lastDayOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function differenceInCalendarDays(left: Date, right: Date) {
  const startOfLeft = new Date(left.getFullYear(), left.getMonth(), left.getDate());
  const startOfRight = new Date(right.getFullYear(), right.getMonth(), right.getDate());
  const diffMs = startOfLeft.getTime() - startOfRight.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export type RecurringRule = {
  id: string;
  name: string;
  amount: number;
  type?: "income" | "fixed" | "debt";
  debt_subtype?: "tax" | "credit" | "loan" | null;
  debt_balance?: number | null;
  interest_rate?: number | null;
  frequency: "monthly" | "bi-weekly";
  due_day_of_month?: number;
  anchor_date?: string;
  is_last_day_of_month?: boolean;
  is_flexible?: boolean;
  min_day_of_month?: number | null;
  max_day_of_month?: number | null;
};

export type RecurringRuleOverride = {
  id: string;
  rule_id: string;
  original_date: string;
  new_date: string;
  amount_override?: number | null;
};

export type Category = {
  id: string;
  name: string;
  monthly_budget: number;
  is_essential: boolean;
  spent_this_month: number;
  icon?: string | null;
  color?: string | null;
};

export type DailyProjection = {
  date: Date;
  openingBalance: number;
  balance: number;
  income: number;
  bills: number;
  net: number;
  variableSpent: number;
};

export type CashFlowSummary = {
  safeToSpend: number;
  projectedFloor: number;
  projectedFloorDate: Date;
  committedVariable: number;
  dailyProjections: DailyProjection[];
};

export type RescheduleSuggestion = {
  ruleId: string;
  ruleName: string;
  fromDate: Date;
  toDate: Date;
  impact: number;
  problemDate: Date;
};

export function calculateSafeToSpend(
  currentBalance: number,
  rules: RecurringRule[],
  categories: Category[],
  daysToProject = 30,
  variableSpendByDate: Map<string, number> = new Map(),
  variableIncomeByDate: Map<string, number> = new Map(),
  overrides: RecurringRuleOverride[] = [],
): CashFlowSummary {
  let runningBalance = currentBalance;
  let lowestBalance = currentBalance;
  let lowestBalanceDate = new Date();
  const today = new Date();
  const dailyProjections: DailyProjection[] = [];
  const overridesByRuleAndDate = new Map<string, RecurringRuleOverride>();
  const overrideAdditions = new Map<string, { income: number; bills: number }>();

  overrides.forEach((override) => {
    const originalKey = new Date(override.original_date).toISOString().slice(0, 10);
    overridesByRuleAndDate.set(`${override.rule_id}:${originalKey}`, override);
  });

  for (let i = 0; i < daysToProject; i += 1) {
    const targetDate = addDays(today, i);
    let income = 0;
    let bills = 0;
    const openingBalance = runningBalance;
    const dateKey = targetDate.toISOString().slice(0, 10);
    const variableSpent = variableSpendByDate.get(dateKey) ?? 0;
    const variableIncome = variableIncomeByDate.get(dateKey) ?? 0;

    rules.forEach((rule) => {
      if (doesRuleApply(rule, targetDate)) {
        const overrideKey = `${rule.id}:${dateKey}`;
        const override = overridesByRuleAndDate.get(overrideKey);
        if (override) {
          const newKey = new Date(override.new_date).toISOString().slice(0, 10);
          const existing = overrideAdditions.get(newKey) ?? { income: 0, bills: 0 };
          const overrideAmount =
            override.amount_override !== null && override.amount_override !== undefined
              ? override.amount_override
              : rule.amount;
          if (overrideAmount >= 0) {
            existing.income += overrideAmount;
          } else {
            existing.bills += Math.abs(overrideAmount);
          }
          overrideAdditions.set(newKey, existing);
          return;
        }

        runningBalance += rule.amount;
        if (rule.amount >= 0) {
          income += rule.amount;
        } else {
          bills += Math.abs(rule.amount);
        }
      }
    });

    const overrideTotals = overrideAdditions.get(dateKey);
    if (overrideTotals) {
      runningBalance += overrideTotals.income;
      runningBalance -= overrideTotals.bills;
      income += overrideTotals.income;
      bills += overrideTotals.bills;
    }

    if (variableIncome > 0) {
      runningBalance += variableIncome;
      income += variableIncome;
    }

    runningBalance -= variableSpent;

    if (runningBalance < lowestBalance) {
      lowestBalance = runningBalance;
      lowestBalanceDate = targetDate;
    }

    dailyProjections.push({
      date: targetDate,
      openingBalance,
      balance: runningBalance,
      income,
      bills,
      net: income - bills,
      variableSpent,
    });
  }

  let committedVariable = 0;
  categories.forEach((cat) => {
    if (cat.is_essential) {
      const remaining = Math.max(0, cat.monthly_budget - cat.spent_this_month);
      committedVariable += remaining;
    }
  });

  const safeToSpend = Math.max(0, lowestBalance - committedVariable);

  return {
    safeToSpend,
    projectedFloor: lowestBalance,
    projectedFloorDate: lowestBalanceDate,
    committedVariable,
    dailyProjections,
  };
}

type SuggestionConfig = {
  currentBalance: number;
  rules: RecurringRule[];
  daysToProject?: number;
  variableSpendByDate?: Map<string, number>;
  variableIncomeByDate?: Map<string, number>;
  overrides?: RecurringRuleOverride[];
  threshold: number;
  maxSuggestions?: number;
};

type RuleOccurrence = {
  rule: RecurringRule;
  dateIndex: number;
  date: Date;
  minDay: number;
  maxDay: number;
};

function clampDay(value: number, fallback: number) {
  if (!Number.isFinite(value) || value < 1 || value > 31) return fallback;
  return Math.round(value);
}

function buildProjectionDates(startDate: Date, daysToProject: number) {
  const dates: Date[] = [];
  for (let i = 0; i < daysToProject; i += 1) {
    dates.push(addDays(startDate, i));
  }
  return dates;
}

function computeMinBalance(
  dailyNet: number[],
  currentBalance: number,
  removeIndex?: number,
  addIndex?: number,
  amount?: number,
) {
  let balance = currentBalance;
  let minBalance = balance;
  let minIndex = 0;

  for (let i = 0; i < dailyNet.length; i += 1) {
    let net = dailyNet[i];
    if (removeIndex !== undefined && amount !== undefined && i === removeIndex) {
      net -= amount;
    }
    if (addIndex !== undefined && amount !== undefined && i === addIndex) {
      net += amount;
    }
    balance += net;
    if (balance < minBalance) {
      minBalance = balance;
      minIndex = i;
    }
  }

  return { minBalance, minIndex };
}

function computeBalances(dailyNet: number[], currentBalance: number) {
  const balances: number[] = [];
  let running = currentBalance;
  for (let i = 0; i < dailyNet.length; i += 1) {
    running += dailyNet[i];
    balances.push(running);
  }
  return balances;
}

function isFlexibleCandidate(rule: RecurringRule) {
  return Boolean(
    rule.is_flexible &&
      rule.frequency === "monthly" &&
      !rule.is_last_day_of_month &&
      rule.amount < 0 &&
      Number.isFinite(rule.due_day_of_month),
  );
}

export function generateRescheduleSuggestions({
  currentBalance,
  rules,
  daysToProject = 30,
  variableSpendByDate = new Map(),
  variableIncomeByDate = new Map(),
  overrides = [],
  threshold,
  maxSuggestions = 3,
}: SuggestionConfig): RescheduleSuggestion[] {
  const startDate = new Date();
  const projectionDates = buildProjectionDates(startDate, daysToProject);
  const dateKeyToIndex = new Map<string, number>();
  projectionDates.forEach((date, index) => {
    dateKeyToIndex.set(date.toISOString().slice(0, 10), index);
  });

  const dailyNet = Array.from({ length: daysToProject }, () => 0);
  const occurrences: RuleOccurrence[] = [];
  const overridesByRuleAndDate = new Set<string>();

  overrides.forEach((override) => {
    const originalKey = new Date(override.original_date).toISOString().slice(0, 10);
    overridesByRuleAndDate.add(`${override.rule_id}:${originalKey}`);
  });

  projectionDates.forEach((date, index) => {
    const dateKey = date.toISOString().slice(0, 10);
    const variableIncome = variableIncomeByDate.get(dateKey) ?? 0;
    const variableSpent = variableSpendByDate.get(dateKey) ?? 0;
    let net = variableIncome - variableSpent;

    rules.forEach((rule) => {
      if (!doesRuleApply(rule, date)) return;
      net += rule.amount;

      if (!isFlexibleCandidate(rule)) return;
      const overrideKey = `${rule.id}:${dateKey}`;
      if (overridesByRuleAndDate.has(overrideKey)) return;
      const dueDay = Number(rule.due_day_of_month);
      const minDay = clampDay(rule.min_day_of_month ?? dueDay, dueDay);
      const maxDay = clampDay(rule.max_day_of_month ?? dueDay, dueDay);
      if (minDay > maxDay) return;
      occurrences.push({ rule, dateIndex: index, date, minDay, maxDay });
    });

    dailyNet[index] = net;
  });

  const baseline = computeMinBalance(dailyNet, currentBalance);
  if (baseline.minBalance >= threshold) {
    return [];
  }

  const balances = computeBalances(dailyNet, currentBalance);
  const problemIndexes = balances
    .map((balance, index) => ({ balance, index }))
    .filter(({ balance }) => balance < threshold)
    .map(({ index }) => index);

  const suggestions: RescheduleSuggestion[] = [];
  const seen = new Set<string>();
  const suggestionByRule = new Map<string, RescheduleSuggestion>();

  for (const problemIndex of problemIndexes) {
    const problemDate = projectionDates[problemIndex];

    for (const occurrence of occurrences) {
      if (suggestions.length >= maxSuggestions) break;
      if (occurrence.dateIndex > problemIndex) continue;

      const rule = occurrence.rule;
      const originalDate = occurrence.date;
      const originalDay = originalDate.getDate();
      const year = originalDate.getFullYear();
      const month = originalDate.getMonth();

      const startDay = Math.max(originalDay + 1, occurrence.minDay);
      for (let day = startDay; day <= occurrence.maxDay; day += 1) {
        const candidateDate = new Date(year, month, day);
        if (candidateDate.getMonth() !== month) continue;
        const candidateKey = candidateDate.toISOString().slice(0, 10);
        const candidateIndex = dateKeyToIndex.get(candidateKey);
        if (candidateIndex === undefined || candidateIndex <= occurrence.dateIndex) continue;
        if (candidateIndex < problemIndex) continue;

        const adjusted = computeMinBalance(
          dailyNet,
          currentBalance,
          occurrence.dateIndex,
          candidateIndex,
          rule.amount,
        );
        if (adjusted.minBalance < threshold) continue;

        const suggestionKey = `${rule.id}-${candidateKey}`;
        if (seen.has(suggestionKey)) continue;
        seen.add(suggestionKey);

        const nextSuggestion: RescheduleSuggestion = {
          ruleId: rule.id,
          ruleName: rule.name,
          fromDate: originalDate,
          toDate: candidateDate,
          impact: adjusted.minBalance - baseline.minBalance,
          problemDate,
        };

        const existing = suggestionByRule.get(rule.id);
        if (!existing || candidateDate > existing.toDate) {
          suggestionByRule.set(rule.id, nextSuggestion);
        }
        suggestions.push(nextSuggestion);
        break;
      }
    }

    if (suggestions.length >= maxSuggestions) break;
  }

  return Array.from(suggestionByRule.values()).slice(0, maxSuggestions);
}

export function doesRuleApply(rule: RecurringRule, date: Date): boolean {
  if (rule.frequency === "monthly") {
    if (rule.is_last_day_of_month) return isSameDay(date, lastDayOfMonth(date));
    return getDate(date) === rule.due_day_of_month;
  }
  if (rule.frequency === "bi-weekly" && rule.anchor_date) {
    const anchor = new Date(rule.anchor_date);
    const diff = differenceInCalendarDays(date, anchor);
    return diff % 14 === 0;
  }
  return false;
}
