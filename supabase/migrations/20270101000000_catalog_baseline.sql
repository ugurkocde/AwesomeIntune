-- These features predate migration tracking. Bootstrap each missing group
-- without replacing the tables, functions or grants of a live installation.
-- The functions run as the caller, which must be the server's service_role.
do $baseline$
begin
  if to_regclass('public.tool_view_counts') is null then
    create table public.tool_view_counts (
      tool_id text primary key,
      view_count bigint not null default 0 check (view_count >= 0)
    );
    alter table public.tool_view_counts enable row level security;
    revoke all on public.tool_view_counts from public, anon, authenticated;
    grant select, insert, update, delete on public.tool_view_counts to service_role;

    create function public.increment_view_count(p_tool_id text)
    returns void language sql set search_path = '' as $$
      insert into public.tool_view_counts(tool_id, view_count) values (p_tool_id, 1)
      on conflict (tool_id) do update
        set view_count = public.tool_view_counts.view_count + 1;
    $$;
    revoke all on function public.increment_view_count(text) from public, anon, authenticated;
    grant execute on function public.increment_view_count(text) to service_role;
  end if;

  if to_regclass('public.tool_vote_counts') is null then
    create table public.tool_votes (
      tool_id text not null,
      voter_id uuid not null,
      voted_at timestamptz not null default now(),
      primary key (tool_id, voter_id)
    );
    alter table public.tool_votes enable row level security;
    create view public.tool_vote_counts with (security_invoker = true) as
      select tool_id, count(*) as vote_count from public.tool_votes group by tool_id;
    revoke all on public.tool_votes, public.tool_vote_counts from public, anon, authenticated;
    grant select, insert, delete on public.tool_votes to service_role;
    grant select on public.tool_vote_counts to service_role;

    create function public.record_vote(p_tool_id text, p_voter_id uuid)
    returns text language plpgsql set search_path = '' as $$
    begin
      insert into public.tool_votes(tool_id, voter_id) values (p_tool_id, p_voter_id)
        on conflict do nothing;
      return case when found then 'voted' else 'already_voted' end;
    end;
    $$;
    create function public.remove_vote(p_tool_id text, p_voter_id uuid)
    returns text language plpgsql set search_path = '' as $$
    begin
      delete from public.tool_votes where tool_id = p_tool_id and voter_id = p_voter_id;
      return case when found then 'removed' else 'not_voted' end;
    end;
    $$;
    revoke all on function public.record_vote(text, uuid), public.remove_vote(text, uuid)
      from public, anon, authenticated;
    grant execute on function public.record_vote(text, uuid), public.remove_vote(text, uuid)
      to service_role;
  end if;

  if to_regclass('public.tool_requests') is null then
    create table public.tool_requests (
      id uuid primary key default gen_random_uuid(),
      title text not null,
      description text not null,
      use_case text,
      category text,
      github_issue_number bigint not null unique,
      github_issue_url text not null,
      status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'closed')),
      fulfilled_tool_id text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table public.tool_request_votes (
      request_id uuid references public.tool_requests(id) on delete cascade,
      voter_id uuid not null,
      voted_at timestamptz not null default now(),
      primary key (request_id, voter_id)
    );
    alter table public.tool_requests enable row level security;
    alter table public.tool_request_votes enable row level security;
    create table public.tool_request_vote_counts (
      request_id uuid primary key references public.tool_requests(id) on delete cascade,
      vote_count bigint not null default 0 check (vote_count >= 0)
    );
    alter table public.tool_request_vote_counts enable row level security;
    revoke all on public.tool_requests, public.tool_request_votes, public.tool_request_vote_counts
      from public, anon, authenticated;
    grant select, insert, update, delete on public.tool_requests to service_role;
    grant select, insert, delete on public.tool_request_votes to service_role;
    grant select, insert, update on public.tool_request_vote_counts to service_role;

    create function public.record_request_vote(p_request_id uuid, p_voter_id uuid)
    returns text language plpgsql set search_path = '' as $$
    begin
      insert into public.tool_request_votes(request_id, voter_id) values (p_request_id, p_voter_id)
        on conflict do nothing;
      if not found then return 'already_voted'; end if;
      insert into public.tool_request_vote_counts(request_id, vote_count) values (p_request_id, 1)
        on conflict (request_id) do update
          set vote_count = public.tool_request_vote_counts.vote_count + 1;
      return 'voted';
    end;
    $$;
    create function public.remove_request_vote(p_request_id uuid, p_voter_id uuid)
    returns text language plpgsql set search_path = '' as $$
    begin
      delete from public.tool_request_votes where request_id = p_request_id and voter_id = p_voter_id;
      if not found then return 'not_voted'; end if;
      update public.tool_request_vote_counts set vote_count = vote_count - 1
        where request_id = p_request_id;
      return 'removed';
    end;
    $$;
    revoke all on function public.record_request_vote(uuid, uuid), public.remove_request_vote(uuid, uuid)
      from public, anon, authenticated;
    grant execute on function public.record_request_vote(uuid, uuid), public.remove_request_vote(uuid, uuid)
      to service_role;
  end if;

  if to_regclass('public.api_keys') is null then
    create table public.api_keys (
      id uuid primary key default gen_random_uuid(),
      key_hash text unique not null check (length(key_hash) = 64),
      key_prefix text not null,
      name text not null,
      email text not null,
      is_active boolean not null default true,
      created_at timestamptz not null default now(),
      last_used_at timestamptz,
      requests_today integer not null default 0,
      requests_total bigint not null default 0,
      rate_limit integer not null default 1000 check (rate_limit > 0)
    );
    create unique index api_keys_active_email on public.api_keys (lower(email)) where is_active;
    alter table public.api_keys enable row level security;
    revoke all on public.api_keys from public, anon, authenticated;
    grant select, insert, update, delete on public.api_keys to service_role;

    create function public.use_api_key_hash(p_key_hash text)
    returns table(is_valid boolean, error_code text, remaining_requests integer)
    language plpgsql set search_path = '' as $$
    declare
      k public.api_keys%rowtype;
      used integer;
    begin
      -- Serialize the quota check and increment for this key alone.
      select * into k from public.api_keys where key_hash = p_key_hash for update;
      if not found then
        return query select false, 'INVALID_KEY'::text, 0;
      elsif not k.is_active then
        return query select false, 'KEY_DISABLED'::text, 0;
      else
        used := case when k.last_used_at >= date_trunc('day', now(), 'UTC')
          then k.requests_today else 0 end;
        if used >= k.rate_limit then
          return query select false, 'RATE_LIMIT_EXCEEDED'::text, 0;
        else
          update public.api_keys set last_used_at = now(), requests_today = used + 1,
            requests_total = requests_total + 1 where id = k.id;
          return query select true, null::text, k.rate_limit - used - 1;
        end if;
      end if;
    end;
    $$;
    revoke all on function public.use_api_key_hash(text) from public, anon, authenticated;
    grant execute on function public.use_api_key_hash(text) to service_role;
  end if;
end;
$baseline$;

-- Legacy databases may lack the partial unique index. Serialize issuance by
-- normalized email there too, without deleting or replacing existing keys.
create or replace function public.reserve_api_key(
  p_email text, p_name text, p_key_hash text, p_key_prefix text
) returns boolean language plpgsql set search_path = '' as $$
declare
  address text := lower(btrim(p_email));
begin
  perform pg_advisory_xact_lock(hashtextextended(address, 0));
  if exists (select 1 from public.api_keys where lower(email) = address and is_active) then
    return false;
  end if;
  insert into public.api_keys(email, name, key_hash, key_prefix)
    values (address, p_name, p_key_hash, p_key_prefix);
  return true;
end;
$$;
revoke all on function public.reserve_api_key(text, text, text, text) from public, anon, authenticated;
grant execute on function public.reserve_api_key(text, text, text, text) to service_role;
