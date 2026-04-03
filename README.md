# Family Cash Flow

Family Cash Flow is a shared household budgeting app that shows a single "Safe to Spend" number based on a 30-day cash flow projection. Multiple users can log transactions; each entry is tagged with who entered it. The app also suggests bill reschedules for flexible payments to keep balances above a configurable low-balance threshold.

## What is shared vs. audited

- Shared: account balance, transactions, recurring rules, categories.
- Audited: `user_id` is still stored on transactions and recurring rules so you can see who entered them.

## Key features

- Shared starting balance (one row in `accounts`).
- Low-balance threshold with proactive reschedule suggestions for flexible bills.
- Shared transaction log with "Entered by" labeling.
- Recurring rules drive 30-day projections and the safe-to-spend floor.
- Supabase Auth for sign-in.

## Local setup

1. Create a Supabase project and grab the API URL + key.
2. Copy `.env.example` to `.env.local` and set:

```env
NEXT_PUBLIC_SUPABASE_URL=your_project_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_or_anon_key
```

3. Install deps and run:

```bash
npm install
npm run dev
```

The app runs at `http://localhost:3000`.

## Database notes

- `accounts` should have a single shared row. The app always reads the first row and updates that row on balance changes and threshold edits.
- `transactions.user_id` is used only for audit and display, not for filtering.
- Recurring rules are shared; `user_id` is stored for audit.
  - Flexible monthly rules can include `is_flexible` plus `min_day_of_month`/`max_day_of_month` so the suggestion engine can shift payment dates.
  - One-off shifts are stored in `recurring_rule_overrides` for a specific occurrence and can include an `amount_override`.

If you already have RLS disabled or fully open, no policy changes are required. If you use RLS, make sure your policies allow shared read/write access for authenticated users while still requiring `user_id = auth.uid()` on insert for audit.
