create extension if not exists pg_net;

create table private.admin_sms_config (
    singleton boolean primary key default true check (singleton),
    endpoint text not null check (endpoint ~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/admin-sms-alert$')
);

create table private.admin_sms_alerts (
    token uuid primary key default gen_random_uuid(),
    source_table text not null,
    source_id text not null,
    message text not null,
    created_at timestamptz not null default now(),
    claimed_at timestamptz,
    unique (source_table, source_id)
);

create function private.queue_admin_sms_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    endpoint_url text;
    alert_token uuid;
    alert_text text;
    event_title text;
begin
    select endpoint into endpoint_url from private.admin_sms_config;
    if endpoint_url is null then return new; end if;

    if tg_table_name = 'contact_messages' then
        alert_text := 'Games and Connect: New contact message. Open Admin > Contact Messages to read it.';
    else
        select title into event_title from public.events where id = new.event_id;
        alert_text := format(
            'Games and Connect: New booking for %s. Ref %s. See Admin > Bookings.',
            left(coalesce(nullif(event_title, ''), 'an event'), 55),
            new.id
        );
    end if;

    insert into private.admin_sms_alerts (source_table, source_id, message)
    values (tg_table_name, new.id::text, alert_text)
    on conflict (source_table, source_id) do nothing
    returning token into alert_token;

    if alert_token is not null then
        perform net.http_post(
            url := endpoint_url,
            body := jsonb_build_object('token', alert_token),
            timeout_milliseconds := 20000
        );
    end if;
    return new;
exception when others then
    -- Keep form submissions available if the notification infrastructure fails.
    raise warning 'Could not queue admin SMS for % (%)', tg_table_name, sqlstate;
    return new;
end;
$$;

revoke all on function private.queue_admin_sms_alert() from public, anon, authenticated;

create trigger admin_sms_contact_message
after insert on public.contact_messages
for each row execute function private.queue_admin_sms_alert();

create trigger admin_sms_paid_booking
after insert on public.registrations
for each row execute function private.queue_admin_sms_alert();

-- Paid bookings also write a pending event registration. Only free bookings
-- are inserted as confirmed, so the mirror record does not generate an alert.
create trigger admin_sms_free_booking
after insert on public.event_registrations
for each row when (new.status = 'confirmed')
execute function private.queue_admin_sms_alert();

create function public.claim_admin_sms_alert(alert_token uuid) returns text
language sql security definer set search_path = '' as $$
    update private.admin_sms_alerts
    set claimed_at = now()
    where token = alert_token
      and claimed_at is null
      and created_at >= now() - interval '10 minutes'
    returning message;
$$;

revoke all on function public.claim_admin_sms_alert(uuid) from public, anon, authenticated;
grant execute on function public.claim_admin_sms_alert(uuid) to service_role;
