-- Preserve guest checkout through service-role RPCs. Public clients never read or
-- write either booking table, and a payment can only settle its linked booking.
drop policy if exists "Anyone can insert registrations" on public.event_registrations;
drop policy if exists "Anyone can read registrations" on public.event_registrations;
drop policy if exists "Anyone can update registrations" on public.event_registrations;
drop policy if exists "Allow public insert for registrations" on public.registrations;
drop policy if exists public_read_registrations on public.registrations;
drop policy if exists public_registration_insert on public.registrations;
drop policy if exists admin_full_access_registrations on public.registrations;
drop policy if exists "Admins can manage registrations" on public.registrations;
drop policy if exists "Authenticated users can view payments" on public.payments;
drop policy if exists "Allow authenticated read" on public.team_registrations;

revoke all on public.registrations, public.event_registrations, public.payments from public, anon, authenticated;
grant select, delete on public.registrations to authenticated;
grant select on public.event_registrations, public.payments to authenticated;
revoke select on public.team_registrations from public, anon;
grant select on public.team_registrations to authenticated;

create policy "Booking admins read bookings" on public.registrations for select to authenticated using (
    lower((select auth.jwt()) ->> 'email') in ('mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com')
);
create policy "Booking admins delete bookings" on public.registrations for delete to authenticated using (
    lower((select auth.jwt()) ->> 'email') in ('mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com')
);
create policy "Booking admins read event submissions" on public.event_registrations for select to authenticated using (
    lower((select auth.jwt()) ->> 'email') in ('mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com')
);
create policy "Booking admins read payments" on public.payments for select to authenticated using (
    lower((select auth.jwt()) ->> 'email') in ('mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com')
);
create policy "Booking admins read team submissions" on public.team_registrations for select to authenticated using (
    lower((select auth.jwt()) ->> 'email') in ('mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com')
);

-- Checkout trusts this price table, so only admins may write it.
drop policy if exists "Authenticated users can delete ticket tiers" on public.ticket_tiers;
drop policy if exists "Authenticated users can insert ticket tiers" on public.ticket_tiers;
drop policy if exists "Authenticated users can update ticket tiers" on public.ticket_tiers;
revoke insert, update, delete on public.ticket_tiers from public, anon;
create policy "Booking admins manage prices" on public.ticket_tiers for all to authenticated using (
    lower((select auth.jwt()) ->> 'email') in ('mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com')
) with check (
    lower((select auth.jwt()) ->> 'email') in ('mariame@ryamchouu.com', 'tunde@ryamchouu.com', 'gamesandconnectgh@gmail.com')
);

alter table public.event_registrations
    add column checkout_token_hash text unique,
    add column checkout_booking_id bigint unique references public.registrations(id) on delete set null;

alter table public.payments
    add column checkout_attendee_id bigint unique references public.event_registrations(id) on delete set null,
    add column checkout_callback_hash text unique,
    add column checkout_early_reference text,
    add column checkout_early_status text;

