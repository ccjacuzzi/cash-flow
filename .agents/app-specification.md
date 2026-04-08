# Cash Flow V2 Specification

**Version:** 2.0  
**Date:** April 7, 2026  
**Purpose:** Document what the current app actually does so it can be reimplemented as an agent-first system without losing the cashflow logic.

## 1. Product Summary

The current product is a small authenticated cashflow dashboard for a household budget. Its job is to answer one operational question:

**"How much money is safe to spend right now without creating a cash shortfall over the next 30 days?"**

The app does this by:

1. Reading the current account balance from Supabase.
2. Reading recurring inflows and bills from Supabase.
3. Reading current-month spending by category from Supabase.
4. Projecting the next 30 days of account balance movement.
5. Finding the lowest projected balance in that window.
6. Reserving the unspent portion of essential category budgets.
7. Returning the remainder as `safeToSpend`.

The rest of the UI exists to explain or update that number.

## 2. Current User Experience

## Public / signed-out state

If there is no authenticated Supabase user, `/` shows a simple landing page with:

- App label: `Family Budget App`
- Marketing headline and short description
- Auth buttons for sign-in and sign-up

No cashflow data is shown to signed-out users.

## Authenticated dashboard

If the user is authenticated, `/` becomes the entire operating surface of the app.

It shows:

1. A hero card with:
- `Safe to Spend`
- `Lowest balance`
- `Current balance`
- `Essential buffer`

2. A budget progress section:
- Each category
- Current-month spend
- Monthly budget
- Essential vs flexible label
- Progress bar

3. A cash flow table:
- One row per projected day for the next 30 days
- Date
- Net activity for that day
- End-of-day projected balance

4. A recurring rules panel:
- Rule name
- Frequency
- Amount

5. A floating action button:
- Opens a transaction entry modal
- Lets the user submit an amount and choose a category
- Saves the transaction through a Next.js server action

There is no multi-page budgeting workflow. The app is basically a single dashboard plus auth screens.

## 3. Core Outcome

The app is not a bookkeeping ledger and not a full budgeting suite. Its actual operational output is:

- A discretionary cash guardrail
- A short-horizon liquidity forecast
- A lightweight way to record spending against category budgets

In plain terms:

- `current_balance` tells you what exists now.
- `lowestBalance` tells you how bad the next 30 days get if all scheduled cash events happen.
- `essentialRemaining` tells you how much of the month still needs to be protected for must-pay variable spending.
- `safeToSpend` tells you what can be spent freely without violating those protections.

## 4. Business Logic

Implementation lives in [cashflow.ts](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/src/lib/cashflow.ts).

## Inputs

The calculation consumes:

- `currentBalance: number`
- `rules: RecurringRule[]`
- `categories: Category[]`
- `daysToProject: number` with a default of `30`

`RecurringRule` currently supports:

- `id`
- `amount`
- `frequency`: `monthly` or `bi-weekly`
- `due_day_of_month?`
- `anchor_date?`
- `is_last_day_of_month?`

`Category` currently supports:

- `id`
- `monthly_budget`
- `is_essential`
- `spent_this_month`

## Algorithm

### Step 1: Project the balance forward

For each day from today through day 29:

1. Start from the current running balance.
2. Check every recurring rule to see whether it applies on that date.
3. Add the rule amount to the running balance if it applies.
4. Sum all activity that happened that day.
5. Track the lowest running balance seen at any point.
6. Save a daily projection row with:
- `date`
- `balance`
- `activity`

### Step 2: Protect essential variable budgets

For each category marked `is_essential = true`:

1. Compute remaining budget as `monthly_budget - spent_this_month`.
2. Clamp negative values to `0`.
3. Sum the remaining amounts into `committedVariable`.

### Step 3: Produce safe-to-spend

`safeToSpend = max(0, lowestBalance - committedVariable)`

The clamp to zero means the app never returns a negative discretionary amount.

## Rule timing behavior

Monthly rules apply when:

