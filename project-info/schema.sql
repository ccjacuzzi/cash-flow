-- Enable UUIDs
create extension if not exists "uuid-ossp";

-- 1. Users
create table profiles (
  id uuid references auth.users not null primary key,
  email text,
  role text default 'user'
);

-- 2. Accounts (Master Balance)
create table accounts (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id),
  current_balance numeric not null default 0,
  low_balance_threshold numeric not null default 0
);

-- 3. Categories (With Budget Caps)
create table categories (
  id uuid default uuid_generate_v4() primary key,
  name text not null,
  monthly_budget numeric default 0, -- e.g., 500.00
  is_essential boolean default false, -- True for Groceries/Gas
  icon text, 
  color text
);

-- Seed Categories
insert into categories (name, monthly_budget, is_essential, icon, color) values 
('Groceries', 500, true, 'shopping-cart', 'bg-green-500'),
('Gas', 275, true, 'fuel', 'bg-blue-500'),
('Dining', 100, false, 'utensils', 'bg-orange-500'),
('Misc', 350, false, 'box', 'bg-gray-500');

-- 4. Recurring Rules (Income + Fixed + Debt)
create table recurring_rules (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id),
  name text not null,
  amount numeric not null, 
  type text check (type in ('income', 'fixed', 'debt')) default 'fixed',
  debt_subtype text check (debt_subtype in ('tax', 'credit', 'loan')),
  debt_balance numeric,
  interest_rate numeric,
  frequency text check (frequency in ('monthly', 'bi-weekly')),
  due_day_of_month int, 
  is_last_day_of_month boolean default false,
  anchor_date date, 
  is_flexible boolean default false,
  min_day_of_month int,
  max_day_of_month int,
  created_at timestamp with time zone default now()
);

create table recurring_rule_overrides (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id),
  rule_id uuid references recurring_rules(id) not null,
  original_date date not null,
  new_date date not null,
  amount_override numeric,
  created_at timestamp with time zone default now(),
  unique (rule_id, original_date)
);

-- 5. Transactions 
create table transactions (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id),
  category_id uuid references categories(id),
  credit_rule_id uuid references recurring_rules(id),
  amount numeric not null check (amount > 0),
  type text not null check (type in ('expense', 'income')) default 'expense',
  date timestamp with time zone default now(),
  notes text
);

-- 6. AUTOMATION: Trigger to update Balance
create or replace function update_balance() returns trigger as $$
begin
  update accounts
  set current_balance = current_balance + case
    when new.type = 'income' then new.amount
    else -new.amount
  end
  where id = (select id from accounts order by id limit 1);
  return new;
end;
$$ language plpgsql;

create trigger on_transaction_insert
after insert on transactions
for each row execute function update_balance();

-- RLS (Security)
alter table transactions enable row level security;
create policy "Authenticated view all" on transactions
  for select
  using (auth.uid() is not null);
create policy "Authenticated insert audit" on transactions
  for insert
  with check (auth.uid() is not null and auth.uid() = user_id);
create policy "Authenticated update all" on transactions
  for update
  using (auth.uid() is not null)
  with check (auth.uid() is not null);
create policy "Authenticated delete all" on transactions
  for delete
  using (auth.uid() is not null);