create function public.create_guest_checkout(
    p_token_hash text, p_callback_hash text, p_event_id bigint, p_tier_id bigint,
    p_name text, p_email text, p_phone text, p_quantity integer, p_mode text,
    p_expected_pesewas bigint, p_part_pesewas bigint, p_network text, p_partner text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    event_record public.events%rowtype;
    attendee public.event_registrations%rowtype;
    tier_price numeric;
    selected_tier_id bigint;
    legacy_price text;
    total_pesewas bigint;
    charge_pesewas bigint := 0;
    booking_id bigint;
    payment_id bigint;
begin
    -- Serialize submissions with the same browser-generated checkout token.
    perform pg_advisory_xact_lock(hashtextextended(p_token_hash, 0));
    select * into attendee from public.event_registrations where checkout_token_hash = p_token_hash;
    if found then
        return jsonb_build_object('created', false, 'attendee_id', attendee.id);
    end if;

    if p_quantity is null or p_quantity not between 1 and 10
        or p_mode is null or p_mode not in ('full', 'part', 'later') then
        raise exception using errcode = '22023', message = 'Invalid ticket selection.';
    end if;
    select * into event_record from public.events where id = p_event_id;
    if not found or event_record.date < (now() at time zone 'Africa/Accra')::date then
        raise exception using errcode = '22023', message = 'This event is unavailable.';
    end if;
    select price, id into tier_price, selected_tier_id
    from public.ticket_tiers
    where event_id = p_event_id and (p_tier_id is null or id = p_tier_id)
    order by sort_order nulls last, id limit 1;
    if not found then
        if p_tier_id is not null or exists (select 1 from public.ticket_tiers where event_id = p_event_id) then
            raise exception using errcode = '22023', message = 'This ticket tier is unavailable.';
        end if;
        legacy_price := trim(coalesce(event_record.price, ''));
        if lower(legacy_price) in ('', 'free') then
            tier_price := 0;
        else
            legacy_price := regexp_replace(legacy_price, '[^0-9.,]', '', 'g');
            legacy_price := replace(legacy_price, ',', '');
            if legacy_price !~ '^[0-9]+([.][0-9]{1,2})?$' then
                raise exception using errcode = '22023', message = 'This ticket price is unavailable.';
            end if;
            tier_price := legacy_price::numeric;
        end if;
    end if;

    if tier_price < 0 or tier_price > 1000000 or tier_price * 100 <> trunc(tier_price * 100) then
        raise exception using errcode = '22023', message = 'This ticket price is unavailable.';
    end if;
    total_pesewas := (tier_price * 100)::bigint * p_quantity;
    if total_pesewas is distinct from p_expected_pesewas then
        raise exception using errcode = '22023', message = 'The ticket price has changed. Reload prices and try again.';
    end if;
    if total_pesewas > 0 and (char_length(p_name) < 3 or p_phone !~ '^\+233[0-9]{9}$') then
        raise exception using errcode = '22023', message = 'Enter your full name and a Ghana phone number.';
    end if;
    if total_pesewas > 0 and p_mode <> 'later' then
        charge_pesewas := case when p_mode = 'full' then total_pesewas else p_part_pesewas end;
        if charge_pesewas is null or charge_pesewas not between 1 and total_pesewas then
            raise exception using errcode = '22023', message = 'Choose an amount up to the booking total.';
        end if;
        if p_network is null or p_partner is null then
            raise exception using errcode = '22023', message = 'Mobile Money is temporarily unavailable.';
        end if;
    end if;

    if total_pesewas > 0 then
        insert into public.registrations (event_id, ticket_tier_id, full_name, email, phone_number,
            number_of_participants, location, total_amount, amount_paid, payment_status)
        values (p_event_id, selected_tier_id, p_name, p_email, p_phone, p_quantity,
            'Accra', total_pesewas / 100.0, 0, 'pending') returning id into booking_id;
    end if;
    insert into public.event_registrations (event_id, full_name, email, phone, ticket_count,
        status, total_amount, amount_paid, checkout_token_hash, checkout_booking_id)
    values (p_event_id, p_name, p_email, p_phone, p_quantity,
        case when total_pesewas = 0 then 'confirmed' else 'pending' end,
        total_pesewas / 100.0, 0, p_token_hash, booking_id)
    returning * into attendee;

    if charge_pesewas > 0 then
        insert into public.payments (event_id, registration_id, transaction_id, partner_code, dest_bank,
            account_number, account_name, amount, status, checkout_attendee_id, checkout_callback_hash)
        values (p_event_id, booking_id, 'checkout-' || gen_random_uuid(), p_partner, p_network,
            trim(leading '+' from p_phone), p_name, charge_pesewas / 100.0, 'processing',
            attendee.id, p_callback_hash) returning id into payment_id;
    end if;

    return jsonb_build_object('created', true, 'attendee_id', attendee.id, 'payment_id', payment_id,
        'title', event_record.title, 'amount', charge_pesewas / 100.0);
end;
$$;

create function public.record_guest_dcm_payment(
    p_callback_hash text, p_action text, p_reference text, p_status text, p_amount numeric
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    payment public.payments%rowtype;
    booking public.registrations%rowtype;
    paid numeric;
    fully_paid boolean;
begin
    select * into payment from public.payments where checkout_callback_hash = p_callback_hash for update;
    if not found then return jsonb_build_object('outcome', 'unknown'); end if;
    if payment.status in ('completed', 'failed', 'cancelled') then
        return jsonb_build_object('outcome', 'final');
    end if;

    if p_action = 'reject' then
        if payment.status = 'processing' and payment.checkout_early_reference is null then
            update public.payments set status = 'failed', updated_at = now() where id = payment.id;
        end if;
        return jsonb_build_object('outcome', 'recorded');
    end if;

    if p_action = 'bind' then
        if payment.status <> 'processing' then return jsonb_build_object('outcome', 'final'); end if;
        update public.payments set transaction_id = p_reference, status = 'pending', updated_at = now(),
            checkout_early_reference = null, checkout_early_status = null where id = payment.id;
        if payment.checkout_early_reference is distinct from p_reference then
            return jsonb_build_object('outcome', 'recorded');
        end if;
        p_status := payment.checkout_early_status;
    elsif p_action = 'callback' then
        if p_amount is not null and p_amount <> payment.amount then
            return jsonb_build_object('outcome', 'mismatch');
        end if;
        if payment.status = 'processing' then
            if payment.checkout_early_reference is null then
                update public.payments set checkout_early_reference = p_reference,
                    checkout_early_status = p_status, updated_at = now() where id = payment.id;
            elsif payment.checkout_early_reference <> p_reference then
                return jsonb_build_object('outcome', 'mismatch');
            end if;
            return jsonb_build_object('outcome', 'recorded');
        end if;
        if payment.transaction_id is distinct from p_reference then
            return jsonb_build_object('outcome', 'mismatch');
        end if;
    else
        raise exception 'Unsupported payment action';
    end if;

    if p_status = 'failed' then
        update public.payments set status = 'failed', updated_at = now() where id = payment.id;
        return jsonb_build_object('outcome', 'recorded');
    end if;
    if p_status is distinct from 'completed' then return jsonb_build_object('outcome', 'recorded'); end if;

    select * into booking from public.registrations where id = payment.registration_id for update;
    if not found or payment.checkout_attendee_id is null then
        raise exception 'Payment has no linked booking';
    end if;
    paid := coalesce(booking.amount_paid, 0) + payment.amount;
    if paid > booking.total_amount then raise exception 'Payment exceeds booking total'; end if;
    fully_paid := paid = booking.total_amount;
    update public.payments set status = 'completed', updated_at = now(), completed_at = now() where id = payment.id;
    update public.registrations set amount_paid = paid,
        payment_status = case when fully_paid then 'paid' else 'partial' end where id = booking.id;
    update public.event_registrations set amount_paid = paid, updated_at = now(),
        status = case when fully_paid then 'confirmed' else 'pending' end
        where id = payment.checkout_attendee_id;
    return jsonb_build_object('outcome', 'settled', 'attendee_id', payment.checkout_attendee_id,
        'reference', p_reference, 'fully_paid', fully_paid);
end;
$$;

revoke all on function public.create_guest_checkout(text,text,bigint,bigint,text,text,text,integer,text,bigint,bigint,text,text)
    from public, anon, authenticated;
revoke all on function public.record_guest_dcm_payment(text,text,text,text,numeric) from public, anon, authenticated;
grant execute on function public.create_guest_checkout(text,text,bigint,bigint,text,text,text,integer,text,bigint,bigint,text,text)
    to service_role;
grant execute on function public.record_guest_dcm_payment(text,text,text,text,numeric) to service_role;
