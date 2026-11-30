-- ════════════════════════════════════════════════════════════════
-- Trading Journal — Setups (qué setup fue cada día TP / SL / SP / BE)
-- ════════════════════════════════════════════════════════════════
-- Cómo usar: Supabase → SQL Editor → New query → pegar todo → Run.
-- Seguro de correr más de una vez.
--
-- Qué hace:
--   practica_days.setup_id → id del setup del día (ej. "setup_1_alcista");
--                            vacío = "Sin setup"
--   fondeo_days.setup_id   → lo mismo para Real
--   user_settings.setups   → la lista editable de setups (la arma la app
--                            desde "Configurar Journal → Setups"):
--     { "v": 1, "items": [ { "id": "setup_1_alcista", "name": "Setup 1 Alcista",
--                            "desc": "Continúa una tendencia", "abbr": "S1 A" }, ... ] }
--   Se guardan ids (no nombres): renombrar un setup lo actualiza en todos
--   los días y en la estadística. No se copia ningún dato existente: los
--   días viejos quedan "Sin setup".
--
-- Row Level Security: no se crean tablas nuevas. Las columnas nuevas
-- quedan cubiertas por las políticas de dueño que ya tienen las tres
-- tablas (cada usuario solo ve y edita sus filas). Se reafirma RLS y la
-- política de dueño de user_settings (la misma de 004/008/010). Al final
-- se listan las políticas de las tres tablas para comprobar que todas
-- son de dueño (auth.uid() = user_id).
-- ════════════════════════════════════════════════════════════════

-- 1) Columnas nuevas
alter table public.practica_days add column if not exists setup_id text;
alter table public.fondeo_days   add column if not exists setup_id text;
alter table public.user_settings add column if not exists setups   jsonb;

-- 2) Reglas: id corto y no vacío; la lista es un objeto con un arreglo "items"
alter table public.practica_days drop constraint if exists practica_days_setup_id_len;
alter table public.practica_days add constraint practica_days_setup_id_len
  check (setup_id is null or char_length(setup_id) between 1 and 64);
alter table public.fondeo_days drop constraint if exists fondeo_days_setup_id_len;
alter table public.fondeo_days add constraint fondeo_days_setup_id_len
  check (setup_id is null or char_length(setup_id) between 1 and 64);
alter table public.user_settings drop constraint if exists user_settings_setups_valid;
alter table public.user_settings add constraint user_settings_setups_valid
  check (setups is null or (jsonb_typeof(setups) = 'object' and jsonb_typeof(setups->'items') = 'array'));

-- 3) RLS de dueño (ya existente; se reafirma)
alter table public.practica_days enable row level security;
alter table public.fondeo_days   enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "owners manage their settings" on public.user_settings;
create policy "owners manage their settings"
  on public.user_settings
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Que la API (PostgREST) vea las columnas nuevas enseguida
notify pgrst, 'reload schema';

-- 4) Comprobación: columnas nuevas y políticas de las tres tablas.
--    Todas las políticas deberían decir auth.uid() = user_id.
select table_name, column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and column_name in ('setup_id', 'setups');

select tablename, policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'public'
   and tablename in ('practica_days', 'fondeo_days', 'user_settings')
 order by tablename, policyname;
