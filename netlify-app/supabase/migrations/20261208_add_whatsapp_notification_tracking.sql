alter table public.orders
  add column if not exists whatsapp_notification_status text not null default 'pending';
alter table public.orders
  add column if not exists whatsapp_notified_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_whatsapp_notification_status_check'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_whatsapp_notification_status_check
      check (whatsapp_notification_status in ('pending', 'sending', 'sent', 'failed'));
  end if;
end $$;

notify pgrst, 'reload schema';
