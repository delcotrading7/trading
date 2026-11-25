-- ════════════════════════════════════════════════════════════════
-- Trading Journal — Razones de SL (SL No estadísticos de la cuenta real)
-- ════════════════════════════════════════════════════════════════
-- Cómo usar: Supabase → SQL Editor → New query → pegar todo → Run.
-- Seguro de correr más de una vez.
--
-- Qué hace:
--   1) fondeo_days: tres columnas nuevas, opcionales
--        sl_reason        → id de la razón PRINCIPAL (ej. "fomo_tarde"); vacío = "Sin razón asignada"
--        sl_reason_extra  → ids de las razones secundarias tildadas (lista jsonb, ej. ["noticia"])
--        sl_reason_note   → "Detalle" corto opcional (hasta 500 caracteres)
--      Se guardan los ids (no los nombres) para que renombrar una razón la
--      actualice en todos los SL que la usan.
--   2) user_settings: columna nueva "sl_reasons" (jsonb) con la lista
--      editable de categorías y razones de cada usuario (la arma la app
--      desde "Configurar Journal" → Razones de SL; la primera vez guarda
--      la lista por defecto).
--
-- Row Level Security: no se crean tablas nuevas. Las dos tablas ya tienen
-- RLS de dueño (cada usuario solo ve / edita sus propias filas) y esas
-- políticas cubren automáticamente las columnas nuevas. Abajo se vuelve a
-- asegurar que RLS esté activado y se recrea la política de dueño de
-- user_settings (la misma del script 004).
--
-- No borra ni modifica ningún dato existente: los SL que ya están cargados
-- quedan con sl_reason vacío ("Sin razón asignada").
-- ════════════════════════════════════════════════════════════════

alter table public.fondeo_days
  add column if not exists sl_reason text;

alter table public.fondeo_days
  add column if not exists sl_reason_note text;

alter table public.fondeo_days
  add column if not exists sl_reason_extra jsonb not null default '[]'::jsonb;

alter table public.fondeo_days
  drop constraint if exists fondeo_days_sl_reason_extra_array;
alter table public.fondeo_days
  add constraint fondeo_days_sl_reason_extra_array
  check (jsonb_typeof(sl_reason_extra) = 'array');

alter table public.fondeo_days
  drop constraint if exists fondeo_days_sl_reason_note_len;
alter table public.fondeo_days
  add constraint fondeo_days_sl_reason_note_len
  check (sl_reason_note is null or char_length(sl_reason_note) <= 500);

alter table public.user_settings
  add column if not exists sl_reasons jsonb;

-- RLS de dueño (ya existente; se reafirma)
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

-- Verificación (opcional): debería listar sl_reason, sl_reason_note, sl_reason_extra y sl_reasons
-- select table_name, column_name, data_type
--   from information_schema.columns
--  where table_schema = 'public'
--    and column_name in ('sl_reason', 'sl_reason_note', 'sl_reason_extra', 'sl_reasons');
--
-- Y las políticas de fondeo_days (deberían ser solo de dueño, auth.uid() = user_id):
-- select policyname, cmd, qual, with_check from pg_policies where tablename = 'fondeo_days';
