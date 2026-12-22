# Trading Journal — guía para sesiones de Claude

Diario de trading de Benja (18 años, estudiante de trading, principiante en programación).
Hablale en español rioplatense, simple, sin jerga sin explicar, y contale qué hiciste y por qué.

## Regla de oro
**No cambies nada fuera de lo pedido.** Ni diseño, ni textos, ni cálculos, ni datos existentes.
Si ves un bug ajeno al pedido, avisalo en el informe; no lo arregles sin permiso.
Antes de tocar Supabase (tablas, columnas, SQL), mostrá el SQL y esperá su aprobación.

## ⛔ Regla permanente: NO hacer `git push`
**Nunca hagas `git push`, salvo que Benja lo pida explícitamente con la frase "hacé el push".**
Después de cada cambio hacé solo **commit local** con un mensaje claro. Si un pedido dice "push a main",
ignorá esa parte y dejalo en commit local. Motivo: cada push dispara un deploy en Netlify (plan Free) y se
le acaban los créditos. Si alguna vez se hizo un push que no pidió, avisale.

## Flujo de trabajo (PC y Mac)
- Benja trabaja desde dos computadoras: **`git pull` al empezar** y **commit local al terminar**
  (el push lo hace solo cuando dice "hacé el push"; ver la regla de arriba).
- Netlify publica desde `main`. Cuando haya push, para confirmar que está online verificá con `curl` buscando un texto nuevo.
- No hay Node ni Python en la PC: las pruebas se hacen con Edge headless (`--dump-dom` / `--screenshot`)
  sobre una copia de `index.html` con un Supabase falso en memoria. Nunca probar con sus datos reales.
  En el headless, IndexedDB se cuelga: hay que reemplazar `openIDB` por una promesa rechazada.
  Para ver el celular, cargá la página dentro de un iframe de 390 px (las ventanas angostas se recortan).

## Arquitectura
- `index.html`: toda la app (HTML + CSS + JS en un solo archivo). Backend: Supabase (auth + tablas).
- Tablas: `practica_days`, `fondeo_days` (un registro por día), `fondeo_accounts` (cuentas),
  `user_settings` (TP/SL generales, razones de SL, setups, noticias), `shared_links` / `shared_annotations`.
- Scripts SQL en `supabase/sql/NNN_*.sql`: **que exista el archivo no significa que esté corrido** en la base.
  Las columnas opcionales solo se envían si se usan (así la app sigue andando si falta un script).
- `compartir.html` + `netlify/functions/share-day.js`: links de un día para mentores.
- `news-alerts.js`: avisos de noticias (Forex Factory vía la Edge Function `ff-calendar` de Supabase).
- `index_backup_pre_supabase.html`: respaldo viejo, no se edita.
- Dos secciones: **Práctica** y **Real** (Real = cuentas de fondeo; en el código se llama `fondeo`).

## Diseño (piel, dic 2026)
- Solo piel: cambiar colores, fondo o tipografía **nunca** cambia estructura ni medidas del layout (medir antes/después).
- **Variables en `:root`** (paleta muestreada de una captura de referencia): `--bg` #0b0c0c, `--surface`
  rgba(16,16,15,.8) (vidrio oscuro, ver "Vidrio oscuro"; + `--surface-solid`, `--surface-border`, `--surface-blur`), `--input-bg`, `--input-border`,
  `--text-1` #f4f4f2, `--text-2` #a2a2a1, `--text-3` #8c8c8b, `--accent` #0aa87d / `--accent-hi` #12c08e (interfaz).
  Las viejas apuntan a estas: `--t1/2/3`, `--panel-bg`, `--panel-border`, `--green` = `--gain`, `--red` = `--loss`.
- **Colores semánticos**: `--gain` (verde, solo ganancias), `--loss` (rojo, solo pérdidas), `--warn` (ámbar, advertencias).
  El acento de interfaz **nunca** se usa para ganancias ni pérdidas. Rojo/verde solo para resultados y advertencias,
  no para contadores de lo que queda. Los colores de resultado (SP, MT, BE, NE…) siguen en sus variables.
- Los hex que quedan son a propósito: `RES_INFO.color` (se dibuja en canvas, donde var() no anda), los colores del lápiz
  del editor de imágenes y el `<canvas>` de fotos.
- **Fondo**: está en `<style id="critical-bg">`, el **primer** bloque del `<head>` (CSS inline, sin JS ni archivos externos,
  para que el fondo esté desde el primer instante). `body` se pinta con `--bg-full` (no `html`: si no, tapa el rayo).
- **Un solo fondo (`--glow-intensity`). Si se quiere bajar, cambiar solo esa variable** (1; 0,92 en ≤ 900 px).
  Pantalla de carga, login, journal (Real, Práctica, estadísticas, modales) y `compartir.html` usan **el mismo elemento**
  `.tjbg` (`<div>` fijo, z-index -1, primer hijo del `body`, fuera de `#authOverlay`), con los valores calibrados de abajo.
  **No hay "nivel suave"** (se eliminó en dic 2026: ni `--glow-intensity-soft` ni `body::before/::after`): ninguna regla baja
  o cambia el fondo cuando aparece el journal. La legibilidad se resuelve en las tarjetas, nunca bajando el fondo.
  Medido (1920 × 1080, perfiles verticales en x = 5, 15, 85 y 95%): carga y journal coinciden con 1 nivel de 255 como máximo.
