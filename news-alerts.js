/* ══════════════════════════════════════════════════════════════
   AVISOS DE NOTICIAS ECONÓMICAS (USD → Nasdaq)
   Fuente: calendario de Forex Factory (feed JSON de la semana,
   nfs.faireconomy.media/ff_calendar_thisweek.json). El feed no permite
   pedidos desde el navegador (sin CORS) y bloquea si se lo pide seguido,
   así que pasa por la Supabase Edge Function "ff-calendar"
   (supabase/functions/ff-calendar/index.ts), que lo cachea 1 hora.

   - Cache local (localStorage) que se renueva cada 3 horas como máximo.
     Si falla: aviso discreto "No se pudo actualizar las noticias", se
     reintenta a los 30 minutos y se sigue con el último cache.
   - Solo USD + cualquier evento con "Trump" en el título (prioridad roja,
     sin importar color ni moneda). Feriados afuera.
   - Rojas/Trump: avisos a 30, 5 y 0 minutos (editables); naranjas: uno a
     los 10 minutos; amarillas: ocultas salvo que se activen (avisan como
     las naranjas). Cada aviso sale una sola vez por evento (localStorage).
   - Ajustes en user_settings.news_settings (script 012) + cache local.
   - Todas las horas en America/Argentina/Buenos_Aires con Intl.
   Usado por index.html: NewsAlerts.start({...}) al iniciar sesión.
   Test: tests/news-alerts.test.html
══════════════════════════════════════════════════════════════ */
(function (g) {
  'use strict';

  const TZ = 'America/Argentina/Buenos_Aires';
  const DEFAULTS = Object.freeze({ v: 1, enabled: true, low: false, sound: false, redMin: [30, 5], orangeMin: 10 });
  const K = { settings: 'trading_news_settings', cache: 'trading_news_cache', shown: 'trading_news_shown', fail: 'trading_news_fail' };
  const REFRESH_MS    = 3 * 3600e3;   // cada cuánto se renueva el cache
  const RETRY_MS      = 30 * 60e3;    // reintento después de una falla
  const TICK_MS       = 10e3;         // revisión de avisos
  const NOW_WINDOW_MS = 3 * 60e3;     // el aviso "Ahora" vale hasta 3 min después
  const SHOWN_KEEP_MS = 8 * 864e5;    // avisos ya mostrados: se olvidan a los 8 días
  const MIN_MAX = 240;
  const LEVEL_RANK = { red: 0, orange: 1, yellow: 2 };
  const LEVEL_WORD = { red: 'Alto', orange: 'Medio', yellow: 'Bajo' };

  const N = {
    settings: copyDefaults(),
    events: [], fetchedAt: 0, failAt: 0, lastError: '',
    view: 'today', panelOpen: false, panelSig: '',
    cloud: null, hasRow: true, saveMsg: '', saveTimer: null,
    started: false, timer: null, failNoticeShown: false, refreshing: null,
    client: null, getUser: () => null, rowExtras: null,
    now: () => Date.now(),
    fetcher: null,
  };

  /* ── Utilidades ── */
  function copyDefaults() { return { ...DEFAULTS, redMin: DEFAULTS.redMin.slice() }; }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function $(id) { return document.getElementById(id); }
  function str(v) { return v == null ? '' : String(v).trim(); }

  /* ── Horas de Argentina (Intl: correcto en los cambios de hora de EE.UU.) ── */
  const fmtHM  = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fmtYMD = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const fmtDay = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'numeric' });
  function arTime(ts) { return fmtHM.format(new Date(ts)); }
  function arDayKey(ts) {
    const p = {}; fmtYMD.formatToParts(new Date(ts)).forEach(x => { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  function arDayLabel(ts) { const s = fmtDay.format(new Date(ts)); return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ── Ajustes ── */
  function normMin(v) {
    if (v === '' || v == null) return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= MIN_MAX ? n : null;
  }
  function normalizeSettings(s) {
    const o = copyDefaults();
    if (!s || typeof s !== 'object') return o;
    ['enabled', 'low', 'sound'].forEach(k => { if (typeof s[k] === 'boolean') o[k] = s[k]; });
    if (Array.isArray(s.redMin)) {
      const r = [...new Set(s.redMin.map(normMin).filter(Boolean))].sort((a, b) => b - a).slice(0, 2);
      if (r.length) o.redMin = r;
    }
    const om = normMin(s.orangeMin); if (om) o.orangeMin = om;
    return o;
  }

  /* ── Eventos ── */
  function isTrump(t) { return /\btrump\b/i.test(t || ''); }
  function levelOf(e) {
    if (isTrump(e.title)) return 'red';
    return { High: 'red', Medium: 'orange', Low: 'yellow' }[e.impact] || null;
  }
  function normalizeEvents(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(), out = [];
    raw.forEach(e => {
      if (!e || typeof e.title !== 'string') return;
      if (/holiday/i.test(e.impact || '') || /\bholiday\b/i.test(e.title)) return;
      const trump = isTrump(e.title);
      if (e.country !== 'USD' && !trump) return;
      const ts = Date.parse(e.date);
      if (!Number.isFinite(ts)) return;
      const level = levelOf(e);
      if (!level) return;
      const id = (e.country || '') + '|' + new Date(ts).toISOString() + '|' + e.title;
      if (seen.has(id)) return;
      seen.add(id);
      out.push({ id, ts, title: e.title, country: e.country || '', level, trump, prev: str(e.previous), fc: str(e.forecast) });
    });
    return out.sort((a, b) => a.ts - b.ts || LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || a.title.localeCompare(b.title));
  }
  function isVisible(e, s) { return e.level !== 'yellow' || !!s.low; }
  /* Minutos antes de cada aviso, de mayor a menor (0 = en el momento) */
  function stagesFor(e, s) {
    if (e.level === 'red') return [...new Set([...s.redMin, 0])].sort((a, b) => b - a);
    if (e.level === 'orange') return [s.orangeMin];
    return s.low ? [s.orangeMin] : [];
  }

  /* Avisos que corresponde mostrar ahora. Cada etapa vale desde su hora
     hasta la etapa siguiente (la última: hasta la noticia, o 3 min después
     si es "en el momento"). Si se abrió el journal tarde, sale solo la etapa
     vigente y las anteriores se marcan como vistas. */
  function dueAlerts(events, s, now, shown) {
    if (!s.enabled) return [];
    const out = [];
    events.forEach(e => {
      if (!isVisible(e, s)) return;
      const st = stagesFor(e, s);
      if (!st.length) return;
      const end = st[st.length - 1] === 0 ? e.ts + NOW_WINDOW_MS : e.ts;
      if (now >= end) return;
      let cur = -1;
      for (let i = 0; i < st.length; i++) if (e.ts - st[i] * 60e3 <= now) cur = i;
      if (cur < 0) return;
      const key = e.id + '@' + st[cur];
      if (shown[key]) return;
      out.push({ ev: e, stage: st[cur], hot: e.level === 'red' && cur > 0, key, older: st.slice(0, cur).map(m => e.id + '@' + m) });
    });
    return out;
  }
  /* Noticias a la misma hora y en la misma etapa → un solo aviso */
  function groupAlerts(due) {
    const map = new Map();
    due.forEach(d => {
      const gk = d.ev.ts + '|' + d.stage + '|' + (d.ev.level === 'red' ? 'red' : 'low');
      if (!map.has(gk)) map.set(gk, { key: gk, ts: d.ev.ts, stage: d.stage, level: d.ev.level, hot: d.hot, items: [] });
      const grp = map.get(gk);
      grp.items.push(d.ev);
      if (LEVEL_RANK[d.ev.level] < LEVEL_RANK[grp.level]) grp.level = d.ev.level;
      grp.hot = grp.hot || d.hot;
    });
    return [...map.values()].sort((a, b) => a.ts - b.ts);
  }
  function pruneShown(shown, now) {
    Object.keys(shown).forEach(k => { if (!(now - shown[k] < SHOWN_KEEP_MS)) delete shown[k]; });
    return shown;
  }

  /* ── Datos: cache + Edge Function ── */
  function loadCache() {
    const c = lsGet(K.cache);
    if (c && Array.isArray(c.events)) { N.events = normalizeEvents(c.events); N.fetchedAt = Number(c.fetchedAt) || 0; }
    const f = lsGet(K.fail);
    if (f) { N.failAt = Number(f.at) || 0; N.lastError = str(f.msg); }
  }
  async function edgeFetcher() {
    const c = N.client;
    if (!c || !c.functions) throw new Error('Supabase no disponible');
    const { data, error } = await c.functions.invoke('ff-calendar', { method: 'GET' });
    if (error) throw error;
    if (!data || !Array.isArray(data.events)) throw new Error((data && data.error) || 'respuesta inválida');
    return data.events;
  }
  function needsRefresh(now) {
    if (N.fetchedAt && now - N.fetchedAt < REFRESH_MS) return false;
    if (N.failAt && now - N.failAt < RETRY_MS) return false;
    return true;
  }
  function refresh(force) {
    if (N.refreshing) return N.refreshing;
    if (!force && !needsRefresh(N.now())) return Promise.resolve(false);
    N.refreshing = (async () => {
      try {
        await null;   // N.refreshing queda asignado antes de cualquier final
        const raw = await (N.fetcher || edgeFetcher)();
        if (!Array.isArray(raw)) throw new Error('respuesta inválida');
        N.events = normalizeEvents(raw);
        N.fetchedAt = N.now(); N.failAt = 0; N.lastError = '';
        lsSet(K.cache, { fetchedAt: N.fetchedAt, events: raw });
        lsDel(K.fail);
        return true;
      } catch (e) {
        N.failAt = N.now();
        N.lastError = str((e && (e.message || e.name)) || e) || 'error desconocido';
        lsSet(K.fail, { at: N.failAt, msg: N.lastError });
        console.info('[Noticias] No se pudo actualizar; sigo con el último cache.', N.lastError);
        if (!N.failNoticeShown) { N.failNoticeShown = true; showInfo('No se pudo actualizar las noticias'); }
        return false;
      } finally {
        N.refreshing = null;
        tick();
      }
    })();
    return N.refreshing;
  }

  /* ── Revisión periódica ── */
  function tick() {
    const now = N.now();
    if (N.started && !N.refreshing && needsRefresh(now)) { refresh(false); return; }
    const shown = lsGet(K.shown) || {};
    const due = dueAlerts(N.events, N.settings, now, shown);
    if (due.length) {
      due.forEach(d => { shown[d.key] = now; d.older.forEach(k => { if (!shown[k]) shown[k] = now; }); });
      lsSet(K.shown, pruneShown(shown, now));
      groupAlerts(due).forEach(grp => fire(grp));
    }
    renderBell();
    if (N.panelOpen) renderPanel(false);
  }

  /* ── Avisos: en pantalla, navegador, sonido ── */
  function stackEl() {
    let el = $('newsAlerts');
    if (!el) {
      el = document.createElement('div');
      el.id = 'newsAlerts';
      el.setAttribute('aria-live', 'assertive');
      document.body.appendChild(el);
    }
    return el;
  }
  function whenLabel(ts, now) {
    const m = Math.round((ts - now) / 60e3);
    return m <= 0 ? 'Ahora' : 'En ' + m + ' min';
  }
  function chipWord(e) { return e.trump && e.level === 'red' ? 'Trump' : LEVEL_WORD[e.level]; }
  function numsText(e) {
    const p = [];
    if (e.prev) p.push('Previo ' + e.prev);
    if (e.fc) p.push('Pronóstico ' + e.fc);
    return p.join(' · ');
  }
  function pushBanner(cls, headHtml, bodyHtml, autoMs) {
    const stack = stackEl();
    const item = document.createElement('div');
    item.className = 'na-item ' + cls;
    item.setAttribute('role', cls.indexOf('info') >= 0 ? 'status' : 'alert');
    item.innerHTML = '<div class="na-head">' + headHtml +
      '<button type="button" class="na-close" aria-label="Cerrar aviso" title="Cerrar">✕</button></div>' + bodyHtml;
    item.querySelector('.na-close').addEventListener('click', () => item.remove());
    stack.appendChild(item);
    while (stack.children.length > 4) stack.firstElementChild.remove();
    if (autoMs) setTimeout(() => item.remove(), autoMs);
    return item;
  }
  function fire(grp, diag) {
    const now = N.now();
    const when = whenLabel(grp.ts, now);
    const red = grp.level === 'red';
    const res = notify(grp, when);
    const head = '<span class="na-when">' + esc(when) + '</span><span class="na-at">' + esc(arTime(grp.ts)) + ' hs · Argentina</span>';
    const body = grp.items.map(e => {
      const nums = numsText(e);
      return '<div class="na-ev"><span class="news-chip ' + e.level + '">' + esc(chipWord(e)) + '</span>' + esc(e.title) +
        (nums ? '<span class="na-nums">' + esc(nums) + '</span>' : '') + '</div>';
    }).join('') + (diag ? '<div class="na-diag">' + esc(diag(res)) + '</div>' : '');
    pushBanner((red ? 'red' : grp.level) + (grp.hot ? ' hot' : ''), head, body, red ? 0 : 45e3);
    if (red && N.settings.sound) beep(grp.hot);
    return res;
  }
  function isFileUrl() { return typeof location !== 'undefined' && location.protocol === 'file:'; }
  /* Notificación del sistema. Devuelve 'ok' o el motivo por el que no salió. */
  function notify(grp, when) {
    if (isFileUrl()) return 'file';
    if (!('Notification' in g)) return 'unsupported';
    if (Notification.permission !== 'granted') return Notification.permission;
    try {
      const c = notifContent(grp, when);
      const opts = { body: c.body, tag: 'news-' + grp.key, requireInteraction: !!grp.hot };
      const icon = notifIcon(grp.level, c.badge);
      if (icon) opts.icon = icon;
      const n = new Notification(c.title, opts);
      n.onclick = () => { try { g.focus(); } catch (e) {} n.close(); };
      return 'ok';
    } catch (e) {
      // Algunos navegadores de celular solo permiten notificaciones con service worker: queda el aviso en pantalla
      return 'error: ' + ((e && e.message) || e);
    }
  }
  /* Texto de la notificación de Windows: primero color + noticia + cuándo,
     así se entiende de qué es sin abrir el journal. */
  const LEVEL_EMOJI = { red: '🔴', orange: '🟠', yellow: '🟡' };
  function notifContent(grp, when) {
    const items = grp.items;
    const isNow = grp.stage === 0 || /^ahora$/i.test(when);
    const name = items[0].title + (items.length > 1 ? ' +' + (items.length - 1) : '');
    const title = LEVEL_EMOJI[grp.level] + ' ' + (isNow ? 'AHORA: ' + name : name + ' — ' + when.toLowerCase());
    const allTrump = items.every(e => e.trump);
    const kind = allTrump ? 'TRUMP (prioridad roja)' : 'Impacto ' + LEVEL_WORD[grp.level].toUpperCase() + ' · USD';
    const lines = [kind + ' · ' + arTime(grp.ts) + ' hs Argentina'];
    if (items.length === 1) { const n = numsText(items[0]); if (n) lines.push(n); }
    else items.forEach(e => { const n = numsText(e); lines.push('• ' + e.title + (n ? ' (' + n + ')' : '')); });
    const m = Math.round((grp.ts - N.now()) / 60e3);
    return { title, body: lines.join('\n'), badge: isNow || m <= 0 ? 'YA' : String(m) };
  }
  /* Ícono: círculo del color del impacto con los minutos que faltan (o "YA") */
  const iconCache = {};
  function notifIcon(level, badge) {
    const key = level + '|' + badge;
    if (key in iconCache) return iconCache[key];
    let url = '';
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 192;
      const x = cv.getContext('2d');
      x.fillStyle = { red: '#f43f5e', orange: '#fb923c', yellow: '#d4a94e' }[level] || '#f43f5e';
      x.beginPath(); x.arc(96, 96, 92, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#ffffff';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      if (badge === 'YA') {
        x.font = '800 78px Inter, "Segoe UI", Arial, sans-serif';
        x.fillText('YA', 96, 100);
      } else {
        x.font = '800 ' + (badge.length > 2 ? 64 : 84) + 'px Inter, "Segoe UI", Arial, sans-serif';
        x.fillText(badge, 96, 82);
        x.font = '700 34px Inter, "Segoe UI", Arial, sans-serif';
        x.fillText('min', 96, 140);
      }
      url = cv.toDataURL('image/png');
    } catch (e) { url = ''; }
    iconCache[key] = url;
    return url;
  }
  let actx = null;
  function unlockAudio() {
    try {
      if (!actx) { const C = g.AudioContext || g.webkitAudioContext; if (C) actx = new C(); }
      if (actx && actx.state === 'suspended') actx.resume();
    } catch (e) {}
  }
  function beep(hot) {
    if (!actx) return;
    try {
      if (actx.state === 'suspended') actx.resume();
      const t0 = actx.currentTime + 0.03;
      (hot ? [0, 0.18, 0.36] : [0, 0.18]).forEach(d => {
        const o = actx.createOscillator(), gn = actx.createGain();
        o.type = 'sine'; o.frequency.value = 880;
        gn.gain.setValueAtTime(0.0001, t0 + d);
        gn.gain.exponentialRampToValueAtTime(0.2, t0 + d + 0.01);
        gn.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.13);
        o.connect(gn); gn.connect(actx.destination);
        o.start(t0 + d); o.stop(t0 + d + 0.15);
      });
    } catch (e) {}
  }
  function showInfo(msg) {
    pushBanner('info', '<span class="na-info">' + esc(msg) + '</span>', '', 7000);
  }

  /* ── Campana y panel ── */
  function pendingToday(now) {
    const today = arDayKey(now);
    return N.events.filter(e => isVisible(e, N.settings) && e.ts + NOW_WINDOW_MS > now && arDayKey(e.ts) === today);
  }
  function renderBell() {
    const dot = $('newsBellDot'), btn = $('newsBellBtn');
    if (!dot || !btn) return;
    const pend = pendingToday(N.now());
    const lvl = pend.length ? pend.reduce((a, e) => LEVEL_RANK[e.level] < LEVEL_RANK[a] ? e.level : a, 'yellow') : '';
    dot.className = 'news-bell-dot' + (lvl ? ' on ' + lvl : '');
    btn.title = pend.length ? 'Noticias de hoy: ' + pend.length + ' pendiente' + (pend.length !== 1 ? 's' : '') : 'Noticias de hoy';
  }
  function rowHtml(e, now) {
    const past = now >= e.ts + NOW_WINDOW_MS, live = !past && now >= e.ts;
    const nums = [];
    if (e.prev) nums.push('Previo <b>' + esc(e.prev) + '</b>');
    if (e.fc) nums.push('Pronóstico <b>' + esc(e.fc) + '</b>');
    return '<div class="news-row' + (past ? ' past' : '') + '">' +
      '<div class="news-time">' + esc(arTime(e.ts)) + '</div>' +
      '<div class="news-main"><div class="news-title"><span class="news-chip ' + e.level + '">' + esc(chipWord(e)) + '</span>' +
      '<span>' + esc(e.title) + '</span>' + (live ? '<span class="news-live">Ahora</span>' : '') + '</div>' +
      (nums.length ? '<div class="news-nums">' + nums.join(' · ') + '</div>' : '') +
      (e.country !== 'USD' ? '<div class="news-nums">' + esc(e.country) + '</div>' : '') + '</div></div>';
  }
  function renderPanel(force) {
    const p = $('newsPanel');
    if (!p) return;
    const now = N.now(), today = arDayKey(now), s = N.settings;
    const list = N.events.filter(e => isVisible(e, s) && (N.view === 'week' || arDayKey(e.ts) === today));
    const sig = [N.view, today, N.fetchedAt, N.failAt, s.low, Math.floor(now / 60e3)].join('|') + '|' + list.length;
    if (!force && sig === N.panelSig) return;
    N.panelSig = sig;

    let body = '';
    if (!list.length) {
      body = '<div class="news-empty">' + (!N.fetchedAt ? 'Todavía no hay noticias cargadas.'
        : N.view === 'today' ? 'No hay noticias de USD para hoy.' : 'No hay noticias de USD esta semana.') + '</div>';
    } else if (N.view === 'today') {
      body = list.map(e => rowHtml(e, now)).join('');
    } else {
      let day = '';
      list.forEach(e => {
        const dk = arDayKey(e.ts);
        if (dk !== day) { day = dk; body += '<div class="news-day' + (dk === today ? ' today' : '') + '">' + esc(arDayLabel(e.ts)) + (dk === today ? ' · hoy' : '') + '</div>'; }
        body += rowHtml(e, now);
      });
    }
    const upd = N.fetchedAt ? 'Actualizado ' + (arDayKey(N.fetchedAt) === today ? '' : arDayLabel(N.fetchedAt).toLowerCase() + ' ') + arTime(N.fetchedAt) : '';
    const failNow = N.failAt && N.failAt >= N.fetchedAt;
    const list0 = $('newsList');
    const scroll = list0 ? list0.scrollTop : 0;
    p.innerHTML =
      '<div class="news-panel-head"><div class="news-panel-title">' + (N.view === 'today' ? 'Noticias de hoy' : 'Noticias de la semana') + '</div>' +
      '<div class="news-seg" role="tablist">' +
      '<button type="button" role="tab" data-view="today" class="' + (N.view === 'today' ? 'on' : '') + '" aria-selected="' + (N.view === 'today') + '">Hoy</button>' +
      '<button type="button" role="tab" data-view="week" class="' + (N.view === 'week' ? 'on' : '') + '" aria-selected="' + (N.view === 'week') + '">Esta semana</button>' +
      '</div></div>' +
      '<div class="news-list" id="newsList">' + body + '</div>' +
      '<div class="news-foot"><span>Hora de Argentina · USD' + (s.low ? '' : ' · sin impacto bajo') + '</span>' +
      '<span' + (failNow ? ' class="err"' : '') + '>' + (failNow ? 'No se pudo actualizar las noticias' : esc(upd)) + '</span></div>';
    const l = $('newsList');
    if (l) l.scrollTop = force ? 0 : scroll;
    if (force && l && N.view === 'week') {
      const first = l.querySelector('.news-day.today') || l.querySelector('.news-row:not(.past)');
      if (first) l.scrollTop = first.offsetTop - l.offsetTop;
    }
  }
  function setPanelOpen(open) {
    const p = $('newsPanel'), btn = $('newsBellBtn');
    if (!p) return;
    N.panelOpen = open;
    p.classList.toggle('open', open);
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { renderPanel(true); refresh(false); }
  }
  function togglePanel() {
    setPanelOpen(!N.panelOpen);
  }

  /* ── Ajustes en la nube (user_settings.news_settings, script 012) ── */
  function isMissingCol(err) {
    return !!err && (err.code === '42703' || err.code === 'PGRST204' || /news_settings/.test(err.message || ''));
  }
  async function loadSettings() {
    const c = N.client, u = N.getUser();
    if (!c || !u) return;
    try {
      const { data, error } = await c.from('user_settings').select('news_settings').eq('user_id', u.id).maybeSingle();
      if (error) {
        if (isMissingCol(error)) N.cloud = false;
        else console.warn('[Noticias] No se pudieron leer los ajustes:', error);
        return;
      }
      N.cloud = true;
      N.hasRow = !!data;
      if (data && data.news_settings) {
        N.settings = normalizeSettings(data.news_settings);
        lsSet(K.settings, N.settings);
      } else if (lsGet(K.settings)) {
        saveSettingsCloud();   // ajustes hechos en este dispositivo antes de correr el script 012
      }
    } catch (e) { console.warn('[Noticias] Error leyendo los ajustes:', e); }
  }
  async function saveSettingsCloud() {
    const c = N.client, u = N.getUser();
    if (!c || !u) { N.saveMsg = 'Guardado en este dispositivo.'; renderCfgStatus(); return; }
    if (N.cloud === false) { N.saveMsg = 'Guardado solo en este dispositivo: falta correr el script 012 en Supabase.'; renderCfgStatus(); return; }
    try {
      const row = { user_id: u.id, news_settings: N.settings, updated_at: new Date().toISOString() };
      if (!N.hasRow && N.rowExtras) Object.assign(row, N.rowExtras());
      const { error } = await c.from('user_settings').upsert(row, { onConflict: 'user_id' });
      if (error) {
        if (isMissingCol(error)) { N.cloud = false; N.saveMsg = 'Guardado solo en este dispositivo: falta correr el script 012 en Supabase.'; }
        else { console.warn('[Noticias] Error guardando ajustes:', error); N.saveMsg = 'No se pudo guardar en la nube; quedó en este dispositivo.'; }
      } else { N.hasRow = true; N.cloud = true; N.saveMsg = '✓ Guardado'; }
    } catch (e) { N.saveMsg = 'No se pudo guardar en la nube; quedó en este dispositivo.'; }
    renderCfgStatus();
  }
  function applySettings(next) {
    N.settings = normalizeSettings(next);
    lsSet(K.settings, N.settings);
    N.saveMsg = 'Guardando…';
    renderCfgStatus();
    clearTimeout(N.saveTimer);
    N.saveTimer = setTimeout(saveSettingsCloud, 500);
    N.panelSig = '';
    tick();
  }

  /* ── Sección en "Configurar Journal" ── */
  function permState() {
    if (isFileUrl()) return 'file';
    if (!('Notification' in g)) return 'unsupported';
    return Notification.permission;   // default · granted · denied
  }
  function swRow(key, label, sub) {
    return '<div class="news-cfg-row"><div><div class="news-cfg-lbl">' + esc(label) + '</div>' +
      (sub ? '<div class="news-cfg-sub">' + esc(sub) + '</div>' : '') + '</div>' +
      '<label class="news-sw"><input type="checkbox" data-k="' + key + '"' + (N.settings[key] ? ' checked' : '') +
      ' aria-label="' + esc(label) + '"><span></span></label></div>';
  }
  function minInput(key, idx, val, label) {
    return '<input class="cfg-input news-min-in" type="text" inputmode="numeric" maxlength="3" autocomplete="off" data-min="' + key +
      '"' + (idx != null ? ' data-i="' + idx + '"' : '') + ' value="' + esc(val) + '" aria-label="' + esc(label) + '">';
  }
  function renderCfgStatus() {
    const el = $('cfgNewsStatus');
    if (el) el.textContent = N.saveMsg || (N.cloud === false ? 'Falta correr el script 012 en Supabase: los ajustes se guardan solo en este dispositivo.' : '');
  }
  function renderConfig() {
    const box = $('cfgNews');
    if (!box) return;
    const s = N.settings, perm = permState();
    const permTxt = perm === 'file' ? 'Abriste el journal como archivo de la compu (file://): Chrome no permite notificaciones así. Abrilo desde la web: teal-macaron-875061.netlify.app'
      : perm === 'granted' ? 'Activadas en este navegador.'
      : perm === 'denied' ? 'Bloqueadas en este navegador: se ven solo los avisos en pantalla. Para cambiarlo, permitilas en los permisos del sitio.'
      : perm === 'unsupported' ? 'Este navegador no las permite: se ven solo los avisos en pantalla.'
      : 'Además del aviso en pantalla, una notificación del sistema.';
    box.innerHTML =
      swRow('enabled', 'Avisos de noticias', 'Aviso en pantalla antes de cada noticia de USD y de Trump.') +
      swRow('low', 'Incluir impacto bajo (amarillo)', 'Se ven en el panel y avisan igual que las naranjas.') +
      swRow('sound', 'Sonido en noticias rojas y Trump', 'Un sonido corto con cada aviso rojo.') +
      '<div class="news-cfg-row"><div><div class="news-cfg-lbl"><span class="news-chip red">Alto</span> Rojas y Trump</div>' +
      '<div class="news-cfg-sub">Minutos antes, y otro aviso en el momento.</div></div>' +
      '<div class="news-min">' + minInput('red', 0, s.redMin[0], 'Primer aviso, minutos antes') +
      minInput('red', 1, s.redMin[1] != null ? s.redMin[1] : '', 'Segundo aviso, minutos antes') + '<span class="cfg-unit">min</span></div></div>' +
      '<div class="news-cfg-row"><div><div class="news-cfg-lbl"><span class="news-chip orange">Medio</span> Naranjas</div>' +
      '<div class="news-cfg-sub">Un solo aviso, minutos antes.</div></div>' +
      '<div class="news-min">' + minInput('orange', null, s.orangeMin, 'Aviso de naranjas, minutos antes') + '<span class="cfg-unit">min</span></div></div>' +
      '<div class="cfg-error" id="cfgNewsError"></div>' +
      '<div class="news-cfg-row"><div><div class="news-cfg-lbl">Notificaciones del navegador</div>' +
      '<div class="news-cfg-sub">' + esc(permTxt) + '</div></div></div>' +
      '<div class="cfg-btns news-cfg-btns">' +
      (perm === 'default' ? '<button type="button" class="cfg-btn primary" data-act="perm">Activar notificaciones del navegador</button>' : '') +
      '<button type="button" class="cfg-btn" data-act="test">Probar aviso</button></div>';
    renderCfgStatus();
  }
  function onCfgChange(ev) {
    const t = ev.target;
    if (t.matches('input[type=checkbox][data-k]')) {
      const next = { ...N.settings, [t.dataset.k]: t.checked };
      if (t.dataset.k === 'sound' && t.checked) { unlockAudio(); beep(false); }
      applySettings(next);
      return;
    }
    if (t.matches('input[data-min]')) {
      const err = $('cfgNewsError');
      const box = $('cfgNews');
      const r0 = box.querySelector('input[data-min=red][data-i="0"]'), r1 = box.querySelector('input[data-min=red][data-i="1"]');
      const o = box.querySelector('input[data-min=orange]');
      const a = normMin(r0.value.trim()), b = normMin(r1.value.trim()), c = normMin(o.value.trim());
      const bad = [];
      [[r0, a], [r1, b], [o, c]].forEach(([el, v]) => { el.classList.toggle('invalid', !v); if (!v) bad.push(el); });
      if (bad.length) { err.textContent = 'Los minutos tienen que ser un número entero entre 1 y ' + MIN_MAX + '.'; return; }
      if (a === b) { r0.classList.add('invalid'); r1.classList.add('invalid'); err.textContent = 'Los dos avisos de las rojas tienen que ser distintos.'; return; }
      err.textContent = '';
      applySettings({ ...N.settings, redMin: [a, b], orangeMin: c });
      const s = N.settings;   // reordena (mayor primero)
      r0.value = s.redMin[0]; r1.value = s.redMin[1];
    }
  }
  function onCfgClick(ev) {
    const b = ev.target.closest('button[data-act]');
    if (!b) return;
    if (b.dataset.act === 'perm') {
      if (!('Notification' in g)) return;
      try {
        const p = Notification.requestPermission(() => renderConfig());
        if (p && p.then) p.then(() => renderConfig(), () => renderConfig());
      } catch (e) { renderConfig(); }
    } else if (b.dataset.act === 'test') {
      // Sale a los 5 segundos, para poder cambiar a otra ventana (NinjaTrader, etc.)
      if (N.settings.sound) unlockAudio();
      if (b.disabled) return;
      const label = b.textContent;
      let left = 5;
      const show = () => { b.textContent = 'Sale en ' + left + ' s: cambiá de ventana'; };
      b.disabled = true; show();
      const iv = setInterval(() => {
        left--;
        if (left > 0) { show(); return; }
        clearInterval(iv);
        b.disabled = false; b.textContent = label;
        const ts = N.now() + 5 * 60e3;
        fire({ key: 'test-' + ts, ts, stage: 5, level: 'red', hot: true,
               items: [{ id: 'test', ts, title: 'Aviso de prueba', country: 'USD', level: 'red', trump: false, prev: '0.3%', fc: '0.2%' }] }, testDiag);
      }, 1000);
    }
  }
  function testDiag(res) {
    if (res === 'ok') return 'Notificación de Windows: enviada. Si no la viste, revisá en Windows → Configuración → Sistema → Notificaciones que Chrome esté activado y que "No molestar" esté apagado.';
    if (res === 'file') return 'Notificación de Windows: no sale porque el journal está abierto como archivo (file://). Abrilo desde teal-macaron-875061.netlify.app.';
    if (res === 'default') return 'Notificación de Windows: falta dar el permiso. Tocá "Activar notificaciones del navegador".';
    if (res === 'denied') return 'Notificación de Windows: bloqueada en Chrome para este sitio. Tocá el ícono a la izquierda de la dirección → Notificaciones → Permitir, y recargá.';
    if (res === 'unsupported') return 'Notificación de Windows: este navegador no las permite.';
    return 'Notificación de Windows: el navegador dio un error (' + String(res).replace(/^error: /, '') + ').';
  }

  /* ── Arranque ── */
  function bindDom() {
    const box = $('cfgNews');
    if (box && !box.dataset.bound) {
      box.dataset.bound = '1';
      box.addEventListener('change', onCfgChange);
      box.addEventListener('click', onCfgClick);
    }
    const p = $('newsPanel');
    if (p && !p.dataset.bound) {
      p.dataset.bound = '1';
      p.addEventListener('click', ev => {
        ev.stopPropagation();
        const b = ev.target.closest('button[data-view]');
        if (b && b.dataset.view !== N.view) { N.view = b.dataset.view; renderPanel(true); }
      });
    }
  }
  document.addEventListener('click', ev => {
    if (N.panelOpen && !ev.target.closest('#newsWrap')) setPanelOpen(false);
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && N.panelOpen) { setPanelOpen(false); const b = $('newsBellBtn'); if (b) b.focus(); }
  });
  document.addEventListener('pointerdown', () => { if (N.settings.sound) unlockAudio(); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (N.started && document.visibilityState === 'visible') tick(); });

  (function initFromCache() {
    N.settings = normalizeSettings(lsGet(K.settings));
    loadCache();
  })();

  async function start(opts) {
    opts = opts || {};
    if (opts.client) N.client = opts.client;
    if (opts.getUser) N.getUser = opts.getUser;
    if (opts.rowExtras) N.rowExtras = opts.rowExtras;
    bindDom();
    if (N.started) return;
    N.started = true;
    renderBell();
    tick();                                // avisos con lo que hay en cache, sin esperar la red
    N.timer = setInterval(tick, TICK_MS);
    await loadSettings();
    tick();
  }

  g.NewsAlerts = {
    start, togglePanel, renderConfig, refresh,
    // Para tests (tests/news-alerts.test.html)
    _t: { N, K, DEFAULTS, notifContent, notifIcon, normalizeSettings, normalizeEvents, dueAlerts, groupAlerts, stagesFor, arTime, arDayKey, tick, pruneShown, renderPanel, setPanelOpen, loadCache },
  };
})(window);
