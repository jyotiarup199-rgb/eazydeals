alter table public.banners
  drop column if exists eyebrow,
  drop column if exists title,
  drop column if exists description,
  drop column if exists button_label,
  drop column if exists tone;
