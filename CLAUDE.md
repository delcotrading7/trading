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
2. Si no, **SL automático** (`pickPlanSl`): el mayor SL permitido (sin pasar `maxSl`) que cumple
   a) respaldo ≥ 8 SL con el colchón actual y b) TP = RR × SL ≤ máximo por día de la consistencia (si hay).
   Si ninguno cumple a y b, el más chico, con aviso. c) TP que faltan para el hito de retiro ≤ máximo de TP de la
   estrategia: solo avisa (pide un SL más grande, que a/b no dejan) y dice con qué regla choca el SL siguiente.
   Se recalcula sola cuando cambian el balance o el piso. El "SL sugerido" viejo solo se muestra con escalera manual.
   En Gestionar cuenta se ve una tabla de solo lectura (`autoLadderFor`): desde qué balance se usa cada SL
   (supone pico = balance).
3. **TP = RR × SL**. **TP que faltan** = (objetivo de la etapa − balance) / TP. **SL que quedan** = colchón / SL.
4. El TP/SL automático de cada día usa el balance al cierre del día anterior (`getFondeoAutoAmounts`).

### Reglas de la firma (formulario "Reglas de la firma (copiá la ficha)", dentro de `risk`)
Todas opcionales: vacías = comportamiento de siempre.
- `dailyLossLimit` (Daily Loss Limit): **SL máx. por día = floor(límite diario / SL)**. Si hoy hay pérdida:
  "Te quedan X de límite diario"; aviso rojo si el día llegó al límite.
- `consistency` (Consistency, en %). Supuesto: **el mejor día no puede superar C% de la ganancia total**.
  - T = ganancia en el **hito de retiro mínimo aceptable** (balance del hito − tamaño), porque la consistencia
    se revisa al retirar; sin hito, objetivo de la etapa − tamaño. P = balance − tamaño (con retiros descontados).
  - **Máx. por día = C × max(T, P)**. Se usa el mayor de los dos para que el máximo no caiga a 0 después de un retiro.
  - Si se carga "Ganancia máxima por día" a mano, manda la manual ("fijado a mano"), y bloquea guardar etapas
    con un TP mayor. Con consistencia, un TP mayor al máximo solo da un aviso amarillo:
    "necesitás una ganancia total de TP / C".
  - Línea "Consistencia C%: mejor día X = Y% de tu ganancia" (verde si Y ≤ C). En el modal del día, una nota si el día supera el máximo.
- `maxMinis`, `maxMicros`, `maxAccounts`: informativos (se muestran, no entran en cálculos).
- Vista previa "Así queda con estas reglas" al final del formulario.

### Crear una cuenta: modo rápido
1. Arriba del formulario van solo los datos de la **ficha de la firma**: PA/Directa, tamaño, apodo, fecha,
   límite de pérdida diaria, drawdown, modo, tipo (+ traba), consistencia, contratos y cuentas máximas.
   En una cuenta nueva el drawdown arranca vacío (se copia de la ficha).
2. Todo lo demás está en **"Avanzado (opcional)"**, plegado: ganancia máxima por día manual, RR (2), colchón a
   dejar al retirar, retiros de la firma (con el aviso de que están en la página de pagos), etapas y escalera.
3. Automático mientras no se toque en Avanzado (flags del borrador `stagesAuto` / `cushionAuto`):
   - SL permitidos = valor global de **Configurar Journal → Cuentas nuevas** (localStorage
     `trading_default_allowed_sl`, por defecto 250/300/450/500/600; no hay columna en Supabase).
   - **Etapas sugeridas** (`suggestStagePlan`): "Hacer colchón" hasta el primer cambio de SL de la escalera
     automática, "Colchón completo" hasta el último cambio (si hay más de uno), solo los que pasan ANTES del retiro,
     y "Retiro" = **hito de retiro mínimo aceptable** (la nota muestra el ideal). Sin hito (trailing sin traba con
     poco drawdown): como antes, colchón completo + retiro máximo de la firma.
     Una cuenta guardada con todas sus etapas sugeridas y sin tocar se sigue recalculando al editarla.
     Cada una se guarda con `suggested: true` ("Sugerida (editable)") hasta que se edite.
     "↺ Volver a sugerir etapas" las rehace usando el SL máximo y los SL permitidos de la etapa 1.
   - Colchón a dejar al retirar = respaldo × SL mínimo aceptable de la estrategia (8 × 450 = 3.600), editable.
   - RR de una cuenta nueva = el de la estrategia.
4. Vista previa "Así queda con estas reglas" y, en Gestionar cuenta, la tarjeta **"Plan de esta cuenta"**
   (`planPartsFor`): SL y respaldo, TP, SL por día, corte por consistencia, próximo SL, objetivo y TP que faltan.
5. En Gestión de riesgo, línea **"Hoy:"**: SL/TP automáticos de hoy, cuánto falta para el máximo del día
   y cuánto queda del límite de pérdida diaria.

