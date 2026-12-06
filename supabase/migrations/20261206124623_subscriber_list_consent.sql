alter table public.subscribers
  add column tool_alerts boolean not null default true,
  add column tool_alerts_unsubscribed boolean not null default false,
  add column newsletter boolean not null default false,
  add column newsletter_unsubscribed boolean not null default false,
  add column newsletter_opted_in_at timestamptz,
  add column newsletter_token uuid not null default gen_random_uuid(),
  add column newsletter_launch_eligible boolean not null default true;

-- Keep the one-time launch audience limited to the rows at cutover.
alter table public.subscribers alter column newsletter_launch_eligible set default false;

create unique index subscribers_confirmation_token_idx on public.subscribers (confirmation_token);
create unique index subscribers_newsletter_token_idx on public.subscribers (newsletter_token);
create unique index subscribers_unsubscribe_token_idx on public.subscribers (unsubscribe_token);

do $$
begin
  create unique index subscribers_email_lower_idx on public.subscribers (lower(email));
exception
  when unique_violation then
    raise exception 'Resolve duplicate subscriber email addresses before enforcing case-insensitive uniqueness.'
      using errcode = 'unique_violation';
end;
$$;

create function public.request_subscription(p_email text, p_list text)
returns uuid
language sql
set search_path = ''
as $$
  insert into public.subscribers (email, tool_alerts, newsletter)
  values (lower(btrim(p_email)), p_list = 'tools', p_list = 'newsletter')
  on conflict (lower(email)) do update set
    email = excluded.email,
    confirmation_token = coalesce(subscribers.confirmation_token, gen_random_uuid())
  returning case
    when confirmed and (
      (p_list = 'tools' and tool_alerts) or (p_list = 'newsletter' and newsletter)
    ) then null
    when p_list = 'newsletter' then newsletter_token
    else confirmation_token
  end;
$$;

create function public.confirm_subscription(p_token uuid, p_list text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if p_list = 'newsletter' then
    update public.subscribers
    set confirmed = true,
        newsletter = true,
        newsletter_unsubscribed = false,
        newsletter_opted_in_at = coalesce(newsletter_opted_in_at, now()),
        tool_alerts = coalesce(confirmed, false) and tool_alerts
    where newsletter_token = p_token;
  elsif p_list = 'tools' then
    update public.subscribers
    set confirmed = true,
        tool_alerts = true,
        tool_alerts_unsubscribed = false,
        newsletter = coalesce(confirmed, false) and newsletter
    where confirmation_token = p_token;
  else
    return false;
  end if;

  return found;
end;
$$;

create function public.unsubscribe_from_list(p_token uuid, p_list text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  subscriber public.subscribers;
begin
  select * into subscriber from public.subscribers
  where unsubscribe_token = p_token
  for update;

  if not found then
    return;
  end if;

  -- A previously applied unsubscribe leaves any newer confirmation valid.
  if (p_list = 'tools' and subscriber.tool_alerts_unsubscribed)
    or (p_list = 'newsletter' and subscriber.newsletter_unsubscribed) then
    return;
  end if;

  if p_list = 'all'
    or (p_list = 'tools' and not subscriber.newsletter)
    or (p_list = 'newsletter' and not subscriber.tool_alerts) then
    delete from public.subscribers where id = subscriber.id;
  elsif p_list = 'tools' then
    update public.subscribers
    set tool_alerts = false,
        tool_alerts_unsubscribed = true,
        confirmation_token = gen_random_uuid()
    where id = subscriber.id;
  elsif p_list = 'newsletter' then
    update public.subscribers
    set newsletter = false,
        newsletter_unsubscribed = true,
        newsletter_opted_in_at = null,
        newsletter_token = gen_random_uuid()
    where id = subscriber.id;
  end if;
end;
$$;

revoke all on function public.request_subscription(text, text),
  public.confirm_subscription(uuid, text),
  public.unsubscribe_from_list(uuid, text) from public, anon, authenticated;
grant execute on function public.request_subscription(text, text),
  public.confirm_subscription(uuid, text),
  public.unsubscribe_from_list(uuid, text) to service_role;
