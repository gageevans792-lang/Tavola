-- SnapTrade secrets: RLS on with no policies, so only the service role can read them.
create table if not exists public.snaptrade_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  secret_enc text not null,
  created_at timestamptz not null default now()
);
alter table public.snaptrade_users enable row level security;

-- Read-only copy of linked accounts. Kept apart from simulated `holdings`.
create table if not exists public.snaptrade_accounts (
  user_id    uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  name       text not null,
  cash       numeric not null default 0,
  positions  jsonb not null default '[]',
  synced_at  timestamptz not null default now(),
  primary key (user_id, account_id)
);
alter table public.snaptrade_accounts enable row level security;
create policy "snaptrade_accounts: read own" on public.snaptrade_accounts
  for select using (auth.uid() = user_id);