- **Vidrio oscuro** (el rayo blanco pasa por detrás de las tarjetas): `--surface` rgba(16,16,15,.8) + `--glass-filter`
  = `blur(--surface-blur)` (20 px; 18 px en ≤ 900 px) `brightness(--glass-dim)` (0,22: oscurece solo lo que se ve a través
  del vidrio; sin esto, con alfa 0,8 sobre el blanco puro el gris no llega a 4,5:1) + `--glass-halo` (sombra oscura suave
  alrededor, sin corte duro en el borde). Lo llevan `.fondeo-cal-side`, `.stat-card`, `.ns-card`, `.slc-card`, la tarjeta de
  contratos del margen, `.an-card` (no las anidadas), `.modal` y `.share-box`; en `compartir.html`, `.card`.
  **Textos sueltos** sobre el fondo (sin tarjeta: títulos STOP LOSS / BREAK EVEN `.rc-sec span`, `.an-title`
  "Estadísticas", `.an-ins > .an-lbl` "Observaciones", `.an-ins-empty`): un parche de vidrio oscuro `::before`
  (`position:absolute`, `box-shadow` difuso: no ocupa lugar ni agrega scroll horizontal). Si aparece otro texto suelto, sumarlo ahí.
- **Contraste**: todo texto tiene que dar ≥ 4,5:1 también sobre la parte más brillante del fondo. Se mide con un
  escaneo: caja de cada texto (volcado del DOM) + captura con los textos invisibles → percentil 95 del fondo detrás →
  contraste. Lo que ya estaba por debajo antes de dic 2026 (días bloqueados atenuados a propósito, la celda verde del día
  con TP, "1 trade", los azules "Día feriado" / "Cierre", el aviso ámbar de SL) quedó igual o mejor; no empeorarlo.
- **Fondo calibrado** (`.tjbg`, dic 2026, medido sobre la captura de referencia de 1919 × 951; alto = 100%, y = 0 arriba):
  centro del rayo y ≈ 48–51%; izquierda blanco puro con ancho a media altura 27% (x 5–20%), 20% (x 35%), 18% (x 40%),
  9% (x 55%); +8% arriba crema (195,190,167) → (165,154,127) en x 5 → 35%; +8% abajo blanco azulado (229,249,254) →
  (164,205,225); bruma ±25% ≈ 48 (x 5–20%), 32 (35%), 26 (40%), 9 (55%); derecha núcleo menta (30–81,255,241–255),
  ancho 5,5% / 8% / 9,7% en x 80 / 90 / 97%, halo (4–6,33–83,25–67); esquinas izq. ≈ 16, der. ≈ 2–6.
  Implementado con 9 capas `radial-gradient` de 21 paradas (sin cortes) ajustadas por cuadrados mínimos contra ~1.000
  puntos de la referencia: `.tjbg-h` bruma (caja = pantalla, solo opacity), `.tjbg-l` rayo izquierdo y `.tjbg-r` derecho
  (cajas de 150% × 200% para que al escalar nunca se vea su borde; los % de los degradés están convertidos a esa caja),
  combinadas con `mix-blend-mode` / `background-blend-mode: screen`; fondo `--bg-full` #000303 + grano 2,5% (`.tjbg::after`).
  `--beam-vy` (0,45 en ≤ 600 px) afina el rayo en celular. Resultado medido: dentro de ±15% salvo canales muy oscuros
  (diferencias de 1–3 niveles) y el tono de arriba en x 40–55%. Si se cambia, re-medir (no a ojo).
- **Pantalla de carga** (`#authOverlay.is-loading`, la misma para verificar la sesión al abrir y para el login):
  entrada de 2,8 s solo con transform/opacity: casi negro → `.tjbg-line` (línea finísima: filo amarillo, núcleo blanco,
  filo azul pálido) que se estira desde la izquierda → `.tjbg-spark` (chispa blanco azulada a la derecha que se vuelve
  verde azulado) → la bruma y los dos rayos florecen hasta el estado calibrado (`transform:none; opacity:1`). Después queda
  quieto. Tarjetas (`.boot-card`, `.auth-card`) de vidrio oscuro rgba(12,12,12,.84) + blur 20px: el texto gris da ≥ 5:1
  aunque el núcleo pase por atrás. Texto-logo "Trading Journal" (Barlow 600), línea con brillo y "Cargando Trading Journal…".
  `#authOverlay` es transparente (el fondo es `.tjbg`, detrás) y, mientras está, `body.auth-open` oculta `#app`.
  Al terminar, `hideAuthOverlay()` saca `auth-open`: se desvanece solo el cartel y el journal aparece encima (600 ms);
  **el fondo no cambia ni parpadea** (es el mismo elemento). La entrada solo se ve en la carga en frío (al abrir la página).
  Con `prefers-reduced-motion`:
  sin animación, directo al estado final y sin fundido. `showAuthLogin()` muestra el login; `showAuthLoading()` vuelve a la carga.
