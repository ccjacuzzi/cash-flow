import { supabase } from './db.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { calculateSafeToSpend } from './cashflow.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const configPath = path.resolve(__dirname, '../../skills/finance-assistant/config.json');

function getConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (e) {
    console.error("Failed to load config.json at", configPath);
    process.exit(1);
  }
}

const action = process.argv[2];

async function run() {
  const config = getConfig();
  const userId = config.active_user_id;

  if (action === 'get_transactions') {
    const { data, error } = await supabase
      .from('transactions')
      .select('*, categories(name)')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(20);
    
    if (error) console.error(error);
    else console.log(JSON.stringify(data, null, 2));

  } else if (action === 'add_transaction') {
    const amount = parseFloat(process.argv[3]);
    let categoryId = process.argv[4];
    const notes = process.argv[5] || '';
    const type = process.argv[6] || 'expense'; 
    const date = process.argv[7] || new Date().toISOString();

    if (categoryId && !categoryId.includes('-')) {
        const {data: cats} = await supabase.from('categories').select('id').ilike('name', categoryId);
        if (cats && cats.length > 0) {
            categoryId = cats[0].id;
        } else {
            console.error(JSON.stringify({ error: `Category '${categoryId}' not found` }));
            process.exit(1);
        }
    }

    const { data, error } = await supabase
      .from('transactions')
      .insert([{
        user_id: userId,
        amount,
        category_id: categoryId || null,
        notes,
        type,
        date
      }])
      .select();

    if (error) console.error(JSON.stringify({ error }));
    else console.log(JSON.stringify(data, null, 2));

  } else if (action === 'get_categories') {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('name');
    
    if (error) console.error(error);
    else console.log(JSON.stringify(data, null, 2));

  } else if (action === 'upsert_balance') {
    const balance = parseFloat(process.argv[3]);
    let { data: accounts } = await supabase.from('accounts').select('id').eq('user_id', userId);
    
    if (accounts && accounts.length > 0) {
       const { data, error } = await supabase.from('accounts').update({ current_balance: balance }).eq('id', accounts[0].id).select();
       if (error) console.error(JSON.stringify({ error }));
       else console.log(JSON.stringify(data, null, 2));
    } else {
       const { data, error } = await supabase.from('accounts').insert([{ user_id: userId, current_balance: balance }]).select();
       if (error) console.error(JSON.stringify({ error }));
       else console.log(JSON.stringify(data, null, 2));
    }
  } else if (action === 'get_rules') {
    const { data, error } = await supabase
      .from('recurring_rules')
      .select('name, amount, due_day_of_month')
      .order('due_day_of_month');
    
    if (error) console.error(error);
    else console.log(JSON.stringify(data, null, 2));

  } else if (action === 'get_safe_to_spend') {
    try {
       const res = await calculateSafeToSpend(userId, 30);
       // Exclude dailyProjection from raw output unless requested
       const { dailyProjection, ...summary } = res;
       if (process.argv[3] === '--with-projection') {
          console.log(JSON.stringify(res, null, 2));
       } else {
          console.log(JSON.stringify(summary, null, 2));
       }
    } catch(e) {
       console.error(e.message);
    }
  } else if (action === 'simulate_spend') {
     const amount = parseFloat(process.argv[3]);
     try {
        const res = await calculateSafeToSpend(userId, 30);
        // Simulate deducting from current balance
        const safeBefore = res.safeToSpend;
        res.currentBalance -= amount;
        res.lowestBalance -= amount;
        res.safeToSpend = Math.max(0, res.lowestBalance - res.committedVariable);
        console.log(JSON.stringify({
            amountSimulated: amount,
            safeToSpendBefore: safeBefore,
            safeToSpendAfter: res.safeToSpend,
            lowestBalanceAfter: res.lowestBalance,
            wouldGoNegative: res.lowestBalance < 0
        }, null, 2));
     } catch(e) {
        console.error(e.message);
     }
  } else {
     console.error("Unknown action");
  }
}

run();
