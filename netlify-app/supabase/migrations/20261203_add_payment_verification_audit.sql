alter table public.orders add column if not exists payment_verified_at timestamptz;
alter table public.orders
  add column if not exists payment_verified_by uuid references auth.users(id) on delete set null;

notify pgrst, 'reload schema';