- **Componentes** (bloque "PIEL · etapa 2" al final del CSS; solo colores, bordes y radios, nunca medidas):
  tarjetas con esquinas de 16 px, fondo `--surface` y borde `--surface-border`; ventanas (`.modal`, `.share-box`) de vidrio
  (`--surface` + `--glass-filter`). **Botón principal** = fondo `--accent`, texto `--bg` en bold (6,4:1; texto blanco no llega a 4,5:1),
  hover `--accent-hi`. El botón rojo de eliminar (`.acct-danger`) sigue rojo. **Secundario** = fantasma (transparente,
  borde `--input-border`). **Inputs** con `--input-bg` / `--input-border` y foco en el acento. Pestañas, segmentos y
  selectores (`.an-seg`, `.an-tabbar`, `.stat-toggle`, `.share-perm-btn`, "Marcar revisado") activos con `--accent-soft`
  + `--accent-hi`. Enlaces-botón (`.acct-link-btn`) en `--accent-hi`.
- **Inicio de sesión** (`#authCard`, clases `.auth-*`): texto-logo "Trading Journal" + tarjeta oscura centrada
  ("Bienvenido de nuevo" / "Entrá a tu journal", Email, Contraseña, "Entrar"). Mismos ids (`authEmail`, `authPassword`,
  `authSubmitBtn`, `authError`) y mismo `handleLogin`. **No hay recuperación de contraseña** en el journal (no existe
  `resetPasswordForEmail`) ni casilla de sesión: Supabase guarda la sesión por defecto. No poner un enlace que no haga nada.
- **`compartir.html`** tiene la misma piel: el mismo `<style id="critical-bg">` (copiado, sin la pantalla de carga) y el mismo `.tjbg`; si cambia el fondo, cambiarlo
  en los dos. Barlow con ruta absoluta `/assets/fonts/` y un bloque "PIEL" al final de su CSS. `news-alerts.js` solo
  tiene colores de `<canvas>` (ícono de la pestaña), que quedan en hex.
- **Tipografía**: Barlow (SIL OFL) en `assets/fonts/` (woff2 latino 400–900 + itálica 400/600/700, `font-display: swap`),
  `--font-ui`; `--font-body`, `--font-serif`, `--an-mono` y `--an-title-font` apuntan a ella. `size-adjust: 111.8%` y
  ascent/descent-override para ocupar lo mismo que Inter (la anterior) y no mover el layout. `font-variant-numeric:
  tabular-nums` en todo el body. Títulos de sección (`.stat-card-title`, `.rc-sec`, `.cfg-section-title`) en mayúsculas
  chicas con `letter-spacing: .2em`.
- Pruebas: el arnés usa `build2.sh` (reescribe `assets/fonts/` a ruta absoluta; en `compartir.html` hay que reescribir `/assets/fonts/`).

## Resultados de un día
| Código | Significado | P&L |
|---|---|---|
| TP | Take Profit | monto automático = TP de la cuenta/etapa |
| SL | Stop Loss | monto automático negativo = SL de la cuenta/etapa |
| BE | Break Even | 0 |
| SP | Stop Profit (ganancia/pérdida variable) | monto manual |
| NE / Lateral | No entré / día lateral | no es operación |
| Feriado (`fe`) | feriado marcado a mano (puede estar en el futuro: no borrar) | no es operación |

- Día operado = TP, SL, BE o SP. **Día de SL** para el repaso = `isSLDay(d)`: tipo SL **o** SP con monto negativo.
- `estrategiaCumplida` puede llegar como texto `"true"`/`"false"`: normalizar (ver `anEst()`).
- El calendario abre en el mes del último día con TP/SL/BE/SP que no sea posterior a hoy.

## Repaso estadístico de SL y BE
- Cada SL (y cada BE) se clasifica como **Estadístico** (parte normal del sistema) o **No estadístico** (error evitable).
- Tarjetas en Real: "Repaso SL · No estadísticos" (rojo), SL del mes actual (azul), SL del mes anterior (violeta),
  "No sé si cumplí" (gris) y "Repaso BE · No estadísticos" (amarillo, propia). Un BE sin marcar no cuenta en nada.
- Razones de SL: varias por SL, todas con el mismo peso (no hay razón principal), ids fijos en `user_settings.sl_reasons`.
- "Estadística del mes": la referencia sale sola del historial (meses anteriores, sin No estadísticos); no hay porcentajes manuales.

## Setups
- Un setup por día (`setup_id`), lista en `user_settings.setups` con ids fijos (Setup 1/2 · Alcista/Bajista).
- En el modal del día: dos cuadros, ALCISTA y BAJISTA. Pestaña "Por setup" en Estadísticas.

## Cuentas de fondeo (Real)
- Tabla `fondeo_accounts`: categoría PA/Directa, tamaño, fechas, una sola cuenta activa, `stages` (etapas),
  `risk` (jsonb con las reglas), `withdrawals` (retiros), `max_daily_profit` (ganancia máxima por día manual).
- **No hay ciclo de 30 días** (se eliminó; no reintroducirlo). Los días pertenecen a una cuenta por rango de fechas.
- Etapa: `target` = **balance** a alcanzar (no ganancia), `maxSl`, `allowedSl` (SL permitidos), `ladder` (escalera manual opcional).
- Balance = tamaño + P&L − retiros. El pico usa balances de **cierre de día** (el retiro baja el balance, no el pico).

### Regla de 8 SL de respaldo
Colchón = balance − piso del drawdown. Hay que poder perder **al menos 8 SL** antes de tocar el piso.
Si un SL deja menos de 8 SL de respaldo, aparece un aviso amarillo.

