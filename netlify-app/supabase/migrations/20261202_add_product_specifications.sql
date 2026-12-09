alter table public.products
  add column if not exists specifications jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
