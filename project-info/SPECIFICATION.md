# Project Specification: Family Budget PWA

**Version:** 1.0
**Status:** Active Development
**Goal:** Replace a Google Sheet-based system with a mobile-first Web App to provide real-time "Safe to Spend" visibility for family members.

---

## 1. Mission & Problem Statement
* **The Problem:** The current budget lives in a spreadsheet. While accurate, it is passive and hard to check on the go. This leads to "blind spending," where family members don't know if a purchase today will cause a bill to bounce next week.
* **The Solution:** A mobile-first Progressive Web App (PWA) that calculates and displays a single, massive **"Safe to Spend"** number.
* **Success Metric:** Zero mental friction. A user should be able to open the app and know in <2 seconds if they can buy lunch or groceries without impacting future bills.

---

## 2. Tech Stack & Architecture
* **Frontend:** Next.js 14 (App Router)
* **Language:** TypeScript
* **Styling:** Tailwind CSS (Mobile-first design)
* **Backend / Database:** Supabase (PostgreSQL)
* **Auth:** Supabase Auth
* **Hosting:** Vercel (Frontend)
* **Deployment Target:** iOS "Add to Home Screen" (PWA)

---

## 3. Core Business Logic: "Safe to Spend"
The app does **not** simply subtract expenses from income. It uses a **Cash Flow Projection** algorithm to ensure liquidity throughout the month.

**The "Two-Step" Algorithm:**
1.  **Calculate the Cash Flow Floor:**
    * Start with `Current Bank Balance`.
    * Project the daily balance forward for 30 days.
    * *Add* future `Income` (based on recurring rules).
    * *Subtract* future `Bills` (Fixed Expenses & Debt).
    * Find the **lowest projected balance** (The "Floor").
    * *Example:* Even if the balance is $5,000 today, if a $4,800 mortgage payment hits on the 15th, the "Floor" is $200.
2.  **Protect Essential Budgets:**
    * Take the "Floor".
    * Subtract the **Remaining Monthly Budget** for "Essential" categories (e.g., Groceries, Gas).
    * *Example:* Floor is $1,000. We have $400 left in the Grocery budget.
    * **Safe to Spend = $600.** (This is "True Discretionary Cash").

**Implementation File:** `cash-flow/lib/cashflow.ts`

---

## 4. Data Model (Schema)

### `profiles`
* Links Supabase Auth users to app data.
* `id` (uuid, PK), `email`

### `accounts`
* Stores the master bank balance and low-balance threshold.
* Single shared row used by all users.
* `id`, `user_id` (optional audit), `current_balance` (numeric), `low_balance_threshold` (numeric)

### `categories`
* Defines spending buckets.
* `id`, `name` (e.g., "Groceries"), `monthly_budget` (500), `is_essential` (boolean), `icon_slug`

### `recurring_rules`
* The engine for future projections.
* `id`, `name`, `amount` (+ for income, - for bills)
* `frequency`: 'monthly' | 'bi-weekly'
* `debt_subtype`: 'tax' | 'credit' | 'loan' (when `type` is `debt`)
* `due_day_of_month` (for monthly items)
* `anchor_date` (for bi-weekly items)
* `is_last_day_of_month` (boolean)
* Flexible scheduling: `is_flexible` (boolean), `min_day_of_month`, `max_day_of_month`
* Shared across users; `user_id` is stored for audit only.

### `recurring_rule_overrides`
* One-off date shifts for a single occurrence of a recurring rule.
* `rule_id`, `original_date`, `new_date`, `amount_override`

### `transactions`
* The actual spending log.
* `id`, `amount`, `category_id`, `credit_rule_id`, `date`, `notes`
* Shared across users; `user_id` records who entered the transaction.
* **Trigger:** Inserting a row here automatically updates the shared `accounts.current_balance`.

---

## 5. UI/UX Requirements

### A. The Home Dashboard (`/`)
* **The "Big Number":** Center stage. Green if > $200, Yellow if < $200, Red if $0.
* **Low balance threshold:** Editable alongside the current balance.
* **Bill shift suggestions:** If flexible bills can be moved later to keep projected balances above the threshold, show suggested moves (e.g., "Move Apple Card to the 10th instead of the 2nd").
* **Budget Progress:** Simple progress bars for categories (Groceries, Dining).
* **FAB (Floating Action Button):** A fixed "+" button in the bottom right.
    * Must be thumb-accessible.
    * Opens the "Add Transaction" drawer.

### B. Add Transaction Flow
* **Speed is critical.**
* Input Amount -> Tap Category Icon -> Save.
* No date picker needed (defaults to `now`).

### C. Cash Flow Tab
* A list view mirroring the spreadsheet logic.
* Columns: Date | Income | Bills | **Projected Balance**
* Allows the user to see *why* the "Safe to Spend" number is low (e.g., "Oh, the Mortgage hits on Tuesday").

---

## 6. PWA & Deployment Guidelines
* **Manifest:** Must include `standalone` display mode and standard iOS icons (`public/manifest.json`).
* **Meta Tags:** `apple-mobile-web-app-capable` must be enabled.
* **Updates:** Use standard Next.js revalidation (Server Actions) to ensure data is fresh on every load.