### Piso del drawdown (`drawdownThreshold`)
Valores internos guardados en `risk.ddType` (no cambiarlos) y nombres que se muestran (`DD_TYPE_NAMES` / `DD_MODE_NAMES`):
- `static` = **Estático / fijo (Static / Fixed Drawdown)**: tamaño − drawdown.
- `trailing` = **Trailing sin traba (Trailing Drawdown)**: pico − drawdown (el colchón queda fijo en el drawdown, así que el SL nunca sube).
- `trailing_lock` = **Trailing con traba (Trailing with lock)**: min(tamaño + extra, pico − drawdown).
  `risk.lockExtra` (opcional, 0 por defecto; ej. Top One +100): se traba cuando el balance de cierre llega a
  tamaño + drawdown + extra y el piso queda en tamaño + extra. Solo se guarda si es > 0 y el tipo es con traba.
- El botón "?" del formulario abre la guía de drawdown y el glosario de la ficha (PA y Directa son solo etiquetas).
- **Modo** (`risk.ddMode`): `eod` = Fin de día (EOD · End of Day, por defecto) o `intraday` = Intradía (Intraday). En los dos casos el journal usa el pico de cierre
  (no ve los picos de operaciones abiertas). En intradía muestra un aviso para dejar margen extra.

### SL y TP a usar (`computeRiskState`, función pura)
1. Si la etapa tiene **escalera manual**, manda la manual: SL del último escalón con "desde balance" ≤ balance, con tope en `maxSl`.
2. Si no, **SL del plan** (`buildWithdrawPlan` / `_planCycle`, ver "Plan de retiro" abajo): el SL que llega al
   retiro con menos TP. Si ningún SL deja 8 de respaldo, el más chico, con aviso. Se recalcula solo con el balance.
   El "SL sugerido" viejo solo se muestra con escalera manual.
3. **TP = RR × SL**. **TP que faltan** = (objetivo de la etapa − balance) / TP. **SL que quedan** = colchón / SL.
4. El TP/SL automático de cada día usa el balance al cierre del día anterior (`getFondeoAutoAmounts`).

### Plan de retiro (`buildWithdrawPlan`, `_planCycle`)
Para cada SL permitido s (sin pasar `maxSl`), en el ciclo actual (S = tamaño, o el balance justo después del
último retiro registrado, `accountCycle`; B = balance; F = piso):
- a) Respaldo = (B − F) / s. Menos de 8 → descartado.
- b) TP = RR × s.
- c) K = colchón para retirar = max(`planCushionOf` (respaldo × **SL mínimo aceptable** `slAccept` = 8 × 375 = **3.000**;
  si la cuenta tiene un `planCushion` propio distinto, ej. la Apex 3.600, manda ese), colchón mínimo de la firma `firmMinCushion`).
  Un `planCushion` guardado igual a 8 × `slAccept` o a 8 × `slMin` viejo (sin `slAccept`) se toma como automático (`planCushionIsAuto`).
- d) W = retiro de este ciclo: el **máximo** de ese retiro (estrategia `wdMax`), o 0 si no se sabe.
  Piso después de retirar: con traba tamaño + extra; estático tamaño − drawdown; trailing sin traba: el colchón
  queda en drawdown − W (si es menor que K, no hay retiro posible).
  Balance del hito = max(piso + K + W, S + W, tamaño + `firmMinProfit` si se cargó).
  **G(s) = max(hito − S, ceil(TP / C))** (C = consistencia; sin consistencia, solo lo primero).
- e) **n(s) = ceil((S + G − B) / TP)**. Gana el menor n; empate → menor G; empate → menor s.
  Retiro cuando el balance llegue a S + G; después quedan S + G − W y un colchón de (S + G − W) − piso.
- Si n > máximo de TP de la estrategia (8), aviso. Mínimo de días ganadores con consistencia = ceil(1 / C).
- Con retiros escalonados cargados (`risk.withdrawPlan`, más de uno) se repite el cálculo para los siguientes,
  empezando desde el balance después del retiro anterior. Si no, solo el primero.
- Con escalera manual (Apex) el SL lo pone la escalera (n simulado escalón por escalón) y la comparativa se muestra
  como referencia ("no se usa").
- Consistencia: **Máx. por día = C × G** del ciclo (se evalúa al pedir el retiro; ver "Plan por SL" más abajo).

### Reglas de la firma (bloque "De la ficha de compra", dentro de `risk`)
Todas opcionales: vacías = comportamiento de siempre.
- `dailyLossLimit` (Daily Loss Limit): **SL máx. por día = floor(límite diario / SL)**. Si hoy hay pérdida:
  "Te quedan X de límite diario"; aviso rojo si el día llegó al límite.
- `consistency` (Consistency, en %). Supuesto: **el mejor día no puede superar C% de la ganancia total**.
  - **Máx. por día = C × max(T, P)**: T = G del plan (ganancia hasta el retiro con el SL elegido), P = balance − S
    (desde el inicio o el último retiro). Se usa el mayor para que el máximo no caiga a 0 después de un retiro.
  - Si se carga "Ganancia máxima por día" a mano (en Avanzado), manda la manual ("fijado a mano"), y bloquea guardar etapas
    con un TP mayor. Con consistencia, un TP mayor al máximo solo da un aviso amarillo:
    "necesitás una ganancia total de TP / C".
  - Línea "Consistencia C%: mejor día X = Y% de tu ganancia" (verde si Y ≤ C). En el modal del día, una nota si el día supera el máximo.
- `maxMinis`, `maxMicros`, `maxAccounts`, `firmMinDays`: **ya no se preguntan, no se muestran ni se usan**.
  Si una cuenta vieja los tiene, se conservan al guardar (no borrar datos).

