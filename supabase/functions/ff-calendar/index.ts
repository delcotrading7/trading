// ════════════════════════════════════════════════════════════════
// Trading Journal — Edge Function "ff-calendar"
// ════════════════════════════════════════════════════════════════
// Intermediario entre el journal y el feed JSON (no oficial) del
// calendario de Forex Factory. El feed no manda cabecera CORS (el
// navegador no lo puede leer directo) y devuelve 429 si se lo pide
// seguido ("only updated once per hour"), así que esta función:
//   - lo pide como mucho una vez por hora (cache en memoria),
//   - devuelve solo eventos USD + cualquiera con "Trump" en el título,
//     sin feriados,
//   - agrega la cabecera CORS,
//   - si Forex Factory falla, devuelve lo último que tenga (o 502).
//
// Cómo crearla (sin CLI): Supabase → Edge Functions → Deploy a new
// function → Via editor → nombre "ff-calendar" → pegar este archivo →
// Deploy. Dejar activado "Verify JWT" (el journal la llama con la
// sesión del usuario vía sb.functions.invoke).
// ════════════════════════════════════════════════════════════════

const FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const TTL_MS = 60 * 60 * 1000; // como mucho 1 pedido por hora a Forex Factory
let cache: { at: number; events: unknown[] } | null = null;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (cache && Date.now() - cache.at < TTL_MS) {
    return json({ fetchedAt: cache.at, events: cache.events, cached: true });
  }
  try {
    const r = await fetch(FEED, { headers: { "User-Agent": "trading-journal/1.0" } });
    if (!r.ok) throw new Error("FF HTTP " + r.status);
    const all = await r.json();
    if (!Array.isArray(all)) throw new Error("FF formato inesperado");
    const events = all.filter((e: any) =>
      e && typeof e.title === "string" && e.impact !== "Holiday" &&
      (e.country === "USD" || /\btrump\b/i.test(e.title)));
    cache = { at: Date.now(), events };
    return json({ fetchedAt: cache.at, events, cached: false });
  } catch (err) {
    // Si había algo en memoria, mejor eso que nada
    if (cache) return json({ fetchedAt: cache.at, events: cache.events, cached: true, stale: true });
    return json({ error: String(err) }, 502);
  }
});
