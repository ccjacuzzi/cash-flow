import { supabase } from './db.js';
import { differenceInCalendarDays, startOfDay, addDays, startOfMonth, endOfMonth, isLastDayOfMonth, getDate } from 'date-fns';

export async function calculateSafeToSpend(userId, daysToProject = 30) {
  const today = startOfDay(new Date());

  // 1. Fetch current balance
  const { data: accounts } = await supabase
    .from('accounts')
    .select('current_balance')
    .eq('user_id', userId)
    .maybeSingle();

  const currentBalance = accounts ? Number(accounts.current_balance) : 0;

  // 2. Fetch recurring rules (currently global)
  const { data: rules } = await supabase
    .from('recurring_rules')
    .select('id, name, amount, frequency, due_day_of_month, anchor_date, is_last_day_of_month');

  // 3. Fetch essential categories
  const { data: categories } = await supabase
    .from('categories')
    .select('id, name, monthly_budget, is_essential');
  const essentialCategories = (categories || []).filter(c => c.is_essential);

  // 4. Fetch current month's transactions to calculate spent_this_month
  const firstOfMonth = startOfMonth(today).toISOString();
  const lastOfMonth = endOfMonth(today).toISOString();
  // Filter by user_id
  const { data: transactions } = await supabase
    .from('transactions')
    .select('category_id, amount')
    .eq('user_id', userId)
    .gte('date', firstOfMonth)
    .lte('date', lastOfMonth);

  // Group spends
  const spentByCategory = {};
  (transactions || []).forEach(tx => {
    if (tx.category_id) {
       // amount treated as absolute spend value per spec
       const absAmount = Math.abs(Number(tx.amount));
       spentByCategory[tx.category_id] = (spentByCategory[tx.category_id] || 0) + absAmount;
    }
  });

  // Calculate committed variable amounts (essential unspent)
  let committedVariable = 0;
  essentialCategories.forEach(cat => {
     const spent = spentByCategory[cat.id] || 0;
     const remaining = Math.max(0, Number(cat.monthly_budget) - spent);
     committedVariable += remaining;
  });

  // 5. Project the balance forward
  const dailyProjection = [];
  let runningBalance = currentBalance;
  let lowestBalance = currentBalance;
  let lowestBalanceDate = today.toISOString();
  const drivers = new Set(); // track rules dropping balance into the floor

  for (let i = 0; i < daysToProject; i++) {
    const targetDate = addDays(today, i);
    let dayNetActivity = 0;
    const triggeredRules = [];

    (rules || []).forEach(rule => {
      let applies = false;
      if (rule.frequency === 'monthly') {
        if (rule.is_last_day_of_month && isLastDayOfMonth(targetDate)) {
          applies = true;
        } else if (rule.due_day_of_month && getDate(targetDate) === rule.due_day_of_month) {
          applies = true;
        }
      } else if (rule.frequency === 'bi-weekly') {
        if (rule.anchor_date) {
           const anchor = startOfDay(new Date(rule.anchor_date));
           const diff = differenceInCalendarDays(targetDate, anchor);
           if (diff % 14 === 0) {
             applies = true;
           }
        }
      }

      if (applies) {
        triggeredRules.push({ name: rule.name, amount: Number(rule.amount) });
        dayNetActivity += Number(rule.amount);
      }
    });

    runningBalance += dayNetActivity;
    
    // Save daily row
    dailyProjection.push({
      date: targetDate.toISOString().split('T')[0],
      activity: dayNetActivity,
      balance: runningBalance,
      events: triggeredRules
    });

    if (runningBalance < lowestBalance) {
      lowestBalance = runningBalance;
      lowestBalanceDate = targetDate.toISOString().split('T')[0];
      triggeredRules.forEach(r => { if (r.amount < 0) drivers.add(r.name); });
    }
  }

  // 6. Final safeToSpend
  const safeToSpend = Math.max(0, lowestBalance - committedVariable);

  return {
    currentBalance,
    safeToSpend,
    lowestBalance,
    lowestBalanceDate,
    committedVariable,
    keyDrivers: Array.from(drivers),
    dailyProjection
  };
}
