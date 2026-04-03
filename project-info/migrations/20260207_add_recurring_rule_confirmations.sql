-- Adds per-occurrence confirmations for recurring rules
create table if not exists recurring_rule_confirmations (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id),
  rule_id uuid references recurring_rules(id) not null,
  occurrence_date date not null,
  confirmed_at timestamp with time zone default now(),
  unique (rule_id, occurrence_date)
);

create index if not exists recurring_rule_confirmations_rule_date_idx
  on recurring_rule_confirmations (rule_id, occurrence_date);

create index if not exists recurring_rule_confirmations_occurrence_date_idx
  on recurring_rule_confirmations (occurrence_date);

-- Optional RLS (comment out if you want shared data across all users like other tables)
-- alter table recurring_rule_confirmations enable row level security;
-- create policy "Authenticated view all" on recurring_rule_confirmations
--   for select
--   using (auth.uid() is not null);
-- create policy "Authenticated insert audit" on recurring_rule_confirmations
--   for insert
--   with check (auth.uid() is not null and auth.uid() = user_id);
-- create policy "Authenticated update all" on recurring_rule_confirmations
--   for update
--   using (auth.uid() is not null)
--   with check (auth.uid() is not null);
-- create policy "Authenticated delete all" on recurring_rule_confirmations
--   for delete
--   using (auth.uid() is not null);
