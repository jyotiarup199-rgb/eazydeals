create table if not exists public.store_settings (
  id smallint primary key default 1 check (id = 1),
  store_name text not null default 'FindmyGears' check (char_length(btrim(store_name)) between 1 and 120),
  logo_url text not null default '/images/findmygears-logo.png' check (
    logo_url ~* '^https://' or (left(logo_url, 1) = '/' and left(logo_url, 2) <> '//')
  ),
  support_email text,
  support_phone text,
  upi_id text,
  upi_payee_name text not null default 'FindmyGears',
  shipping_fee numeric(12,2) not null default 0 check (shipping_fee >= 0),
  free_shipping_threshold numeric(12,2) check (free_shipping_threshold is null or free_shipping_threshold >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100)
);

create table if not exists public.store_notification_settings (
  id smallint primary key default 1 check (id = 1),
  whatsapp_enabled boolean not null default false,
  whatsapp_admin_phone text check (whatsapp_admin_phone is null or whatsapp_admin_phone ~ '^[0-9]{8,15}$')
);

insert into public.store_settings (id) values (1) on conflict (id) do nothing;
insert into public.store_notification_settings (id) values (1) on conflict (id) do nothing;

alter table public.orders
  add column if not exists subtotal numeric(12,2) not null default 0,
  add column if not exists shipping_fee numeric(12,2) not null default 0,
  add column if not exists tax_amount numeric(12,2) not null default 0;

update public.orders
set subtotal = total
where subtotal = 0 and total <> 0;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'items'
      and is_nullable = 'NO'
  ) then
    alter table public.orders alter column items drop not null;
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_subtotal_nonnegative' and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_subtotal_nonnegative check (subtotal >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_shipping_fee_nonnegative' and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_shipping_fee_nonnegative check (shipping_fee >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_tax_amount_nonnegative' and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_tax_amount_nonnegative check (tax_amount >= 0);
  end if;
end $$;

alter table public.store_settings enable row level security;
alter table public.store_notification_settings enable row level security;

drop policy if exists "Public read store settings" on public.store_settings;
create policy "Public read store settings" on public.store_settings
for select to anon, authenticated using (true);
drop policy if exists "Admin manage store settings" on public.store_settings;
create policy "Admin manage store settings" on public.store_settings
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manage store notification settings" on public.store_notification_settings;
create policy "Admin manage store notification settings" on public.store_notification_settings
for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.store_settings to anon, authenticated;
grant insert, update, delete on public.store_settings to authenticated;
grant select, insert, update, delete on public.store_notification_settings to authenticated;

create or replace view public.store_whatsapp_status as
select id, whatsapp_enabled
from public.store_notification_settings;
grant select on public.store_whatsapp_status to anon, authenticated;

create or replace function public.submit_order(
  p_payment_reference text,
  p_address text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_item jsonb;
  v_product_id bigint;
  v_product_id_text text;
  v_quantity_text text;
  v_quantity integer;
  v_price numeric(12,2);
  v_stock integer;
  v_subtotal numeric(12,2) := 0;
  v_shipping_fee numeric(12,2);
  v_free_shipping_threshold numeric(12,2);
  v_tax_rate numeric(5,2);
  v_tax_amount numeric(12,2);
  v_total numeric(12,2);
  v_order_id bigint;
  v_order_number text := 'ORD-' || upper(gen_random_uuid()::text);
begin
  if v_user_id is null then
    raise exception 'Sign in is required to place an order.';
  end if;
  if p_payment_reference is null or char_length(btrim(p_payment_reference)) not between 4 and 120 then
    raise exception 'Enter a valid payment reference.';
  end if;
  if p_address is null or char_length(btrim(p_address)) not between 8 and 500 then
    raise exception 'Enter a complete delivery address.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'An order must contain a JSON array of items.';
  end if;
  if jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'An order must contain between 1 and 50 items.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) as rows(item)
    group by item ->> 'product_id'
    having count(*) > 1
  ) then
    raise exception 'Each product may only appear once in the order.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) order by value ->> 'product_id'
  loop
    v_product_id_text := v_item ->> 'product_id';
    v_quantity_text := v_item ->> 'quantity';
    if v_product_id_text !~ '^[1-9][0-9]{0,18}$' or v_quantity_text !~ '^[0-9]{1,3}$' then
      raise exception 'Order items contain an invalid product or quantity.';
    end if;
    v_product_id := v_product_id_text::bigint;
    v_quantity := v_quantity_text::integer;
    if v_quantity < 1 or v_quantity > 100 then
      raise exception 'Each product quantity must be between 1 and 100.';
    end if;

    select price, stock into v_price, v_stock
    from public.products
    where id = v_product_id
    for update;
    if not found then
      raise exception 'A product in your cart is no longer available.';
    end if;
    if v_price <= 0 then
      raise exception 'A product in your cart has an invalid price.';
    end if;
    if v_stock < v_quantity then
      raise exception 'There is not enough stock for a product in your cart.';
    end if;
    v_subtotal := v_subtotal + (v_price * v_quantity);
  end loop;

  select shipping_fee, free_shipping_threshold, tax_rate
  into v_shipping_fee, v_free_shipping_threshold, v_tax_rate
  from public.store_settings
  where id = 1;
  v_shipping_fee := coalesce(v_shipping_fee, 0);
  v_tax_rate := coalesce(v_tax_rate, 0);
  if v_free_shipping_threshold is not null and v_subtotal >= v_free_shipping_threshold then
    v_shipping_fee := 0;
  end if;
  v_tax_amount := round(v_subtotal * v_tax_rate / 100, 2);
  v_total := v_subtotal + v_shipping_fee + v_tax_amount;

  insert into public.orders (
    order_number, user_id, status, payment_method, payment_reference, address,
    subtotal, shipping_fee, tax_amount, total
  )
  values (
    v_order_number, v_user_id, 'Payment Submitted', 'UPI', btrim(p_payment_reference), btrim(p_address),
    v_subtotal, v_shipping_fee, v_tax_amount, v_total
  )
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) order by value ->> 'product_id'
  loop
    v_product_id := (v_item ->> 'product_id')::bigint;
    v_quantity := (v_item ->> 'quantity')::integer;
    update public.products set stock = stock - v_quantity where id = v_product_id;
    insert into public.order_items (order_id, product_id, name, quantity, price, image)
    select v_order_id, id, name, v_quantity, price, image
    from public.products
    where id = v_product_id;
  end loop;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping_fee,
    'tax_amount', v_tax_amount,
    'total', v_total
  );
end;
$$;

revoke all on function public.submit_order(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_order(text, text, jsonb) to authenticated;
revoke insert on public.orders from public, anon, authenticated;
revoke insert on public.order_items from public, anon, authenticated;

create or replace function public.restore_stock_for_cancelled_order()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.status is distinct from new.status and new.status = 'Cancelled' then
    update public.products as product
    set stock = product.stock + item.quantity
    from public.order_items as item
    where item.order_id = old.id
      and item.product_id = product.id;
  end if;
  return new;
end;
$$;

drop trigger if exists restore_stock_for_cancelled_order on public.orders;
create trigger restore_stock_for_cancelled_order
after update of status on public.orders
for each row
when (old.status is distinct from new.status and new.status = 'Cancelled')
execute function public.restore_stock_for_cancelled_order();
