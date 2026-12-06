-- These tables predate migration tracking. Create them before the delivery
-- tracking migration so a fresh database can replay the full history.
create table if not exists public.subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  subscribed_at timestamptz not null default now(),
  confirmed boolean not null default false,
  confirmation_token uuid not null default gen_random_uuid(),
  unsubscribe_token uuid not null default gen_random_uuid()
);

create table if not exists public.sent_notifications (
  id uuid primary key default gen_random_uuid(),
  tool_id text not null unique,
  sent_at timestamptz not null default now(),
  recipient_count integer not null
);

alter table public.subscribers enable row level security;
alter table public.sent_notifications enable row level security;

revoke all on public.subscribers, public.sent_notifications from public, anon, authenticated;
grant select, insert, update, delete on public.subscribers to service_role;
grant select, insert on public.sent_notifications to service_role;
