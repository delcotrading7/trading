-- ════════════════════════════════════════════════════════════════
-- Trading Journal — Razones de SL (SL No estadísticos de la cuenta real)
-- ════════════════════════════════════════════════════════════════
-- Cómo usar: Supabase → SQL Editor → New query → pegar todo → Run.
-- Seguro de correr más de una vez.
--
-- Modelo: un SL puede tener VARIAS razones y una es la principal.
--   fondeo_days.sl_reason       → id de la razón principal (ej. "fomo_tarde");
--                                 vacío = "Sin razón asignada"
--   fondeo_days.sl_reason_ids   → lista (jsonb) con TODAS las razones tildadas,
--                                 incluida la principal (ej. ["fomo_tarde","resistencia"])
--   fondeo_days.sl_reason_note  → "Detalle" corto opcional (hasta 500 caracteres)
--   user_settings.sl_reasons    → la lista editable de categorías y razones
--                                 (la arma la app desde "Configurar Journal")
-- Se guardan ids (no nombres): renombrar una razón la actualiza en todos los SL.
--
-- Conversión sin perder datos: si alguna versión anterior de este script ya
-- se hubiera corrido (una sola razón en sl_reason, o la columna vieja
-- sl_reason_extra con las secundarias), se copia todo a sl_reason_ids y
-- recién después se borra la columna vieja.
--
-- Row Level Security: no se crean tablas nuevas. fondeo_days y user_settings
-- ya tienen RLS de dueño (cada usuario solo ve / edita sus filas) y esas
-- políticas cubren las columnas nuevas. Abajo se reafirma RLS y la política
-- de dueño de user_settings (la misma del script 004).
-- ════════════════════════════════════════════════════════════════

-- 1) Columnas nuevas
alter table public.fondeo_days add column if not exists sl_reason      text;
alter table public.fondeo_days add column if not exists sl_reason_note text;
alter table public.fondeo_days add column if not exists sl_reason_ids  jsonb not null default '[]'::jsonb;
alter table public.user_settings add column if not exists sl_reasons   jsonb;

-- 2) Conversión de lo existente (solo hace algo si había datos con el formato anterior)
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'fondeo_days' and column_name = 'sl_reason_extra') then
    update public.fondeo_days
       set sl_reason_ids = (
             select coalesce(jsonb_agg(x order by ord), '[]'::jsonb)
               from (select distinct on (x) x, ord
                       from jsonb_array_elements_text(
                              case when sl_reason is not null then jsonb_build_array(sl_reason) else '[]'::jsonb end
                              || coalesce(sl_reason_extra, '[]'::jsonb)
                            ) with ordinality as e(x, ord)
                      order by x, ord) t)
     where sl_reason is not null or jsonb_array_length(coalesce(sl_reason_extra, '[]'::jsonb)) > 0;
    alter table public.fondeo_days drop column sl_reason_extra;
  end if;
end $$;

-- Una sola razón (formato de la primera versión): pasa a ser la lista de 1
update public.fondeo_days
   set sl_reason_ids = jsonb_build_array(sl_reason)
 where sl_reason is not null and not (sl_reason_ids ? sl_reason);

-- 3) Reglas: la lista es un arreglo, la principal está en la lista, Detalle ≤ 500
alter table public.fondeo_days drop constraint if exists fondeo_days_sl_reason_extra_array;
alter table public.fondeo_days drop constraint if exists fondeo_days_sl_reason_ids_array;
alter table public.fondeo_days add constraint fondeo_days_sl_reason_ids_array
  check (jsonb_typeof(sl_reason_ids) = 'array');
alter table public.fondeo_days drop constraint if exists fondeo_days_sl_reason_in_ids;
alter table public.fondeo_days add constraint fondeo_days_sl_reason_in_ids
  check (sl_reason is null or sl_reason_ids ? sl_reason);
alter table public.fondeo_days drop constraint if exists fondeo_days_sl_reason_note_len;
alter table public.fondeo_days add constraint fondeo_days_sl_reason_note_len
  check (sl_reason_note is null or char_length(sl_reason_note) <= 500);

-- 4) RLS de dueño (ya existente; se reafirma)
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

-- Verificación (opcional): debería listar sl_reason, sl_reason_ids, sl_reason_note y sl_reasons
-- select table_name, column_name, data_type
--   from information_schema.columns
--  where table_schema = 'public'
--    and column_name in ('sl_reason', 'sl_reason_ids', 'sl_reason_note', 'sl_reasons', 'sl_reason_extra');
--
-- Políticas de fondeo_days (deberían ser solo de dueño, auth.uid() = user_id):
-- select policyname, cmd, qual, with_check from pg_policies where tablename = 'fondeo_days';