### Formulario de cuentas: "modo básico"
1. **"De la ficha de compra"**: firma (opcional), PA/Directa, tamaño, apodo, fecha (hoy), límite de pérdida diaria,
   drawdown máximo (obligatorio; en una cuenta nueva arranca vacío), modo (EOD/Intradía, con "?") y consistencia.
2. **"De la página de retiros de la firma (podés dejarlo para cuando compres la cuenta)"**, cada pregunta con
   "Todavía no lo sé" y dónde buscarlo: ganancia o colchón mínimo (`firmMinProfit` / `firmMinCushion`),
   cantidad de retiros (`wdCount`) y mínimo/máximo de cada retiro (lista "Retiro 1, 2…" con "+ agregar retiro").
   El retiro 1 va a `firmMin` / `firmMax`; con más de uno se guarda además `withdrawPlan: [{min,max}]`.
   No sé = `null` en `risk` (pisa `RISK_DEFAULTS`); `wdCount` y `withdrawPlan` solo se guardan si se cargan.
   Lo que falte queda "Pendiente" (`firmPendingList`) en Gestionar cuenta, en el plan y en Gestión de riesgo.
3. Vista previa en vivo: la misma tarjeta "Plan de esta cuenta" + línea del drawdown + "Revisá en la web de la firma".
4. **"Avanzado (opcional)"**, plegado: tipo de drawdown y extra de la traba, ganancia máxima por día manual
   (override), RR, colchón a dejar al retirar, etapas, SL permitidos y escalera.
5. Automático (sin preguntar):
   - Tipo de drawdown sin preset = **Trailing con traba +100**, con "Auto · confirmá con tu ficha"
     (`FIRM_FIELD_DEFAULTS`, `DEFAULT_AUTO_KEYS`) y el punto "tipo de drawdown" en "Revisá en la web de la firma".
     `risk.autoKeys` se guarda siempre que haya campos en Auto (con o sin firma).
   - SL permitidos = **Configurar Journal → Cuentas nuevas** (localStorage `trading_default_allowed_sl`, 250/300/450/500/600).
   - **Etapas sugeridas** (`suggestStagePlan`): una etapa "Retiro N" por ciclo del plan (target = balance del retiro),
     `suggested: true` ("Sugerida (editable)") hasta que se edite; se recalculan solas mientras no se toquen
     (`stagesAuto`). "↺ Volver a sugerir etapas" las rehace. Ver "Etapas sugeridas en vivo" más abajo.
   - Colchón a dejar al retirar = respaldo × SL mínimo aceptable (8 × 375 = 3.000) (`cushionAuto`).
   - RR de una cuenta nueva = el de la estrategia (2).