### Firma (presets) y dependencias del formulario
- Selector **"Firma" (opcional)** arriba de las reglas; `FIRM_PRESETS` en `index.html`. **Solo reglas verificadas en la
  ayuda oficial de la firma**, con la URL y la fecha en un comentario. Lo no verificado no se autocompleta (queda vacío).
  Verificado el 22/12/2026:
  - **Top One Futures · Instant Sim Funded** (Directa): EOD (corte 5 pm Nueva York), trailing con traba +100.
    Drawdown 25K 1.000 · 50K 2.000 · 100K 4.000 · 150K 5.250 (montos "2.0", tabla oficial; 150K no es 4%).
    Límite diario 625 / 1.250 / 2.500 / 3.000 · consistencia 20%. Contratos y cuentas máximas: sin dato.
  - **Topstep · XFA** (PA): EOD trailing que se traba en el balance inicial (extra 0). 50K 2.000 · 100K 3.000 · 150K 4.500.
    Máx. 5 cuentas. Límite diario opcional (al comprar) y consistencia según el camino de retiro → no se completan.
  - **Tradeify** (Growth, Select Flex, Select Daily = PA; Lightning sin PA/Directa): EOD trailing con traba +100;
    drawdown por programa y tamaño, sacado de su tabla oficial de balance que dispara la traba.
  - **Apex y My Funded Futures: sin preset** (no se pudo verificar). "Otra / no sé" no completa nada.
- Cada campo completado por la firma muestra **"Auto · confirmá con tu ficha"**. Si lo editás a mano, pierde la etiqueta
  y manda lo tuyo (aunque cambie el tamaño). Al cambiar el tamaño se recalcula lo que sigue en Auto; si no hay dato para ese tamaño, se vacía.
- Se guarda en `risk` solo si se usó: `firm`, `program`, `autoKeys`, `checks`. Las cuentas sin firma (Apex) quedan igual.
- Notas según tipo y modo (debajo de los selectores): Estático → piso fijo en tamaño − drawdown (EOD/intradía no lo cambian);
  Trailing sin traba → "El colchón nunca supera el drawdown: el SL no va a poder subir"; Trailing con traba → balance
  que dispara la traba y piso trabado; Intradía → aviso de ganancias abiertas que el journal no ve.
- Lista **"Revisá en la web de la firma"** al final de "Así queda", con "confirmado": traba (si hay traba), límite diario
  (si hay), consistencia (si hay), hora de corte (si es EOD) y, siempre, requisitos de retiro en la página de pagos.

### Estrategia de retiro, hitos y cuenta en borrador
- **Mi estrategia de retiro** (Configurar Journal, global, localStorage `trading_withdraw_strategy`; sin columna en
  Supabase): SL mínimo aceptable 450, SL ideal 600, respaldo 8 SL (= `MIN_SL_BACKUP`), TP:SL 2:1 (RR de cuentas
  nuevas), máximo 8 TP para llegar al retiro. Con los valores por defecto la Apex da lo mismo que siempre.
- **Hitos de retiro** (`withdrawMilestones`): balance para retirar = max(piso + colchón + retiro mínimo,
  tamaño + ganancia mínima de la firma si está cargada), y nunca menos que tamaño + retiro mínimo.
  - Colchón: mínimo aceptable = `risk.planCushion` (por defecto 8 × 450 = 3.600); ideal = 8 × SL ideal (4.800).
    El ideal no se muestra si el SL máximo de la etapa es menor al SL ideal.
  - Piso = el más alto que puede tener después del retiro: con traba tamaño + extra (muchas firmas traban en el
    primer retiro); estático tamaño − drawdown; trailing sin traba: después de retirar W el colchón queda en
    drawdown − W, así que solo hay hito si drawdown ≥ colchón + W.
  - Se muestra "Retirá cuando el balance llegue a X (colchón para SL 450); ideal Y (SL 600)" en el plan, la vista
    previa y Gestión de riesgo, más "Faltan N TP para el retiro".
- **Preguntas "Para retirar"** (página de pagos de la firma), fuera de Avanzado, cada una con "Todavía no lo sé":
  ganancia mínima (`firmMinProfit`), retiro mínimo (`firmMin`) y días operados (`firmMinDays`, informativo).
  No sé = `null` en `risk` (pisa el valor de `RISK_DEFAULTS`); `firmMinDays` solo se guarda si se cargó.
  Las cuentas viejas (Apex) conservan sus valores.
- **Cuenta en borrador**: se puede guardar con esas preguntas sin responder (el drawdown sigue siendo obligatorio).
  En Gestionar cuenta: "Faltan datos de la firma" con cada dato "Pendiente" y la línea "Para retirar: …";
  en el modal de retiro la firma figura "pendiente". El plan usa solo la regla de colchón hasta que se carguen.

### Retiros (no cambiar sin pedido)
La firma habilita retiros desde `firmMinProfit`, entre `firmMin` y `firmMax`, dejando `firmMinCushion`.
Plan de Benja: dejar `planCushion` de colchón al retirar.

## Cuenta real actual
Apex **PA 50k** desde el 20 Nov 2026: drawdown 2.000 trailing con traba, RR 2, escalera manual
(desde 50.000 SL 250 · desde 52.400 SL 300 · desde 53.600 SL 450, SL máx 450),
ganancia máxima por día +2.500 (manual). Las reglas se editan desde el modal "Cuentas de Fondeo", no en el código. Cualquier cambio tiene que dejar sus números exactamente iguales.
