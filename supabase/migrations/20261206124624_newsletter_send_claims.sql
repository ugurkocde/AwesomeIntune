-- Keep claims independent of subscriber rows so an unsubscribe and later
-- signup cannot cause the same campaign or issue to be sent again.
create table public.newsletter_send_claims (
  delivery_id text not null,
  recipient_key text not null,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (delivery_id, recipient_key)
);

alter table public.newsletter_send_claims enable row level security;
revoke all on public.newsletter_send_claims from public, anon, authenticated;
grant select, insert, update, delete on public.newsletter_send_claims to service_role;

create function public.claim_newsletter_send(p_delivery_id text, p_recipient_key text, p_subscriber_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  insert into public.newsletter_send_claims (delivery_id, recipient_key)
  select p_delivery_id, p_recipient_key
  from public.subscribers as subscriber
  where subscriber.id = p_subscriber_id
    and subscriber.confirmed
    and case when p_delivery_id = 'campaign:newsletter-launch'
      then subscriber.newsletter_launch_eligible and subscriber.tool_alerts and not subscriber.newsletter
      else p_delivery_id like 'newsletter:%' and subscriber.newsletter
    end
    and not exists (
      select 1 from public.notification_deliveries
      where tool_id = p_delivery_id and subscriber_id = p_subscriber_id
    )
  on conflict do nothing;

  return found;
end;
$$;

create function public.record_newsletter_send(p_delivery_id text, p_recipient_key text, p_subscriber_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.newsletter_send_claims
  set sent_at = now()
  where delivery_id = p_delivery_id and recipient_key = p_recipient_key;

  insert into public.notification_deliveries (tool_id, subscriber_id)
  select p_delivery_id, id from public.subscribers where id = p_subscriber_id for key share
  on conflict do nothing;
end;
$$;

revoke all on function public.claim_newsletter_send(text, text, uuid),
  public.record_newsletter_send(text, text, uuid) from public, anon, authenticated;
grant execute on function public.claim_newsletter_send(text, text, uuid),
  public.record_newsletter_send(text, text, uuid) to service_role;
