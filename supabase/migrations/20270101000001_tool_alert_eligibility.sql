-- Tool alerts have separate consent and delivery state from the newsletter.
-- Legacy rows only have a signup date, which is the earliest possible opt-in.
alter table public.subscribers
  add column tool_alerts_opted_in_at timestamptz,
  add column tool_alerts_rejected_at timestamptz;

update public.subscribers set tool_alerts_opted_in_at = subscribed_at
where confirmed and tool_alerts;

create function public.track_tool_alert_consent()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not (new.confirmed and new.tool_alerts) then
    new.tool_alerts_opted_in_at := null;
  elsif tg_op = 'INSERT' or not (old.confirmed and old.tool_alerts) then
    new.tool_alerts_opted_in_at := now();
    new.tool_alerts_rejected_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.track_tool_alert_consent() from public, anon, authenticated;
create trigger track_tool_alert_consent
before insert or update of confirmed, tool_alerts on public.subscribers
for each row execute function public.track_tool_alert_consent();