6. **Tarjeta "Plan de esta cuenta"** (`planCardBodyHTML`, Gestionar cuenta y vista previa): fases ("Fase 1 · ahora:
   usá SL … hasta que el balance llegue a … (unos n TP). Máximo X SL y +Y por día"), "Retiro N de M: … podés retirar
   el máximo … y te quedan K de colchón", "Por qué este SL", días ganadores mínimos, avisos, tabla
   **"Comparativa de SL"** (`slCompareHTML`: respaldo, TP, ganancia necesaria, TP necesarios y motivo) y pendientes.
7. Tarjeta **"Contratos · SL c/u"** (`contractsCardHTML`): lista vertical azul (azul de "SL · mes actual"), una fila por
   contrato 1–4 con SL ÷ N (TP ÷ N en gris chico) y "Riesgo total X siempre"; sale de `rs.sl` / `rs.tp` de la etapa actual,
   solo con cuenta con plan, solo muestra. Va en el **margen izquierdo** (`#contractsSide`, absoluta, alineada arriba con
   el panel, sin TP) si hay lugar (`placeContractsCard`: ≥ 136 px libres, hoy solo en ~1920 px); si no, **dentro del panel
   debajo de RR** (nota al costado para no sumar alto).
   **Colores de Gestión de riesgo: rojo/verde solo para resultados (P&L) y advertencias reales, nunca para contadores de
   lo que queda.** "SL que quedan": neutro con respaldo ≥ 8, ámbar entre 5 y 8, rojo < 5. "TP que faltan" y los montos
   de "Hoy:" (faltan para el máximo, quedan para el límite): neutros.
   También en Gestión de riesgo: línea **"Hoy:"** y línea del retiro ("Retiro 1: cuando el balance llegue a X retirá el máximo…").

### Firma (presets) y dependencias del formulario
- Selector **"Firma" (opcional)** arriba de "De la ficha de compra"; `FIRM_PRESETS` en `index.html`. **Solo reglas verificadas en la
  ayuda oficial de la firma**, con la URL y la fecha en un comentario. Lo no verificado no se autocompleta (queda vacío).
  Verificado el 22/12/2026:
  - **Top One: por ahora solo se usan cuentas Directas (Ignite).** Ignite es el único programa que se ofrece para cuentas nuevas y viene elegido por defecto con Tipo de cuenta = Directa. Las cuentas de fondeo (PA) de Top One se agregarán más adelante si hace falta. Instant Sim Funded quedó oculto (`hidden: true`; no se borró por si una cuenta guardada lo usa: esa cuenta lo sigue viendo al editarla).
  - **Top One Futures · Instant Sim Funded** (Directa, oculto para cuentas nuevas): EOD (corte 5 pm Nueva York), trailing con traba +100.
    Drawdown 25K 1.000 · 50K 2.000 · 100K 4.000 · 150K 5.250 (montos "2.0", tabla oficial; 150K no es 4%).
    Límite diario 625 / 1.250 / 2.500 / 3.000 · consistencia 20%. Contratos y cuentas máximas: sin dato.
  - **Top One Futures · Ignite Instant Funding** (Directa por decisión de Benja; la página no dice PA ni Directa), **solo 100K**
    (fuente: intercom.help/top-one-futures … 12671168-ignite-accounts-overview, página del 9 Nov 2026):
    drawdown 4.000 EOD trailing con traba +100 (104.100 → piso 100.100; también se traba tras el 1.er retiro),
    límite diario 2.000 "soft" (pausa el día, vuelve 6 pm ET), consistencia 15% de la ganancia total,
    ganancia mínima 5.000 y en los siguientes 5% del balance después del último retiro (`risk.firmMinProfitNextPct`,
    a confirmar), retiro 250–1.500, 3 retiros (la página no pone tope: a los 3 el equipo de riesgo revisa y puede
    pasar a live). Colchón exigido y corte del día 5 pm ET: no figuran. Contratos 5 minis / 50 micros: solo texto.
    Al elegirlo completa también las preguntas de retiro (Auto) y tilda traba, límite diario y consistencia
    (`checksOn`), marca el límite diario "soft" (`dllSoft`) y pone la nota de retiros (`wdNote`). Lo ambiguo (5% fijo o
    sobre el balance nuevo; si la consistencia se reinicia) ya no va en la lista: lo preguntan las "Preguntas del plan".
    Plan con la lista 250/300/375/450/500/600: SL 375, retiro 1 en 105.000 (ver "Plan por SL").
    Reparto 90/10 (`payoutSplit` → `risk.payoutPct` 90) y cierre de operaciones 4 pm ET: verificados en la misma página.
    Es un **preset completo** (`complete: true`, ver abajo). La consistencia con reinicio tras cada retiro es un
    **supuesto conservador, no confirmado oficialmente** (el artículo no lo aclara).
  - **Topstep · XFA** (PA): EOD trailing que se traba en el balance inicial (extra 0). 50K 2.000 · 100K 3.000 · 150K 4.500.
    Máx. 5 cuentas. Límite diario opcional (al comprar) y consistencia según el camino de retiro → no se completan.
  - **Tradeify** (Growth, Select Flex, Select Daily = PA; Lightning sin PA/Directa): EOD trailing con traba +100;
    drawdown por programa y tamaño, sacado de su tabla oficial de balance que dispara la traba.
  - **Apex y My Funded Futures: sin preset** (no se pudo verificar). "Otra / no sé" no completa nada.
- Cada campo completado por la firma muestra **"Auto · confirmá con tu ficha"**. Si lo editás a mano, pierde la etiqueta
  y manda lo tuyo (aunque cambie el tamaño). Al cambiar el tamaño se recalcula lo que sigue en Auto; si no hay dato para ese tamaño, se vacía.
- Se guarda en `risk` solo si se usó: `firm`, `program`, `autoKeys`, `checks`. Las cuentas sin firma (Apex) quedan igual.
- Notas según tipo y modo (en Avanzado, debajo del tipo): Estático → piso fijo en tamaño − drawdown (EOD/intradía no lo cambian);
  Trailing sin traba → "El colchón nunca supera el drawdown: el SL no va a poder subir"; Trailing con traba → balance
  que dispara la traba y piso trabado; Intradía → aviso de ganancias abiertas que el journal no ve.
- Lista **"Revisá en la web de la firma"** al final de la vista previa, con "confirmado": tipo de drawdown (si lo puso el journal, sin preset) o traba, límite diario
  (si hay), consistencia (si hay), hora de corte (si es EOD) y, siempre, requisitos de retiro en la página de retiros.

### Preset verificado completo = formulario sin preguntas (`_isCompletePreset`)
- Un programa con `complete: true` (por ahora solo Top One · Ignite 100K) **no pregunta las reglas**. El formulario
  muestra solo: Firma y Programa, Apodo, Fecha de inicio, la tarjeta de solo lectura **"Reglas de esta cuenta"**
  (`_presetRulesCardHTML`, armada con los valores del borrador), el plan con la tabla de etapas y "Crear cuenta".
- Todo lo demás (tipo de cuenta, tamaño, ficha, página de retiros con "Todavía no lo sé", notas, las preguntas del plan,
  "Ajustes de estrategia" y "Editar etapas" con máximo por día, colchón, SL permitidos y escalera) va plegado en
  **"Editar reglas"**: cambia solo esa cuenta, nunca el preset.
- Sin los cartelitos "Auto · confirmá con tu ficha", sin la lista "Revisá en la web de la firma" y sin el campo
  "Traba extra" (viene del preset). La escalera vacía no se muestra.
- Al elegirlo (`_completePresetDefaults`): tamaño = el único verificado (100.000), preguntas del plan respondidas
  (5% del balance después del retiro; consistencia que se reinicia) y `planStages` 5. Si se cambia a otra firma, se sacan.
- Cuenta manual o firma sin preset completo: **todo como antes** (formulario completo, preguntas, "Revisá en la web").
  El texto de la traba extra es: "Cuánto por encima del balance inicial queda fijo el piso cuando se traba. Top One: 100.
  0 = se traba exactamente en el balance inicial".

### Etapas del plan: 5 retiros (`risk.planStages`)
- Con `planStages` el plan calcula esa cantidad de ciclos aunque la firma permita menos (5 por defecto con preset
  completo y en la plantilla Ignite; editable en "Ajustes de estrategia"). Los ciclos de más llevan `extra: true` y la
  marca "solo si después de la revisión de riesgo te dejan seguir en sim". **Sin el dato (cuentas viejas, Apex,
  cuentas manuales) el plan sigue como antes** (hasta los retiros de la firma).
- Tabla **"Etapas del plan"** (`planStagesTableHTML`): etapa, parte de, SL/TP, objetivo, ganancia, TP, retiro (y lo que
  cobrás con `payoutPct`), queda y colchón; totales de TP, semanas y cobrado ("mínimo teórico, sin contar los SL").
- Las etapas sugeridas son 5 y se recalculan solas hasta que se edite alguna.
- Ignite 100K verificado (22/12/2026, colchón 8 × 375 = 3.000): 1) 375/750 → **105.000** (+5.000, 7 TP) queda 103.500
  (colchón 3.400 = 9 SL de 375; nota gris "SL 450 desde un balance de 103.700") · 2) 375/750 → 108.675 (5% de 103.500)
  queda 107.175 · 3) 450/900 → 113.175 (900 ÷ 15% = 6.000) queda 111.675 · 4) 117.675 → 116.175 · 5) 122.175 → 120.675.
  Total 35 TP, ≈ 17,5 semanas a 2 TP por semana, 7.500 brutos = 6.750 cobrados.
