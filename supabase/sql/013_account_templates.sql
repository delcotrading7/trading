-- 013 · Plantillas de cuenta (Cuentas de Fondeo)
-- Guarda las plantillas del usuario en user_settings.account_templates (jsonb { v, items: [...] }),
-- para verlas en todas las computadoras. La plantilla "Top One · Ignite 100K" viene precargada en
-- el código: solo se guarda acá si la editás ("Actualizar la plantilla").
-- No toca cuentas ni días. Se puede correr más de una vez.

alter table public.user_settings add column if not exists account_templates jsonb;

alter table public.user_settings drop constraint if exists user_settings_account_templates_valid;
alter table public.user_settings add constraint user_settings_account_templates_valid
  check (account_templates is null or (jsonb_typeof(account_templates) = 'object'
         and jsonb_typeof(account_templates->'items') = 'array'));

-- La política de siempre: cada usuario ve y cambia solo su fila
alter table public.user_settings enable row level security;
drop policy if exists "owners manage their settings" on public.user_settings;
create policy "owners manage their settings"
  on public.user_settings
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

notify pgrst, 'reload schema';

-- Verificación: tiene que aparecer la columna account_templates (jsonb)
select column_name, data_type
  from information_schema.columns
 where table_schema = 'public' and table_name = 'user_settings' and column_name = 'account_templates';
