-- ════════════════════════════════════════════════════════════════
-- Trading Journal — Ajustes de avisos de noticias económicas
-- ════════════════════════════════════════════════════════════════
-- Cómo usar: Supabase → SQL Editor → New query → pegar todo → Run.
-- Seguro de correr más de una vez.
--
-- Qué hace:
--   user_settings.news_settings → lo que se configura en
--   "Configurar Journal → Noticias económicas":
--     { "v": 1, "enabled": true, "low": false, "sound": false,
--       "redMin": [30, 5], "orangeMin": 10 }
--   Mientras no exista la columna, el journal guarda estos ajustes solo
--   en el dispositivo (localStorage) y los sube solo cuando exista.
--   El permiso de notificaciones del navegador y los avisos ya mostrados
--   quedan en cada dispositivo (no van a la nube).
--
-- Row Level Security: no se crean tablas nuevas. La columna queda
-- cubierta por la política de dueño de user_settings (la misma de
-- 004/008/010/011), que se reafirma acá.
-- ════════════════════════════════════════════════════════════════

alter table public.user_settings add column if not exists news_settings jsonb;

alter table public.user_settings drop constraint if exists user_settings_news_settings_valid;
alter table public.user_settings add constraint user_settings_news_settings_valid
  check (news_settings is null or jsonb_typeof(news_settings) = 'object');

alter table public.user_settings enable row level security;

drop policy if exists "owners manage their settings" on public.user_settings;
create policy "owners manage their settings"
  on public.user_settings
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Comprobación (opcional):
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'user_settings' and column_name = 'news_settings';
-- select policyname, cmd, qual, with_check from pg_policies where tablename = 'user_settings';