- `is_last_day_of_month` is true and the target day is the month’s last calendar day, or
- `getDate(targetDate) === due_day_of_month`

Bi-weekly rules apply when:

- `differenceInCalendarDays(targetDate, anchor_date) % 14 === 0`

## Important implications

- The model assumes recurring rules are the source of future inflows and bills.
- Current-month transactions affect category spending, but they do not alter future projections directly except through the protected essential budget amount.
- The system treats all category transaction amounts as spend by taking `Math.abs(amount)`.
- `safeToSpend` is a liquidity protection number, not a net-worth number.

## 5. Data Sources and Contracts

The app currently relies on Supabase for both authentication and data storage.

## Auth

- Supabase Auth is the identity provider.
- The server reads claims from `supabase.auth.getClaims()`.
- The user id is taken from `sub`, `id`, or `user_id`.
- Middleware-like request protection is handled in [proxy.ts](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/proxy.ts) and [proxy.ts](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/lib/supabase/proxy.ts).

## Tables the dashboard reads

### `accounts`

Used fields:

- `user_id`
- `current_balance`

Current dashboard behavior expects one balance row for the authenticated user and calls `.maybeSingle()`.

### `categories`

Used fields:

- `id`
- `name`
- `monthly_budget`
- `is_essential`
- `icon`
- `color`

### `recurring_rules`

Used fields:

- `id`
- `name`
- `amount`
- `frequency`
- `due_day_of_month`
- `anchor_date`
- `is_last_day_of_month`

Notably, the current query does not filter recurring rules by user.

### `transactions`

Used fields:

- `id`
- `category_id`
- `amount`
- `date`
- `user_id`

The dashboard only fetches transactions in the current calendar month for the authenticated user.

## 6. Mutation Flow

Implementation lives in [actions.ts](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/app/actions.ts).

The only in-app mutation currently implemented is `addTransaction(formData)`.

Behavior:

1. Read `amount` and `categoryId` from the form.
2. Reject invalid or zero amounts.
3. Read authenticated user claims.
4. Insert a row into `transactions` with:
- `user_id`
- `category_id`
- `amount`

5. Revalidate `/` if the insert succeeds.

Important limitations of the current implementation:

- No edit transaction flow
- No delete transaction flow
- No notes field in the form
- No explicit date input
- No server-side validation that the category belongs to the user
- No structured error reporting back to the UI

## 7. Current Architecture

## Stack

- Next.js App Router
- React 19
- TypeScript
- Tailwind CSS
- Supabase SSR
- Server Components for dashboard data loading
- Server Actions for mutation

## Main implementation files

- Dashboard: [page.tsx](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/app/page.tsx)
- Transaction modal: [TransactionFab.tsx](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/components/TransactionFab.tsx)
- Cashflow engine: [cashflow.ts](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/src/lib/cashflow.ts)
- Server action: [actions.ts](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/app/actions.ts)
- Supabase server client: [server.ts](/Users/casey/Projects/cash-flow-v2/cash-flow-v2/lib/supabase/server.ts)

## Runtime pattern

1. Request hits Next.js.
2. Supabase session is refreshed via proxy.
3. Server component loads current user and dashboard datasets.
4. Dashboard transforms raw rows into calculator inputs.
5. Calculator returns forecast outputs.
6. Server component renders those outputs directly into the page.
7. Client-side modal posts transaction mutations back to a server action.

## 8. Functional Gaps Between Original Vision and Current Build

The older project spec described a more ambitious mobile-first budget PWA. The current codebase only partially implements that vision.

Implemented:

- Auth-gated dashboard
- Safe-to-spend calculation
- 30-day projection list
- Category budget progress
- Add transaction modal

Not implemented in the current codebase:

- PWA manifest and install behavior
- Dedicated mobile shell or tabs
- Multiple account support
- Category management UI
- Recurring rule management UI
- Cashflow explanation per rule inside each daily row
- Spreadsheet parity features
- Budget editing workflows
- Transaction history screen
- Reporting or analytics

