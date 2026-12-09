alter table public.orders add column if not exists order_number text;

update public.orders
set order_number = 'ORD-' || id::text
where order_number is null or btrim(order_number) = '';

create unique index if not exists orders_order_number_unique_idx
  on public.orders (order_number);

alter table public.orders alter column order_number set not null;

notify pgrst, 'reload schema';
