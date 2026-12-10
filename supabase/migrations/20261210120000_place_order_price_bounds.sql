-- ============================================================
-- Restore the order price bounds in place_order.
--
-- 20260523120000_market_orders_price_bounds.sql was merged but never
-- applied to production, and 20261031120000_external_members.sql later
-- rebuilt place_order from the live definition, deliberately without
-- them. Until now only the OrderTicket enforced the bounds, in the
-- browser, so a signed-in holder (external members included) could
-- send any price straight to the RPC.
--
-- This file is the LIVE production body (dumped 2026-12-10,
-- md5(prosrc) = 2033d03c32a610a772f62a6a2248a674) plus inserted lines
-- only. No live line is changed or removed. It is NOT the 2026-05-23
-- file pasted back: that one predates the external-member cap.
--
-- Restored, same rules as 2026-05-23 and as components/market/OrderTicket.tsx:
--   * SELL <= round(1.5 x Fonddan alış, 2). An upper sanity cap, so a
--     sell offer cannot be listed at an absurd price. (The Satış floor
--     for sells was already live.)
--   * BUY  >= Satış. The Fund itself bids that price, without limit, so
--     a lower buy can never fill.
--   Still no upper cap on buys: bidding above the Fund offer is
--   legitimate once the Fund's sell capacity is used up.
--
-- One addition beyond the 2026-05-23 rules: NaN and Infinity are
-- refused. They sort above every number in Postgres, so the existing
-- "must be positive" checks let them through (PostgREST accepts
-- "NaN" for a numeric argument). A NaN-priced buy would rest in the
-- book and match every later seller at a NaN price. The guard is
-- written as an upper bound of 1e12, far beyond any real price or
-- unit count, so it needs no special literals.
--
-- The two new price messages are Azerbaijani and mirror the
-- OrderTicket hints, because the ticket shows the RPC's message as is.
--
-- create or replace keeps the existing grants (authenticated only).
-- ============================================================
create or replace function public.place_order(p_side text, p_units numeric, p_price numeric)
returns json
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid          uuid := auth.uid();
  v_holder       text;
  v_principal    text;
  v_unit_price   numeric;
  v_commission   numeric;
  v_satis        numeric;
  v_alis         numeric;
  v_max_sell     numeric;
  v_order_id     uuid;
  v_remaining    numeric;
  v_avail        numeric;
  v_fill         numeric;
  v_cap          numeric;
  v_ext_cap      numeric;
  v_ext_pct      numeric;
  v_is_principal boolean;
  v_fills        jsonb := '[]'::jsonb;
  r              record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  v_holder := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    auth.jwt() -> 'user_metadata' ->> 'display_name');
  if v_holder is null or btrim(v_holder) = '' then raise exception 'no holder name on account'; end if;
  if p_side not in ('buy','sell') then raise exception 'invalid side'; end if;
  if p_units is null or p_units <= 0 then raise exception 'units must be positive'; end if;
  if p_price is null or p_price <= 0 then raise exception 'price must be positive'; end if;
  -- NaN and Infinity sort above every number, so the two checks above
  -- let them through. No real order comes near 1e12.
  if p_units >= 1e12 or p_price >= 1e12 then
    raise exception 'Pay sayı və qiymət düzgün daxil edilməlidir.';
  end if;

  select principal_name, unit_price, commission, external_cap_pct
    into v_principal, v_unit_price, v_commission, v_ext_pct
  from public.fund_config where id = 1;
  if v_unit_price is null or v_unit_price <= 0 then
    raise exception 'fund not configured yet (admin sync required)';
  end if;
  v_satis := round(v_unit_price * (1 - v_commission), 4);
  v_alis  := round(v_unit_price * (1 + v_commission), 4);
  v_max_sell := round(v_alis * 1.5, 2);
  v_is_principal := public.norm(v_holder) = public.norm(v_principal);

  if p_side = 'sell' then
    if p_price < v_satis then
      raise exception 'sell price %.4f is below the Satış floor %.4f', p_price, v_satis;
    end if;
    -- Upper sanity cap: 1.5x the Fund offer.
    if p_price > v_max_sell then
      raise exception 'Satış qiyməti ən çox % ola bilər (Fonddan alış qiymətinin 1.5 misli).', v_max_sell;
    end if;
    v_avail := public.available_to_sell(v_holder);
    if p_units > v_avail then
      raise exception 'insufficient sellable units: requested %, available %', p_units, v_avail;
    end if;
  else
    -- A buy below the Fund buyback can never fill.
    if p_price < v_satis then
      raise exception 'Alış qiyməti ən az % olmalıdır — Fond payları bu qiymətə geri alır.', v_satis;
    end if;
    v_ext_cap := public.my_external_buy_capacity();
    if v_ext_cap is not null and p_units > v_ext_cap then
      raise exception '%', format(
        'Kənar üzvlərin ümumi limiti: payların %s%%-i (hamısı birlikdə). Hazırda ala biləcəyiniz maksimum: %s pay',
        round(v_ext_pct * 100, 2), round(v_ext_cap, 6));
    end if;
  end if;

  insert into public.orders (user_id, holder_name, side, units, remaining_units, price, status)
  values (v_uid, v_holder, p_side, p_units, p_units, p_price, 'open')
  returning id into v_order_id;
  v_remaining := p_units;

  if p_side = 'sell' then
    for r in
      select * from public.orders
      where side='buy' and status in ('open','partial') and remaining_units > 0
        and hidden = false
        and price >= p_price and user_id <> v_uid
      order by price desc, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_fill := least(v_remaining, r.remaining_units);
      insert into public.trades(buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
        buyer_name, seller_name, units, price, counterparty_kind, status)
      values (r.id, v_order_id, r.user_id, v_uid, r.holder_name, v_holder, v_fill, r.price, 'p2p', 'pending');
      update public.orders set remaining_units = remaining_units - v_fill,
        status = case when remaining_units - v_fill <= 0 then 'filled' else 'partial' end
      where id = r.id;
      v_remaining := v_remaining - v_fill;
      v_fills := v_fills || jsonb_build_object('kind','p2p','units',v_fill,'price',r.price,'counterparty',r.holder_name);
    end loop;

    if v_remaining > 0 and p_price <= v_satis and not v_is_principal then
      insert into public.trades(buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
        buyer_name, seller_name, units, price, counterparty_kind, status)
      values (null, v_order_id, null, v_uid, v_principal, v_holder, v_remaining, v_satis, 'fund_buy', 'pending');
      v_fills := v_fills || jsonb_build_object('kind','fund_buy','units',v_remaining,'price',v_satis,'counterparty',v_principal);
      v_remaining := 0;
    end if;

  else
    for r in
      select * from public.orders
      where side='sell' and status in ('open','partial') and remaining_units > 0
        and hidden = false
        and price <= p_price and user_id <> v_uid
      order by price asc, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_fill := least(v_remaining, r.remaining_units);
      insert into public.trades(buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
        buyer_name, seller_name, units, price, counterparty_kind, status)
      values (v_order_id, r.id, v_uid, r.user_id, v_holder, r.holder_name, v_fill, r.price, 'p2p', 'pending');
      update public.orders set remaining_units = remaining_units - v_fill,
        status = case when remaining_units - v_fill <= 0 then 'filled' else 'partial' end
      where id = r.id;
      v_remaining := v_remaining - v_fill;
      v_fills := v_fills || jsonb_build_object('kind','p2p','units',v_fill,'price',r.price,'counterparty',r.holder_name);
    end loop;

    if v_remaining > 0 and p_price >= v_alis and not v_is_principal then
      v_cap := public.fund_sell_capacity();
      if v_cap > 0 then
        v_fill := least(v_remaining, v_cap);
        insert into public.trades(buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
          buyer_name, seller_name, units, price, counterparty_kind, status)
        values (v_order_id, null, v_uid, null, v_holder, v_principal, v_fill, v_alis, 'fund_sell', 'pending');
        v_fills := v_fills || jsonb_build_object('kind','fund_sell','units',v_fill,'price',v_alis,'counterparty',v_principal);
        v_remaining := v_remaining - v_fill;
      end if;
    end if;
  end if;

  update public.orders set remaining_units = v_remaining,
    status = case when v_remaining <= 0 then 'filled'
                  when v_remaining < units then 'partial'
                  else 'open' end
  where id = v_order_id;

  return json_build_object('order_id', v_order_id, 'remaining', v_remaining,
    'fills', v_fills, 'satis', v_satis, 'alis', v_alis);
end; $$;