This matters for the next version: the business logic is real, but the current app shell is minimal and can be replaced without losing much product surface.

## 9. Agent-Only Version: What Must Survive

If the next version removes the web app and replaces it with an interactive agent, these capabilities should remain intact.

## Required capabilities

1. Read the current account balance for a user.
2. Read recurring rules.
3. Read category budgets and current-month spend.
4. Run the same 30-day forecast and safe-to-spend calculation.
5. Explain why safe-to-spend is high or low.
6. Record a new transaction.

## Strongly recommended capabilities

1. Show the lowest projected balance date.
2. Show which recurring rules materially drive the floor.
3. Summarize remaining essential budget by category.
4. Answer what-if questions such as:
- "What if I spend $65 on dinner tonight?"
- "Can I move this bill to next Friday?"
- "Why did safe to spend drop this week?"

5. Support operational edits:
- add recurring rule
- edit recurring rule
- delete recurring rule
- edit category budget
- correct or remove transaction

## Agent response contract

At minimum, an agent response should be able to return:

- `safe_to_spend`
- `lowest_projected_balance`
- `lowest_balance_date`
- `essential_budget_remaining`
- `next_30_day_projection`
- `key_drivers`
- `recommended_action` when appropriate

## 10. Agent-Only Version: What Can Be Removed

These are app-shell concerns, not core product value:

- Landing page
- Browser auth buttons
- Floating action button
- Modal UI
- Visual progress bars
- Gradient hero card
- Theme handling
- Most of the Next.js rendering layer

In the agent version, these become conversational intents instead of screens.

Examples:

- "How much is safe to spend?"
- "Log $42 at groceries."
- "Show me the next two weeks of balance risk."
- "What bills are causing the floor?"

## 11. Recommended Design for the Agent Version

The cleanest split is:

### Stable domain layer

Keep or port:

- Forecast math
- Budget protection logic
- Data access layer
- Validation rules

### Agent tools / commands

Expose functions such as:

- `get_safe_to_spend(user_id)`
- `get_cashflow_projection(user_id, days)`
- `log_transaction(user_id, amount, category_id, date?)`
- `list_budget_status(user_id)`
- `list_recurring_rules(user_id)`
- `simulate_spend(user_id, amount, category_id, date?)`

### Conversational orchestration

The agent should:

1. Detect the user intent.
2. Call the appropriate tool.
3. Return a short answer first.
4. Provide explanation on request or when risk is high.

## 12. Non-Obvious Rules the Agent Should Preserve

These are easy to lose in a rewrite:

- Essential categories reduce discretionary cash even if no future transaction is scheduled for them.
- The floor is the minimum future balance, not the ending balance after 30 days.
- Transactions count toward monthly category spend by absolute amount.
- The current app’s forecast horizon is fixed at 30 days by default.
- The current app treats recurring rule amounts as signed values:
- positive = inflow
- negative = bill or outflow

## 13. Known Risks / Cleanup Targets Before Porting

The current codebase has a few places where the agent version should tighten behavior:

1. Recurring rules appear to be queried globally rather than by user.
2. The README is still the Supabase starter template and does not describe the actual product.
3. Metadata in `app/layout.tsx` still uses starter-kit title and description.
4. Error handling is minimal.
5. The data model is inferred from code and docs rather than enforced in a typed domain package.
6. The transaction form allows positive or negative numbers without explicit user guidance.

## 14. Build Target for the Next Version

The next product should be treated as:

**A cashflow decision engine with an agent interface, not a dashboard with an optional chatbot.**

That means the primary success criteria become:

- The user can ask one question and get a reliable safe-to-spend answer quickly.
- The user can record financial events through conversation.
- The user can understand risk drivers without reading a dashboard.
- The domain logic remains deterministic and testable outside the UI.

## 15. One-Sentence Product Definition

This product is a household cashflow guardrail that combines current balance, scheduled inflows and bills, and remaining essential budgets to answer whether money is truly safe to spend right now.