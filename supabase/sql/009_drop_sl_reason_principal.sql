-- ════════════════════════════════════════════════════════════════
-- Trading Journal — Quitar la "razón principal" de los SL (OPCIONAL)
-- ════════════════════════════════════════════════════════════════
-- Cómo usar: Supabase → SQL Editor → New query → pegar todo → Run.
-- Seguro de correr más de una vez.
--
-- Desde el 2026-11-25 la app ya no usa la razón principal: cada SL tiene una
-- lista de razones (fondeo_days.sl_reason_ids) y todas valen lo mismo.
-- La columna vieja fondeo_days.sl_reason queda sin uso (la app la manda vacía
-- mientras exista, y si se borra deja de mandarla). Este script la borra.
--
-- No se pierde nada: la regla fondeo_days_sl_reason_in_ids garantizaba que
-- el valor de sl_reason ya estuviera dentro de sl_reason_ids. Igual, por las
-- dudas, primero se copia a la lista cualquier valor que faltara.
-- No toca sl_reason_ids, sl_reason_note ni ninguna otra columna. RLS: sin
-- cambios (las políticas de dueño de fondeo_days siguen igual).
-- ════════════════════════════════════════════════════════════════

do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'fondeo_days' and column_name = 'sl_reason') then
    -- por las dudas: que ninguna razón quede solo en la columna vieja
    update public.fondeo_days
       set sl_reason_ids = sl_reason_ids || jsonb_build_array(sl_reason)
     where sl_reason is not null and not (sl_reason_ids ? sl_reason);
    alter table public.fondeo_days drop constraint if exists fondeo_days_sl_reason_in_ids;
    alter table public.fondeo_days drop column sl_reason;
  end if;
end $$;

notify pgrst, 'reload schema';

-- Verificación (opcional): no debería devolver filas
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'fondeo_days' and column_name = 'sl_reason';
