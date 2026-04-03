import { addDays, getDate, lastDayOfMonth, isSameDay, differenceInCalendarDays } from 'date-fns';

type RecurringRule = {
  id: string;
  amount: number;
  frequency: 'monthly' | 'bi-weekly';
  due_day_of_month?: number;
  anchor_date?: string; 
  is_last_day_of_month?: boolean;
};

type Category = {
  id: string;
  name: string;
  monthly_budget: number;
  is_essential: boolean;
  spent_this_month: number; 
};

export function calculateSafeToSpend(
  currentBalance: number,
  rules: RecurringRule[],
  categories: Category[],
  daysToProject = 30
) {
  let runningBalance = currentBalance;
  let lowestBalance = currentBalance;
  const today = new Date();
  
  // NEW: Capture daily snapshots for the UI
  const dailyProjections = [];

  for (let i = 0; i < daysToProject; i++) {
    const targetDate = addDays(today, i);
    let dailyChange = 0;
    
    rules.forEach(rule => {
      if (doesRuleApply(rule, targetDate)) {
        runningBalance += rule.amount; 
        dailyChange += rule.amount;
      }
    });

    if (runningBalance < lowestBalance) lowestBalance = runningBalance;
    
    dailyProjections.push({
      date: targetDate,
      balance: runningBalance,
      activity: dailyChange
    });
  }

  // Step 2: Calculate "Committed Variable Spending"
  let committedVariable = 0;
  categories.forEach(cat => {
    if (cat.is_essential) {
      const remaining = Math.max(0, cat.monthly_budget - cat.spent_this_month);
      committedVariable += remaining;
    }
  });

  // Step 3: Final Safe Number
  const safeToSpend = Math.max(0, lowestBalance - committedVariable);
  
  return {
    safeToSpend,
    projectedFloor: lowestBalance,
    committedVariable,
    dailyProjections // <--- This feeds your "Cash Flow" tab
  };
}

function doesRuleApply(rule: RecurringRule, date: Date): boolean {
  if (rule.frequency === 'monthly') {
    if (rule.is_last_day_of_month) return isSameDay(date, lastDayOfMonth(date));
    return getDate(date) === rule.due_day_of_month;
  }
  if (rule.frequency === 'bi-weekly' && rule.anchor_date) {
    const anchor = new Date(rule.anchor_date);
    const diff = differenceInCalendarDays(date, anchor);
    return diff % 14 === 0;
  }
  return false;
}