- Objetivo de cada etapa = max(ganancia mínima de la firma (5% en los siguientes), TP ÷ consistencia,
  piso + 8 SL mínimos aceptables + retiro máximo − inicio). Se retira el máximo (1.500) mientras el colchón lo permita.

### Etapas sugeridas en vivo (nunca se guardan calculadas)
- En cuentas con plan nuevo (`_liveStagesEligible`: `risk.strategy`, `risk.firm` o `risk.planStages`) las etapas
  "Sugerida" **no se guardan**: `storedStages` las saca al guardar y `applyLiveStages` las arma en memoria con el plan
  (desde el último retiro registrado). Se guardan solo las **"Editada"** (`suggested: false`) y las cumplidas.
- Si editás una etapa (o agregás una), todo el juego pendiente pasa a "Editada" y se guarda tal cual;
  "↺ Volver a sugerir etapas" vuelve al plan en vivo. En la lista se ve "Sugerida" o "Editada".
- Migración (`migrateStoredSuggestedStages`, al cargar): las cuentas elegibles con sugeridas guardadas se vuelven a
  guardar sin ellas (solo cambia `stages`). La Apex no es elegible: sus etapas quedan como están.

### Eliminar cuenta = papelera (recuperable)
- "Eliminar cuenta" (activa o cerrada) guarda en `risk.deletedAt` (fecha) y `risk.deletedPrev` (estado, fin, motivo).
  Sin SQL y sin borrar nada. Una activa queda cerrada con fin = hoy (la base deja una sola activa).
- La eliminada no aparece en ningún lado (`_deletedAccounts`, fuera de `_fondeoAccounts`): sus días siguen en "Total".
- "Papelera" al final de Gestionar cuenta: nombre, tamaño, fecha y "Recuperar" (la deja exactamente igual; si era
  la activa y hay otra activa, pide cerrar esa primero). No hay borrado definitivo. Las plantillas no se tocan.
- Sin ninguna cuenta: "No tenés cuentas. Creá una" con el botón de cuenta nueva.

### Pasar a live (por ahora solo una etiqueta)
- "Pasar a live" / "Volver a sim" en Gestionar cuenta (y enlace chico en la nota "Después del retiro N" si `wdNote` habla
  de live). Guarda `risk.live = { since, rules: null }` (`rules` queda para las reglas de live futuras); al volver a sim
  se guarda el período en `risk.liveHistory`. **No cambia ningún cálculo**: solo la etiqueta "LIVE" junto al nombre
  (panel, encabezado del calendario, modal del día, Gestionar cuenta, Análisis). Top One: aviso informativo en la confirmación.

### Estrategia de retiro y cuenta en borrador
- **Mi estrategia de retiro** (Configurar Journal, global, localStorage `trading_withdraw_strategy`; sin columna en
  Supabase): **SL mínimo aceptable 375** (`slAccept`; colchón al retirar = respaldo × este SL), respaldo 8 SL (= `MIN_SL_BACKUP`),
  TP:SL 2:1 (RR de cuentas nuevas), máximo 8 TP para llegar al retiro, **retirar siempre el máximo** (`wdMax`, casilla).
- **Cuenta en borrador**: se puede guardar con las preguntas de retiro sin responder (el drawdown sigue siendo
  obligatorio). En Gestionar cuenta: "Faltan datos de la firma" con cada dato "Pendiente" y la línea "Para retirar: …".
  El plan supone un retiro de 0 y solo la regla de colchón hasta que se carguen.
- La Apex no tiene `wdCount`: muestra "Cantidad de retiros" como pendiente; su retiro sale en 55.100
  (50.000 + 3.600 + retiro máximo 1.500). Sus números de riesgo no cambian (manda su escalera manual).

