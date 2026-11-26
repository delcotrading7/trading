-- ════════════════════════════════════════════════════════════════
-- Trading Journal — Estadística de referencia (tarjeta "Estadística del mes")
-- ════════════════════════════════════════════════════════════════
-- Cómo usar: Supabase → SQL Editor → New query → pegar todo → Run.
-- Seguro de correr más de una vez.
--
-- Qué hace:
--   Agrega a user_settings (una fila por usuario) la columna stat_ref,
--   donde se guarda lo que se configura en "Configurar Journal →
--   Estadística de referencia":
--     { "tp": 65, "sl": 27, "be": 5, "sp": 3,        -- % por trade (suman 100)
--       "minTrades": 8, "execGood": 80, "execRegular": 60,
--       "pNormal": 0.25, "pAtypical": 0.05 }
--   La app valida que los cuatro porcentajes sumen 100 antes de guardar;
--   la base además exige que sea un objeto JSON y que sumen 100.
--
--   Row Level Security: la de user_settings (solo el dueño ve y edita su
--   fila). Se vuelve a aplicar acá para que quede igual que en 004/008.
--
-- No toca practica_days, fondeo_days, las razones de SL ni las fotos.
-- ════════════════════════════════════════════════════════════════

alter table public.user_settings add column if not exists stat_ref jsonb;

alter table public.user_settings drop constraint if exists user_settings_stat_ref_valid;
alter table public.user_settings add constraint user_settings_stat_ref_valid
  check (
    stat_ref is null or (
      jsonb_typeof(stat_ref) = 'object'
      and jsonb_typeof(stat_ref->'tp') = 'number' and jsonb_typeof(stat_ref->'sl') = 'number'
      and jsonb_typeof(stat_ref->'be') = 'number' and jsonb_typeof(stat_ref->'sp') = 'number'
      and abs((stat_ref->>'tp')::numeric + (stat_ref->>'sl')::numeric
            + (stat_ref->>'be')::numeric + (stat_ref->>'sp')::numeric - 100) < 0.000001
    )
  );

alter table public.user_settings enable row level security;

drop policy if exists "owners manage their settings" on public.user_settings;
create policy "owners manage their settings"
  on public.user_settings
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

notify pgrst, 'reload schema';

-- Verificación (opcional):
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'user_settings' and column_name = 'stat_ref';
-- select policyname, cmd, qual, with_check from pg_policies where tablename = 'user_settings';