### Retiros (no cambiar sin pedido)
La firma habilita retiros desde `firmMinProfit`, entre `firmMin` y `firmMax`, dejando `firmMinCushion`.
Plan de Benja: dejar `planCushion` de colchón al retirar.

### Plantillas de cuenta
- Plantilla = datos de la firma + "Ajustes de estrategia" (+ etapas propias si no son sugeridas). Se guardan en
  **Supabase** `user_settings.account_templates` = `{ v: 1, items: [...] }` (script **013_account_templates.sql**;
  si falta la columna, la precargada anda igual y guardar avisa "Falta correr el script 013"). Nada en localStorage.
- Precargada en el código (`TEMPLATE_BUILTINS`): **Top One · Ignite Instant Funding 100K** (`tpl_topone_ignite_100k`,
  apodo base "Ignite 100K", Directa, `maxSame` 10), con la fuente en un comentario. Si se actualiza, se guarda en la
  nube con el mismo id y manda la editada ("Volver a la original" la borra).
- "+ Nueva cuenta" abre la vista `newpick`: plantillas ("Usar") o "Cuenta manual" (vista `manual` = formulario de siempre).
- En cada cuenta (activa o cerrada): **"Guardar como plantilla"** (vista `savetpl`, con nombre) y **"Crear otra cuenta igual"**
  (copia la configuración, nunca historial, retiros ni balance). Numeración "Ignite 100K #1, #2…" por familia
  (`risk.templateId` o mismo apodo base); aviso al llegar a `maxSame`. **El journal sigue con una sola cuenta activa**:
  para guardar la copia hay que cerrar la actual.
- Editar una cuenta cambia solo esa cuenta. Si quedó distinta de su plantilla, aparece "Actualizar la plantilla con
  estos cambios" (con confirmación; las cuentas ya creadas no cambian).
- Campos nuevos en `risk` (solo si se usan): `templateId`, `maxSame`, `dllSoft` (límite diario "soft"), `wdNote`
  (nota de la cantidad de retiros), `notes`, `answers` (respuestas a las preguntas del plan), `strategy`,
  `payoutPct` (% que cobrás de cada retiro), `planStages` (etapas del plan), `deletedAt` / `deletedPrev` (papelera)
  y `live` / `liveHistory` (etiqueta LIVE).

### Ajustes de estrategia por cuenta (`risk.strategy`, `accountStrategy`)
- `{ allowedSl, backup, slAccept, wdMax, tpPerWeek? }` (`slMin` / `slIdeal` viejos se conservan si ya estaban, pero
  no se usan para el colchón); lo que falta sale de "Mi estrategia de retiro" global.
  RR sigue en `risk.rr`. Panel "Ajustes de estrategia" en el formulario (cambiar algo recalcula la vista previa).
- Se guarda en cuentas nuevas, copias y plantillas; en una cuenta vieja (Apex) **solo si se toca el panel** (así queda igual).
- SL permitidos por defecto: **250/300/375/450/500/600** (`STRATEGY_SL_DEFAULT`).
- TP por semana (`tpPerWeekFor`): el cargado; si no, la frecuencia real de TP de la cuenta; sin historial, 2.
  Plazo = n TP ÷ TP por semana ("mínimo teórico, sin contar los SL").

### Plan por SL (reglas de la tarea 8)
- La consistencia se evalúa **al pedir el retiro**: máximo por día = C × G (G = ganancia objetivo del retiro).
  No se descarta un SL porque su TP pase C × ganancia mínima: G sube a TP / C.
- G(s) = max(ganancia mínima de la firma, piso + K + retiro máximo − inicio, TP / C); n = ceil(G / TP); menor n → menor G → menor s.
- **Retiro recomendado** = min(máximo de la firma, balance − piso − K) (`rs.recWithdraw`; en cada ciclo `recAtFirm`).
  Ignite: con 105.000 → 1.500 (quedan 103.500, colchón 3.400).
- Fases con "Por qué": (a) armar la ganancia del retiro 1; (b) retirar (con traba el piso queda fijo, cambia el colchón);
  (c) ciclos siguientes con la regla del % (`firmMinProfitNextPct`); (d) "Después del retiro N: `wdNote`";
  (e) después del primer retiro, nunca SL menor que el SL mínimo aceptable (`slAccept`).
- **Preguntas del plan** (`PLAN_QUESTIONS`, respuesta en `risk.answers`): `nextProfit` (pct / fixed) y `consReset`
  (cycle / total). Sin responder, se usa la opción por defecto y se avisa. Nada de "preguntale a Claude Code".
- Avisos (no bloqueos): n > máximo de TP, respaldo < 8, TP que rompería la consistencia con la G objetivo.
- Ignite 100K verificado: SL 375 → TP 750, G 5.000, n 7 (gana por menor G); 450 → 6.000, 7; 500 → 6.667, 7;
  300 → 9; 250 → 10; 600 afuera (respaldo 6,7). Retiro 1 en 105.000; ciclo 2: 5% de 103.500 = 5.175 → SL 375, 108.675.

## Cuenta real actual
Apex **PA 50k** desde el 20 Nov 2026: drawdown 2.000 trailing con traba, RR 2, escalera manual
(desde 50.000 SL 250 · desde 52.400 SL 300 · desde 53.600 SL 450, SL máx 450),
ganancia máxima por día +2.500 (manual). Las reglas se editan desde el modal "Cuentas de Fondeo", no en el código. Cualquier cambio tiene que dejar sus números exactamente iguales.
