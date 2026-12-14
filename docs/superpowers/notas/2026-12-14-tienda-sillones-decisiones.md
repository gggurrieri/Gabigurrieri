# Tienda DEM — decisiones tomadas durante la ejecución y pendientes conocidos

Registro de la ejecución del plan (rulings = decisiones del coordinador, con su costo si fueran incorrectas). Copiado del ledger antes de borrar el espacio de trabajo.

## Decisiones (Rulings)

- Ruling A: Task 3 adds `zonasEjemplo` (CABA 1000-1499 $25000 3d, GBA 1600-1999 $40000 5d) to tests/fixtures.mjs; Task 10 imports it — avoids duplication — low cost if wrong.
- Ruling B: Task 9 wires header counter and ficha "Agregar al carrito" — plan says "hasta entonces" — none.
- Ruling C: copiar-compartido copies the listed lib files that exist; compartido.test compares only those (by list), ignoring other _shared files like email.mjs — otherwise test fails by design — none.
- Ruling D: Supabase-dependent steps (Task 4 step 5 apply, Task 11 deploy+e2e-pago, e2e-admin of 13-15) are written and env-gated; execution deferred until user authorizes creating project `dem-tienda-dev` — creating cloud resources is a stop-and-ask — those tests unverified until then.
- Ruling E: Task 16 skipped (blocked, plan marks ⛔). Task 17 script written; its checklist steps need the user.
- Ruling F: test command is `node --test "sillones/tests/*.test.mjs"` (dir form fails on Node 22) — plan updated in 1 commit — none.
- Ruling G: puerta check uses opcion.profundidad (not chaise) for esquineros — esquineros se entregan en módulos; plan verbatim — if wrong, a chaise could be reported as passing a narrow door.
- Ruling H: config (incl. cbu_alias) public-readable is acceptable — the CBU/alias is shown to buyers at checkout anyway — if wrong, move cbu_alias to a server-only response.
- Ruling I (Task 4, plan-mandated finding): panel policies `to authenticated using (true)` let any self-registered user read PII — spec antiobjetivo/security wins over plan text: add `admins(user_id)` table + `es_admin()` security definer function; all panel/storage-write policies require es_admin(). Cost if wrong: one extra table to seed with the panel user.
- Ruling J: use explicit FK hints in PostgREST embeds now; real verification still in deferred Step 5.
- Ruling L (Task 8): consultas schema gets estado (nueva|cotizada|ganada|perdida) + telefono, email, tela, cp, foto_path, drop atendida — edited in 0001 directly since it was never applied anywhere — cost: none.
- Ruling M (Task 8): customer home photos go to a PRIVATE bucket `consultas` (admin-only read via signed URLs), not public `fotos` — privacy — cost: panel needs signed URLs (Task 15).
- Ruling N (Task 10): only pendiente_pago → pagado. aprobado on cancelado/arrepentido → keep, alerta pago_en_pedido_cancelado; aprobado on pagado/en_fabricacion/enviado/entregado → keep, new alerta 'pago_duplicado'. Rechazado/pendiente never change states other than staying. — spec antiobjetivo — cost: one extra alert value (schema alerta is free text).
- Ruling O (Task 10): recalcularPedido throws 'medio_invalido' / 'entrega_invalida' for unknown values; identical lines merged, merged cantidad > 5 → 'cantidad_invalida'; missing/NaN descuento pct with transferencia → 'config_invalida'.
- Ruling P (Task 10): verificarNotificacion returns valida:false unless resultado ∈ {aprobado,rechazado,pendiente} and monto is a non-negative integer; cart revisarCarrito aligns to publicado !== true.
- Ruling Q (Task 11): accept resultado_pago column, version-based optimistic concurrency, unique pago_ref, cart emptied on pagado for tarjeta; non-atomic webhook residual risk logged (Postgres RPC would close it) — deferred to final review.
- Ruling R (Task 11): production email provider deferred — needs DEM's account/credentials; go-live blocker enforced by Task 17 verificar-publicacion (fails if email not configured) — cost if wrong: none before go-live.
- Ruling S (Task 11): ambiguous-commit fix = idempotent recognition (order already pagado, resultado_pago='aprobado', same pago_ref and monto → no alert) + `email_pagado_enviado` flag so the confirmation email is sent on retry if not yet sent; Postgres RPC deferred.
- Ruling T (Task 11): simulado allowed only when ENTORNO==='desarrollo' (fail closed).
- Ruling U (Tasks 13-15): panel data layer `js/admin/datos-admin.mjs` with two implementations — Supabase and a demo one (localStorage seeded from demo/catalogo.json + fake pedidos/consultas) selected like datos.mjs; e2e-admin runs in demo mode locally (no login in demo, shows "Modo demostración"), Supabase-mode e2e stays env-gated. — lets the panel be tested here and previewed by the user — cost: one extra adapter.
- Ruling V (Task 13): Supabase guardarModelo becomes one Postgres function public.guardar_modelo(p jsonb) (security invoker, so RLS/es_admin still apply; execute granted to authenticated only) running upsert-then-delete-sobrantes in a single transaction — closes the shopper-visible window — cost: SQL to maintain.
- Ruling W: Safari/iOS canvas can't encode webp → comprimirImagen falls back to image/jpeg when toBlob returns non-webp, path extension follows type — owner uploads from iPhone are the main use case; spec's webp is a size goal, not a format contract — cost if wrong: some photos stored as jpeg (slightly bigger).
- Ruling X: Task 15 e2e step 'pedido creado con e2e-pago' → no Supabase exists, so demo admin store seeds sample pedidos (incl. one with alerta, one arrepentido) and consultas; e2e-admin demo covers list/entregado/zones/cuotas; Supabase variant env-gated like e2e-pago — cost if wrong: Supabase panel path unverified until dev project exists.
- Ruling Y: keep the "Ya lo revisé" extra but make it non-destructive — alerta text kept, add alerta_revisada_en/alerta_revisada_por (migration unapplied, edit 0001), confirm dialog, guarded by .eq('alerta', shown) — owner needs a way to acknowledge refund alerts; history preserved — cost if wrong: two extra columns.
- Ruling Z: Task 17 executes only Steps 1 & 6 (script + README, script must fail today listing pendientes); Steps 2–5 (checklist, real controlled payment, exit 0, Tiendanube cut-over) need the user, Nave account and prod Supabase → recorded as go-live checklist in README; script also fails when salud reports email:false (Ruling R) and when Nave connector is not implemented (Task 16 blocked) — cost if wrong: none, additive checks.
- Ruling AA: I8 → add "oculto" listing flag distinct from publicado (published-but-unlisted: reachable by direct link, excluded from catalog/inicio), so the go-live test product is purchasable but invisible — cost if wrong: one extra column + filter.
- Ruling AB: I9 → fix email copy so it promises nothing unimplemented; add merchant notice for new transfer orders via existing email helper; transfer-confirmed customer email deferred to go-live with the email provider (README pendiente) — cost if wrong: customer learns of transfer confirmation by WhatsApp/manual contact.
- Ruling AC: I6 → window counts from entregado_en when present; undelivered orders are always within term (spec/Ley 24.240 art. 34) — cost if wrong: accepting some late withdrawals.
- Ruling AD: I7 → panel can mark arrepentimiento atendido and reverse a mistaken arrepentido back to its previous estado with confirm + record — cost if wrong: admin can undo a legit withdrawal (audited).
- Ruling AE: N1 parked, load-bearing for Task 16 — esMismoPago's ref check is vacuous (order found by pago_ref); Task 16 must confirm Nave charges a pago_ref at most once or pass provider payment id and compare it — cost if wrong: a real second charge on same ref goes unalerted after pagado.
- Task 7: minor (deferred): precioCombinacion.precioAnterior excludes tela recargo → badge understated/hidden with surcharge tela — Ruling K: should be opcion.precioAnterior + recargo (fix in final wave, lib/precio.mjs + test); ¿Entra? relies on native validation only, decimals rejected (step=1); no e2e for disabled combo in ficha; iniciar() ~245 lines; demo has no aMedida model (Task 8 sets one); chaise drawing left label clipped at 390px.

## Observaciones menores diferidas (minor deferred)

- Task 2: minor (deferred): dibujo h=2*pad+C assumes chaise ≥ profundidad; label overflows strip for profundidad < ~65cm.
- Task 3: minor (deferred): cotizarEnvio first zone wins on overlap — validated in Task 15 (#envios no solapamientos); duplicated assertions in envio tests.
- Task 4: minor (deferred): authenticated non-admins can nextval pedidos_numero_seq; prod with empty supabaseUrl falls back to demo silently (Task 17 verificar-publicacion catches); PostgREST hints + esm.sh @2.45 unverified (deferred Step 5); obtenerDatos selection untested.
- Task 5: minor (deferred): montarLayout no try/catch → no legal footer if datos fails; skip link not shown on focus; footer/menu links <44px; inicio hardcodes cuotas text (use textoCuotas); WhatsApp number not stripped to digits; dataFiscalUrl not scheme-checked; empty cuit prints "· CUIT "; e2e doesn't assert footer hrefs/QR.
- Task 6: minor (deferred): precioAnteriorDesde pricing logic lives untested in catalogo.mjs (move to lib); price inputs step=1000 blocks 1500; no min>max guard; e2e plural assertion loose, no junk-URL e2e.
- Task 7: minor (deferred): precioCombinacion.precioAnterior excludes tela recargo → badge understated/hidden with surcharge tela — Ruling K: should be opcion.precioAnterior + recargo (fix in final wave, lib/precio.mjs + test); ¿Entra? relies on native validation only, decimals rejected (step=1); no e2e for disabled combo in ficha; iniciar() ~245 lines; demo has no aMedida model (Task 8 sets one); chaise drawing left label clipped at 390px.
- Task 8: minor (deferred): chunked body buffered before cap; non-UUID modeloId → 500 not 400; no rate limit (honeypot only); edge function never executed (no Deno).
- Task 9: minor (deferred): storage listener and ficha save-error catch untested; empty CP doesn't disable Pagar (validated on submit); checkout Pagar demo-only until Task 11.
- Task 10: minor (deferred): merge key uses raw orientacion for models without orientation (cap per line); pct range not checked (0–100).
- Task 11: minor (deferred): parallel-notification test not actually concurrent; emails at-most-once (lost on send failure); email.mjs fails open for ENTORNO≠'produccion' (only logs); dev page guard cosmetic; deploy + real e2e-pago deferred (Ruling D).
- Task 13: minor (deferred): esAdmin rpc error treated as not-admin → network blip logs out; guardar_modelo accepts foreign-model desactivadas / silently skips foreign ids; Supabase admin path never run live.
- Task 14: minor (deferred): actualizarFotos non-atomic (may leave no portada); demo data URLs bloat localStorage & reparse; error classification by message prefix fragile; progress list not cleared between batches; upload/reorder orden race (cosmetic); no e2e for drag reorder, Supabase only via fake; urlFoto data: passthrough duplicated.
- Task 14: minor (deferred): borrarFoto storage.remove returns {error} (no throw) so the warn never fires.
- Task 15: minor (deferred): Ver más failure skips a page on retry; alertas query capped at 100; ilike accent-sensitive; demo consultas not in panel inbox; zonas/retiro separate writes; + 9 minors in task-15-review.md.
- Task 17: minor (deferred): no test for verificar()/exit code; config.js comment-strip regex fragile; README GH Pages claim unverified; html scan includes tests/ and supabase/.
- Task 17: minor (deferred): CLI exit-code test asserts exit 1 against real repo state (breaks at go-live); missing remote legales msg mentions demo/catalogo.json; relative QR checked against local checkout.
- Task 18 final: minor (deferred): N2 manual-pagado + different amount says pago_duplicado instead of monto_distinto; N3 late webhook on shipped manual order still sends 'coordinar la entrega' emails; repeat approval on cancelled/withdrawn re-raises alert clearing review mark; payment during arrepentido stays alert after revert.

## Revisión final completa (incluye triage de las 77 menores: 3 corregidas, 74 conservadas)

# Final whole-branch review: tienda DEM (sillones)

Range: b6c76a0..723c9c8 (34 commits), branch `claude/loving-shannon-vynx7p`.
Authorities: spec `docs/superpowers/specs/2026-12-14-tienda-sillones-design.md` (binding), plan `docs/superpowers/plans/2026-12-14-tienda-sillones.md`, ledger `progress.md`, plus `task-15-review.md` for its 9 minors.

Method: I did the review myself, in passes and without subagents.
- Read the migration, every `lib/` server module, the edge-function wrappers and `deps.mjs`.
- Read the public data layers (demo and Supabase), the panel data layers and their logic modules, and the checkout, gracias, ficha, catalog, home, layout and arrepentimiento pages.
- Read `verificar-publicacion.mjs` and the README.
- Checked that `lib/` and `_shared/` match byte for byte with `cmp`.
- Checked JS column names against `0001_esquema.sql` by hand.
- Ran the suites and two ad-hoc reproductions (below).
- The review was read-only. The only artifacts are scratch files under the session scratchpad.

Verification run (today, from repo root):
- `node --test "sillones/tests/*.test.mjs"`: 327 pass, 0 fail.
- `node sillones/tests/e2e.js`: 139 ok, 0 fail.
- `node sillones/tests/e2e-admin.js`: 84 ok, 0 fail (the Supabase section is skipped).
- `node sillones/tests/e2e-pago-local.js`: 25 ok, 0 fail.
- Reproduction 1 (Playwright, demo): the first featured card on the home page links to `producto.html?slug=sofa-roma`, and that page renders "Este sillón ya no está disponible".
- Reproduction 2 (`node:test` with the real handlers over `tests/db-memoria.mjs`), two cases:
  1. Approved webhook, then the panel moves the order to `en_fabricacion`, then a second notification for the SAME payment (new eventoId, same ref and amount). Result: `alerta = pago_duplicado`.
  2. Panel marks a card order `pagado` by hand, then the webhook approves. Result: `alerta = pago_duplicado` and `email_pagado_enviado = false`.

---

## Strengths

- **Server-side money is sound.**
  - `manejarCrearPago` takes only slug, ids and quantity from the browser (`lib/servidor-pago.mjs:76-80,124-129`).
  - It reprices from the DB (`lib/pedido.mjs:8-60`) and rejects unpublished models and disabled combinations.
  - It merges duplicate lines before applying the 5-unit cap and validates `medio` and `entrega`.
  - It answers 409 `precio_cambio` when the price changed, and the checkout re-confirms with the new total (`js/checkout.mjs:215-222`).
  - Client and server compute the transfer discount with the same function (`lib/carrito.mjs:84-88` vs `lib/pedido.mjs:56-59`).
- **Webhook design is thoughtful within PostgREST limits.**
  - Event dedup comes from the unique `evento_id` and an upsert that ignores duplicates.
  - Optimistic concurrency on `version` is driven by a trigger (`0001:133-141`).
  - The event is deleted on failure so the provider retries.
  - An ambiguous-commit retry is recognised as idempotent, and emails go out once through `email_pagado_enviado`.
  - The tests cover each of these branches (`tests/servidor-pago.test.mjs`).
- **Simulado fails closed.**
  - `elegirConector` throws unless `ENTORNO === 'desarrollo'` exactly (`lib/pagos.mjs:123-127`).
  - The webhook refuses all traffic when the connector cannot be built.
  - The publish check requires `ENTORNO=produccion`, `PAGOS_MODO=nave` and `email:true` from `?salud=1`.
- **RLS is solid.**
  - anon has privileges revoked on `pedidos`, `eventos_pago`, `consultas`, `arrepentimientos` and the sequence (`0001:243-248`).
  - Panel access needs `es_admin()` (Ruling I), which is the only `security definer` function, uses `search_path=''` and only reads `admins`.
  - `guardar_modelo` is `security invoker`, so RLS still applies, and execute is revoked from anon.
  - The `consultas` storage bucket is private and readable only by admins through signed URLs; the `fotos` bucket cannot be listed by anon.
- **`lib/` and `_shared/` are byte-identical** for all 13 copied modules, and `compartido.test.mjs` enforces it.
  - `deps.mjs` is the only file unique to the server.
  - The Deno wrappers are thin and pass the same `deps` contract the Node tests use.
- **No column drift.** Every column the JS writes or reads (`pedidos`, `arrepentimientos`, `consultas`, `zonas_envio`, `fotos`, `config`, the alert-review and manual-payment columns) exists in `0001_esquema.sql` with matching names.
- **No HTML injection in the store or panel.**
  - `innerHTML` is only used for fixed markup and for escaped config.
  - The panel builds its DOM with `h()`.
  - The emails escape every interpolated value.
- **The go-live gate is honest.** `verificar-publicacion.mjs` fails today and lists each acknowledged blocker.

---

## Issues

### Critical (Must Fix)

None. Nothing lets a browser set the price, read or modify orders, or forge a payment outside desarrollo.

### Important (Should Fix)

**I1. Every featured product on the home page links to a "not available" page.**
- Where: `sillones/js/inicio.mjs:29` builds `producto.html?slug=…`, but the product page reads `?m=` (`sillones/js/ficha.mjs:113`). The catalog uses `?m=` (`js/catalogo.mjs:41`).
- Why it matters:
  - It is interface drift between Task 5 and Task 7.
  - The home page's main conversion path is broken in both demo and Supabase mode: the shopper sees "Este sillón ya no está disponible".
  - No e2e clicks a home-page card, so nobody noticed. I confirmed it in the browser.
- Fix: use `?m=`, and add an e2e check that clicks the first `[data-destacado] a` and expects a price.

**I2. Ruling K was ruled "fix in final wave" but never applied: the "before" price excludes the fabric surcharge.**
- Where: `sillones/lib/precio.mjs:15` returns `precioAnterior: opcion.precioAnterior`. It is used at `js/ficha.mjs:229-231` and `js/catalogo.mjs:16-25,49-56`.
- Why it matters:
  - With a +$80.000 fabric, the badge understates the discount or disappears altogether.
  - The struck-through price is not a real former price for the combination shown, so the price display is misleading.
  - Price display is a spec antiobjetivo and a consumer-protection area.
- Fix: return `opcion.precioAnterior != null ? opcion.precioAnterior + tela.recargo : null`, and add a `precio.test.mjs` case. At the same time, move `precioAnteriorDesde` into `lib/` with a test (deferred Task 6 minor).

**I3. The home page can advertise "Hasta 0 cuotas sin interés".**
- Where: `sillones/js/inicio.mjs:55` hardcodes ``Hasta ${config.cuotas_sin_interes} cuotas sin interés``. The panel explicitly offers "Poné 0 para no mostrar cuotas" (`js/admin/contenido.mjs:91`, `contenido-logica.mjs:12`).
- Why it matters:
  - The spec antiobjetivo is "cuotas que no coinciden".
  - With 0 or a missing key, the trust band promises installments that do not exist ("Hasta 0 …" or "Hasta undefined …").
  - This is the Task 5 deferred minor "inicio hardcodes cuotas text". Task 15 turned it into a visible defect.
- Fix: use `textoCuotas(config.cuotas_sin_interes ?? 0)` and drop that trust-band item when it is empty.

**I4. The webhook raises a false "segundo pago, hay que devolver uno" alert for the same payment.**
- Where: `sillones/lib/servidor-pago.mjs:260-261` (`yaPagadoPorEste` requires `estado === 'pagado'` and `pago_ref_aprobado === pagoRef`), together with `lib/pedido.mjs:69`.
- Two cross-task paths, both reproduced:
  1. The panel advances the order to `en_fabricacion`, `enviado` or `entregado`. Another notification for the same payment then arrives with a new event id (common in gateways that send created/updated/approved events). Result: `pago_duplicado`.
  2. The admin marks a card order `pagado` by hand (Task 15 explicitly allows this "si verificaste el cobro"). The real webhook then arrives. Result: `pago_duplicado`, and the customer never gets the confirmation email, because `avisarPagoUnaVez` needs `yaPagadoPorEste`.
- Why it matters:
  - The webhook looks the order up by `pago_ref`, so an "aprobado" for that order always carries the order's own reference.
  - The alert text (`pedidos-logica.mjs:35`) tells a non-technical owner to refund money for a payment that is not a duplicate.
- Fix:
  - Treat `resultado==='aprobado' && monto===total` on any paid-family state (`pagado`, `en_fabricacion`, `enviado`, `entregado`) as idempotent when `pagoRef === pedido.pago_ref`.
  - When the order was paid manually (`pago_ref_aprobado` null), fill in `resultado_pago`/`pago_ref_aprobado` and send the pending emails instead of alerting.
  - Keep `pago_duplicado` for an amount mismatch.

**I5. Ruling Q residual risk: an approved payment can be lost for good, with no alert.**
- Where: `sillones/lib/servidor-pago.mjs:219-224` and `:253`.
- How it happens:
  - The event row is inserted before the state update.
  - If the worker dies between the two (edge-function wall-clock or CPU kill, isolate crash), or if `borrarEvento` fails in the `catch` (often the same DB blip that broke the update), the event stays recorded and the order stays `pendiente_pago`.
  - Every provider retry then hits `!insertado`, which returns 200 after `avisarPagoUnaVez` and never re-runs the state machine.
- Why it matters: this is exactly the spec antiobjetivo "que un pago aprobado en Nave no quede registrado como pedido pagado", and nothing raises an alert.
- Fix before go-live:
  - Either move insert plus transition into one Postgres function (the RPC Ruling Q already names),
  - or at least, on `!insertado`, run the same idempotent apply loop when the order is still `pendiente_pago` and the stored event was `aprobado`.
  - The state machine is idempotent once I4 is fixed, so the second option is safe.

**I6. The 10-day withdrawal window is computed from the purchase date for undelivered orders.** This is a plan-level error.
- Where: `sillones/lib/arrepentimiento.mjs:9` (`entregadoEn ?? creadoEn`), taken verbatim from plan Task 12 line 459. The test at `tests/arrepentimiento.test.mjs:25` encodes it.
- Why it matters:
  - Ley 24.240 art. 34 counts 10 calendar days from delivery or contract, whichever is later. For goods delivered later, an undelivered order is always within the window.
  - With the default `plazo_dias` of 30, most customers who withdraw while their sofa is being made are told "pasó el plazo de 10 días, vamos a analizar tu caso" (`servidor-arrepentimiento.mjs:118`), and the merchant sees "Fuera de plazo".
  - The site's own FAQ says "dentro de los 10 días de recibido el producto".
- Fix: `fueraDePlazo` only when `entregadoEn` is set and more than 10 days have passed since then. Update the test.

**I7. Any withdrawal, even one out of term, irreversibly flips the order to the terminal state `arrepentido`.**
- Where: `sillones/lib/servidor-arrepentimiento.mjs:105-114`, and `js/admin/pedidos-logica.mjs:19-29`, where `arrepentido` has no transitions.
- Why it matters:
  - Anyone who has the order number and email (a forwarded email, a shared account) can terminate a delivered order months later, even an `entregado` one.
  - The owner then cannot restore the real state, although the code itself says out-of-term requests are "to be analysed".
  - This is a plan-level choice (Task 12 "pasa el pedido a arrepentido"). It is reasonable within the term and wrong outside it.
- Fix:
  - When `fueraDePlazo`, record the request (the `arrepentimientos` row, code and emails) without changing `estado`, and surface it in the panel.
  - Alternatively, allow an admin "revertir arrepentimiento" transition.
  - Also let the panel set `arrepentimientos.atendido`: it is read at `datos-admin-supabase.mjs:57` but nothing ever writes it.

**I8. The spec's controlled real payment with a hidden product cannot be performed.**
- Where: the spec, README step "Prueba real controlada", and plan Task 17 step 3 all require a hidden minimum-price product paid with a real card. However:
  - `lib/pedido.mjs:26` rejects `!modelo.publicado` (`producto_no_disponible`);
  - the ficha and the public data layer only load published models (`js/datos-supabase.mjs:66`, plus RLS);
  - so a hidden product cannot reach the cart or be charged.
- Why it matters: the only workaround is to publish a near-free product on the live store during the test, which the spec explicitly avoids.
- Fix (pick one), and document it in the README:
  - a "no listado" flag: published and buyable by direct link, excluded from the catalog and home;
  - a test-only allowance in `recalcularPedido`, keyed by a server secret.

**I9. Customer and merchant notifications promise things the system never sends.**
- What happens:
  - The transfer order email says "Cuando recibamos la transferencia te avisamos por email" (`lib/servidor-pago.mjs:166`), and gracias repeats it (`js/gracias.mjs:80`). Confirming a transfer happens only in the browser-only panel (`datos-admin-supabase.mjs:201-223`), which cannot send email, so the customer never hears back.
  - The "pago aprobado" email promises updates "cuando esté en fabricación y cuando salga para tu casa" (`servidor-pago.mjs:279`), and no such emails exist.
  - The merchant gets no notice of new transfer orders. The spec says "Email de confirmación al cliente y aviso al comercio".
  - Manually confirmed card orders get no email at all (see I4).
- Fix:
  - Now: reword these texts so they do not promise anything, and send `EMAIL_COMERCIO` a notice from the transfer branch of `crear-pago`.
  - With the email provider (go-live): add a small admin-only edge function, `notificar-estado`, that the panel calls when it moves an order to `pagado`, `en_fabricacion` or `enviado`.

### Minor (Nice to Have)

**M1. No `supabase/config.toml`.**
- `webhook-pago` must be deployed with `verify_jwt=false`, and only the README and a code comment say so.
- A default deploy makes every Nave notification fail with 401 at the gateway.
- Fix: add `[functions.webhook-pago] verify_jwt = false`.

**M2. Unpinned dependency on the server.** `deps.mjs:5` and `consulta-a-medida/index.js:3` import `npm:@supabase/supabase-js@2` (floating), while the browser pins `@2.45`. Pin both.

**M3. `pedidos.numero` is `serial` with no unique constraint** (`0001:95`). `pedidoPorNumero(...).maybeSingle()` (used by estado-pedido and arrepentimiento) would error on a duplicate. Add `unique`.

**M4. Undeclared spec gaps.**
- There is no photo zoom in the ficha (spec "Galería de fotos …, zoom").
- No product shows "A pedido" with its plazo. The plan legitimately dropped stock, but the spec's "A pedido" label costs nothing to show.

**M5. The home trust band hardcodes the delivery area.** `js/inicio.mjs:56` says "CABA, Gran Buenos Aires y Rosario" whatever zones the panel configured, and the demo FAQ repeats it.

**M6. A notification for an unknown `pago_ref` is acknowledged with 200 and dropped** (`servidor-pago.mjs:213-216`).
- This is fine for garbage. It is not fine if Nave notifies before `guardarPagoRef` commits (`:152`).
- Fix: when building the Nave connector, pass `pedidoId` as the external reference and fall back to it.

**M7. Rejected card, then "Reintentar", creates a new order** (`js/gracias.mjs:85-87`).
- The old `pendiente_pago` order keeps a payable link, so paying it later can produce two paid orders for one cart.
- This ties to the go-live blocker "pending orders never expire".

**M8. The panel's "Ver más" increments `pagina` before the request succeeds** (`js/admin/pedidos.mjs:46`), so a failed load skips a page on retry. This is the deferred Task 15 minor, confirmed.

---

## Triage of deferred minors (ledger + task-15-review.md)

| # | Origin | Deferred minor | Decision | Reason |
|---|---|---|---|---|
| 1 | T1 | `porcentajeDescuento(precio,null)` → -Infinity | keep | Every caller guards with `anterior && anterior > precio` |
| 2 | T1 | `precioDesde` null when no combination | keep | The catalog and home filter `!= null` (`catalogo.mjs:77`, `inicio.mjs:16`) |
| 3 | T2 | Drawing height assumes chaise ≥ profundidad; label overflow for profundidad < ~65 cm | keep | Cosmetic, rare sizes |
| 4 | T3 | `cotizarEnvio` first zone wins on overlap | keep | The panel validates against overlaps (see #57) |
| 5 | T3 | Duplicated envio assertions | keep | Test hygiene |
| 6 | T4 | Non-admin authenticated users can `nextval` the pedidos sequence | keep | Signups disabled (README); harmless |
| 7 | T4 | Prod with empty `supabaseUrl` falls back to demo | keep | `verificar-publicacion` blocks it |
| 8 | T4 | PostgREST FK hints and esm.sh @2.45 unverified | keep | First action once a dev project exists (Ruling D) |
| 9 | T4 | `obtenerDatos` selection untested | keep | Covered indirectly by e2e |
| 10 | T5 | `montarLayout` has no try/catch, so no legal footer if data fails | keep | When data fails the whole page fails anyway. Recommend rendering the static legal links before awaiting config (cheap) |
| 11 | T5 | Skip link not shown on focus | keep | a11y polish |
| 12 | T5 | Footer and menu links < 44 px | keep | a11y polish |
| 13 | T5 | Home hardcodes the cuotas text | **fix now** | Became I3 ("Hasta 0 cuotas sin interés") |
| 14 | T5 | WhatsApp number not stripped to digits in the floating button | keep | The panel normalises on save (`numeroWhatsapp`) |
| 15 | T5 | `dataFiscalUrl` scheme not checked | keep | Admin-only input |
| 16 | T5 | Empty CUIT prints "· CUIT " | keep | Go-live content (legal-texts blocker) |
| 17 | T5 | e2e does not assert footer hrefs or QR | keep | Partially asserted (texts) |
| 18 | T6 | `precioAnteriorDesde` untested inside `catalogo.mjs` | **fix now** | Must change with I2 / Ruling K; move it to `lib/` with a test |
| 19 | T6 | Price inputs `step=1000` block 1500 | keep | Filter UX |
| 20 | T6 | No min > max guard | keep | Filter shows 0 results; harmless |
| 21 | T6 | e2e plural assertion loose; no junk-URL e2e | keep | Test hygiene |
| 22 | T7 | Ruling K: `precioAnterior` excludes the fabric surcharge | **fix now** | I2: the ruling said fix in the final wave, and it was not done |
| 23 | T7 | ¿Entra? relies on native validation; decimals rejected | keep | Minor UX |
| 24 | T7 | No e2e for a disabled combination in the ficha | keep | Covered by unit tests |
| 25 | T7 | `iniciar()` is about 245 lines | keep | Refactor later |
| 26 | T7 | Demo has no aMedida model | keep (resolved) | Task 8 added one |
| 27 | T7 | Chaise left label clipped at 390 px | keep | Cosmetic; worth a quick look since mobile is the majority |
| 28 | T8 | Chunked body buffered before the size cap | keep | Go-live rate-limit blocker |
| 29 | T8 | Non-UUID `modeloId` gives 500, not 400 | keep | Bad input only; trivial when touched |
| 30 | T8 | No rate limit (honeypot only) | keep | README go-live blocker |
| 31 | T8 | Edge function never executed (no Deno) | keep | Ruling D |
| 32 | T9 | Storage listener and ficha save-error catch untested | keep | Low risk |
| 33 | T9 | Empty CP does not disable Pagar | keep | Validated on submit |
| 34 | T9 | Checkout Pagar demo-only until Task 11 | keep (resolved) | Wired in Task 11 |
| 35 | T10 | Merge key uses the raw `orientacion` for models without orientation | keep | Lets one cart reach 10 units; no money impact |
| 36 | T10 | Server does not check the pct range 0–100 | keep | Panel validates; admin-only |
| 37 | T11 | crear-pago unthrottled; stale pending orders never expire | keep | README go-live blockers (see M7) |
| 38 | T11 | Parallel-notification test not truly concurrent | keep | Logic is CAS-guarded |
| 39 | T11 | Emails at-most-once | keep | Acknowledged trade-off; revisit with the provider |
| 40 | T11 | `email.mjs` only logs when ENTORNO ≠ produccion | keep | `verificar` requires produccion |
| 41 | T11 | Dev page guard is cosmetic | keep | Server-side fail-closed is the real guard |
| 42 | T11 | Deploy and real e2e-pago deferred | keep | Ruling D |
| 43 | T12 | No rate limit on arrepentimiento | keep | README blocker |
| 44 | T12 | Email stored as typed | keep | Comparison already normalises |
| 45 | T12 | pagado → arrepentido refund is manual | keep | Per spec |
| 46 | T13 | `esAdmin` RPC error treated as not-admin, so a blip logs out | keep | Annoyance only |
| 47 | T13 | `guardar_modelo` accepts foreign-model desactivadas and skips foreign ids silently | keep | Admin-only input |
| 48 | T13 | Supabase admin path never run live | keep | Ruling D |
| 49 | T14 | `actualizarFotos` non-atomic (can leave no portada) | keep | The ficha falls back to `fotos[0]` |
| 50 | T14 | Demo data URLs bloat localStorage | keep | Demo only |
| 51 | T14 | Error classification by message prefix is fragile | keep | |
| 52 | T14 | Progress list not cleared between batches | keep | Cosmetic |
| 53 | T14 | Upload/reorder `orden` race | keep | Cosmetic |
| 54 | T14 | No e2e for drag reorder; Supabase only via fake | keep | |
| 55 | T14 | `urlFoto` data: passthrough duplicated | keep | |
| 56 | T14 | `borrarFoto` warning never fires (`{error}` is not thrown) | keep | Orphan file is harmless |
| 57 | T15 | "Ver más" failure skips a page | keep | M8; trivial fix when touched |
| 58 | T15 | Alerts query capped at 100 | keep | Scale is far below that |
| 59 | T15 | `ilike` is accent-sensitive | keep | |
| 60 | T15 | Demo consultas not in the panel inbox | keep | Ruling X |
| 61 | T15 | Zones and retiro saved as separate writes | keep | Retry is idempotent |
| 62 | T15-r1 | `guardarZonas` upsert then delete, not transactional | keep | Zones are never lost; consider a gist exclusion constraint later |
| 63 | T15-r2 | Envíos save: two writes, misleading error | keep | |
| 64 | T15-r3 | Demo `leer()` seeds the whole state (comment inaccurate) | keep | Demo only |
| 65 | T15-r4 | Public demo consultas not in panel | keep | Same as #60 |
| 66 | T15-r5 | Consulta detail loads the whole inbox | keep | Scale |
| 67 | T15-r6 | `pago_no_iniciado` text next to the "Ya lo revisé" button | keep | |
| 68 | T15-r7 | `guardarConfig` accepts any key; `contenido_inicio` rewritten | keep | Admin-only |
| 69 | T15-r8 | `entregado_en` taken from the admin browser clock | keep | Matters slightly more after I6 (it drives the 10-day window); move it to DB `now()` when I6/I7 are fixed |
| 70 | T15-r9 | admin.css alert-row border | keep | Cosmetic |
| 71 | T17 | No test for `verificar()` or the exit code | keep | |
| 72 | T17 | `config.js` comment-strip regex fragile | keep | |
| 73 | T17 | README GitHub Pages claim unverified | keep | |
| 74 | T17 | HTML scan includes `tests/` and `supabase/` | keep | Over-strict only |
| 75 | T17 | CLI exit-code test asserts exit 1 against the real repo state | keep | Known; flip it at go-live |
| 76 | T17 | Missing-remote-legales message mentions `demo/catalogo.json` | keep | |
| 77 | T17 | Relative QR checked against the local checkout | keep | Documented |

Fix now: #13, #18, #22. All the other deferred minors can stay as known items.

---

## Assessment of the Rulings

| Ruling | Verdict |
|---|---|
| A, B, C, F, J, L, M, P, R, T, U, V, W, X, Y, Z | Correct. C is satisfied: the copy list now covers every shared module and all of them are identical. |
| D (defer every Supabase execution) | Correct as a stop-and-ask. Consequence: RLS, the FK hints, `guardar_modelo` and the Deno wrappers are unproven. The first act once a dev project exists should be applying 0001, the anon checks at the end of the migration, `e2e-pago.js`, and the Supabase section of `e2e-admin.js`. |
| E (skip Task 16) | Correct. |
| G (door check uses profundidad, not chaise) | Acceptable; delivery is modular. |
| H (CBU/alias publicly readable) | Correct. |
| I (admins table plus `es_admin()`) | Correct and important: it overrode a plan defect. |
| K (`precioAnterior` + recargo) | The ruling is right, but **it was never executed** (I2). |
| N (only `pendiente_pago` → `pagado`; alerts otherwise) | Correct in principle. Together with S it is **incomplete**: idempotency was scoped to `estado==='pagado'` only, so it conflicts with the manual transitions added in Task 15 (I4). |
| O | Correct. |
| Q (accept non-atomic webhook, deferred to final review) | Acceptable for the demo codebase. **Not acceptable for go-live** as is: the residual window can lose an approved payment silently (I5). It needs the RPC, or the cheap re-apply on `!insertado`, before Task 16 ships. |
| S (ambiguous commit, idempotent recognition) | Correct mechanism, scope too narrow (see N / I4). |

I also question two plan decisions that the rulings inherited without challenge: the 10-day window counted from purchase (I6), and the out-of-term withdrawal flipping the order to a terminal state (I7). Both come verbatim from plan Task 12. The hidden-product test (I8) is a spec/plan contradiction that no ruling caught.

---

## Declined to judge

- **Nave connector behaviour** (signature scheme, amount format, event ids, return-URL semantics): Task 16 is blocked and there are no docs. I8, M6 and I4 still apply whatever Nave turns out to do.
- **Live Supabase behaviour** (RLS really denying anon, PostgREST embeds and FK hints, `or()` filter parsing with dots, storage policy semantics on upload and remove, `verify_jwt` with the newer non-JWT publishable keys): there is no project (Ruling D). I judged the SQL statically only.
- **Legal text content** (terms, privacy, warranty wording; razón social, CUIT, QR): these are `[COMPLETAR` placeholders, and the merchant supplies them (spec).
- **Visual design quality and ui-ux-pro-max conformance**: outside a correctness review. The e2e covers no-horizontal-scroll and console errors.
- **Rate limiting, email provider choice and domain**: acknowledged go-live blockers in the README.
- **Whether asking for order number plus email satisfies Res. 424/2020's "no registration" rule**: no login is required, which is the common reading. I did not judge it further.

---

## Recommendations

1. Fix I1 to I4 and the three "fix now" minors in one small commit. Each is a few lines, and each needs a test: an e2e click on a home card, a `precio` surcharge case, a home cuotas=0 case, and two webhook cases (paid-family idempotency, manual-paid then webhook).
2. Fix I6, I7 and I9 (rewording) next. They change customer-facing legal and notification behaviour and are cheap now.
3. Treat I5 and I8 as hard prerequisites of Task 16: write the `aplicar_pago` RPC (or the re-apply path), and the "no listado" product flag, before the controlled real payment.
4. Add `supabase/config.toml` (M1) and pin supabase-js (M2) before the first deploy.

## Verdict

**Ready to merge: With fixes.**

As a demo-complete codebase pending the acknowledged go-live blockers, the architecture, the money model on the server, RLS and the fail-closed payment selection are sound, and every suite is green. But four cross-task defects show up in the demo itself or would mislead the owner about money:
- the broken home-page product links (I1);
- the unapplied Ruling K (I2);
- "Hasta 0 cuotas" (I3);
- false refund alerts (I4).

Fix these before merging. Each is small. Fix I5 to I9 before go-live. I6, I7 and I9 are cheap enough to do now.

**Counts:** Critical 0 · Important 9 · Minor 8 (new), plus 77 deferred minors triaged (3 fix now, 74 keep).

## Re-revisión de las correcciones finales

# Final fix wave: scoped re-review (723c9c8..9ec4625)

I read the diff in passes myself, with no subagents. The review was read-only and I re-ran no suites. Checks I ran:
- `cmp` of every `_shared/*.mjs` against `lib/`: all 13 copied modules are identical. `deps.mjs` exists only in `_shared/`, which is expected. `catalogo-filtros`, `medidas` and `modelos-admin` exist only in `lib/` and are not copied.
- A grep for leftover notification promises ("te avisamos" and similar) found none.
- A grep of every `listarModelos` caller: only inicio and catálogo list models, and both go through `modelosListados`. `SELECT_MODELO` uses `*`, so `no_listado` reaches `modeloDesdeFila`.

## Finding Verdicts

- **I1: home cards link to `?slug=`.** ADDRESSED.
  - `js/inicio.mjs:30` builds `producto.html?m=`.
  - The e2e in `tests/e2e.js` (Inicio) checks the href and clicks the first card, expecting `[data-precio]` and no `[data-no-disponible]`.
- **I2: precioAnterior excludes the fabric surcharge (Ruling K).** ADDRESSED.
  - `lib/precio.mjs` `precioCombinacion` now returns `opcion.precioAnterior + tela.recargo`, or null.
  - The ficha consumes `precioCombinacion` directly. The catálogo imports the lib `precioAnteriorDesde`.
  - Unit tests in `precio.test.mjs` cover 1.130.000 against 1.430.000 and the surcharge-only-fabric case.
- **I3: "Hasta 0 cuotas sin interés".** ADDRESSED.
  - `js/inicio.mjs:56` uses `textoCuotas(config.cuotas_sin_interes ?? 0)`, and the trust-band item is filtered out when empty.
  - An e2e section "Cuotas en 0" covers home, catálogo and ficha.
- **I4: false pago_duplicado for the same payment.** ADDRESSED.
  - `lib/pedido.mjs:63-72`: `ESTADOS_PAGADOS` and `esMismoPago`.
  - `aplicarNotificacion` returns no alert for the same payment, and still alerts on cancelado/arrepentido first.
  - `lib/servidor-pago.mjs:276-296` (`camposDelAviso`): on a manually paid order, the same payment writes only `resultado_pago` and `pago_ref_aprobado`. The estado does not move and nothing is alerted.
  - `avisarPagoUnaVez` (`:299`) then sends the emails once, through `marcarEmailPagado`.
  - A different amount still raises `pago_duplicado`.
  - The tests cover all 3 later states, the manual path and the manual-then-en_fabricacion path, plus the e2e-pago-local cases.
- **I5: approved payment silently lost after the event insert.** ADDRESSED. This is the re-apply option the review allowed.
  - `lib/servidor-pago.mjs:236`: when the event already exists and `esperaEstePago` holds (aprobado, and either `pendiente_pago` or the same payment not yet recorded on a manually paid order), the CAS loop runs again.
  - `:259`: only an event this attempt inserted is deleted. A failure in the replay path returns 500 and keeps the event, so the provider retries.
  - With `repetido`, an unchanged estado plus alerta writes nothing, so a reviewed `monto_distinto` is not cleared.
  - Concurrent replays are covered: the CAS loser re-reads, sees `pagoRegistrado`, and stops.
- **I6: withdrawal window counted from the purchase.** ADDRESSED.
  - `lib/arrepentimiento.mjs:9-13` counts only from `entregadoEn`, so an undelivered order is always in term.
  - The email and panel wording are updated. Handler and unit tests were updated.
- **I7: irreversible `arrepentido` and `atendido` never written.** ADDRESSED, following Ruling AD (revert plus atendido).
  - `db-pedidos.arrepentirPedido` stores `estado_antes_arrepentimiento` inside the same version-CAS update. On retry it uses the re-read `pedido.estado`.
  - The migration constrains that column to the 5 sequence states.
  - Revert in Supabase (`datos-admin-supabase.mjs:243`):
    - it reads the stored value and validates it with `puedeRevertirArrepentimiento` (`pedidos-logica.mjs:34`, estado must be `arrepentido` and the previous estado must be in SECUENCIA);
    - the update is guarded by `.eq('estado','arrepentido').eq('estado_antes_arrepentimiento', previo)`;
    - it restores only the stored value, then clears it.
  - Atender is guarded by `pedido_id`, `codigo` and `atendido=false`.
  - Every panel `pedidos` write bumps `version`, so a concurrent webhook CAS cannot overwrite it.
  - Both actions go through `confirm()` and record who did them and when.
- **I8: hidden product cannot be bought for the real test.** ADDRESSED.
  - `no_listado` column; `guardar_modelo` handles it on insert and update; it is mapped in `filas`, `payload` and `modeloNuevo`.
  - `modelosListados` (`lib/catalogo-filtros.mjs:6`) is used only by inicio and catálogo. Carrito and checkout still resolve items through the full `listarModelos`.
  - crear-pago still requires `publicado` (`lib/pedido.mjs:26`) and ignores `noListado`. The test covers both no_listado and unpublished+no_listado (rejected).
  - The README checklist is updated.
- **I9: notifications promise emails that don't exist.** ADDRESSED.
  - The copy is reworded in the transfer email, the paid email (`servidor-pago.mjs:313`), and gracias for pagado, transferencia and 60 s.
  - The merchant gets a "Nuevo pedido por transferencia" email (`servidor-pago.mjs:168-178`, with a warning when `EMAIL_COMERCIO` is unset).
  - The README pendientes now lists the transfer-confirmed customer email.
- **#13 (home hardcodes cuotas):** ADDRESSED, same change as I3.
- **#18 (`precioAnteriorDesde` untested in catálogo):** ADDRESSED. It moved to `lib/precio.mjs` and has unit tests.
- **#22 (Ruling K):** ADDRESSED, same change as I2.
- **M1 (config.toml `verify_jwt`):** ADDRESSED.
  - `supabase/config.toml` has `[functions.webhook-pago] verify_jwt = false`, and a test asserts it.
  - The README says to deploy from `sillones/` or use `--no-verify-jwt`.
- **M2 (pin supabase-js on the server):** ADDRESSED. `_shared/deps.mjs` and `consulta-a-medida/index.js` use `@2.45`, and a test compares that with the browser pin.
- **M3 (unique `pedidos.numero`):** ADDRESSED. The migration has `numero serial unique`.
- **M8 ("Ver más" skips a page):** ADDRESSED.
  - `js/admin/pedidos.mjs:48,56` computes `pedida` and assigns `pagina` only after the token check, on success.
  - The e2e-admin check simulates a failure and then a retry.

## Fixer Concerns

1. **`no_listado` instead of `oculto`:** I agree. "Oculto" already labels unpublished models in the panel list, so a second meaning would confuse the owner. Ruling AA's intent is met.
2. **I5 re-apply instead of an RPC:** acceptable. It is the second option the final review offered.
   - What remains depends only on the provider retrying a non-2xx answer. That is inherent, and the RPC would not change it.
   - Only `aprobado` replays are re-applied. A lost `rechazado` stays unrecorded, which is harmless: the order stays `pendiente_pago`.
   - Still to do at go-live: the Supabase CAS was never executed live (Ruling D).
3. **Extra "Nuevo pedido pagado" merchant email in the manual-paid case:** acceptable (Minor, see N3).
4. **I7 timestamps from the browser clock:** acceptable. These fields are only an audit trail and do not drive any legal window. This is the same pattern as deferred #69.
5. **I2 covered by unit tests only:** acceptable.
   - The ficha uses `precioCombinacion`, which is unit-tested.
   - The catálogo uses the lib function, which is unit-tested.
   - The demo has no enabled combination that has both a previous price and a surcharge.

## New Breakage in the Fix Diff

No Critical or Important breakage. Three Minors:

- **N1 (Minor; a Task 16 condition): the ref check in `esMismoPago` always passes, so a real second charge on the same `pagoRef` no longer alerts once the order is in fabricación or later, or was paid by hand.**
  - Where: `lib/pedido.mjs:68-72`.
  - The webhook looks the order up by `pago_ref`, and `pago_ref_aprobado` is only ever set to that same ref. So `evento.pagoRef === (pago_ref_aprobado ?? pago_ref)` is always true.
  - In practice, any full-amount `aprobado` on a paid-family order is treated as the same payment.
  - The `pagado` state already had this blind spot before the fix. The fix extends it to `en_fabricacion`, `enviado`, `entregado` and manually paid orders, exactly as I4 recommended.
  - A real duplicate is still caught when the amount differs, or when the order is cancelled or arrepentido.
  - It matters only if Nave allows one payment reference or link to be charged twice.
  - Task 16 must confirm one `pagoRef` means at most one charge. Otherwise the connector should carry the provider's payment or transaction id in `evento`, and `esMismoPago` should compare that id instead.
- **N2 (Minor): manual-paid order plus a webhook with a different amount shows the wrong alert text.**
  - Where: `lib/pedido.mjs:83` checks `pago_duplicado` before `monto_distinto`.
  - The order raises `pago_duplicado` ("Llegó un segundo pago… devolver uno"). For an order marked paid by hand, the more likely truth is an amount mismatch on the one real payment.
  - The owner still gets an alert, so this is wording only.
- **N3 (Minor): a manual-paid order that is already `enviado` or `entregado` when the webhook arrives still triggers the emails.**
  - Where: `servidor-pago.mjs:299-313`.
  - The customer gets "¡Pago aprobado! … te vamos a contactar para coordinar la entrega" after delivery, and the merchant gets "Nuevo pedido pagado".
  - Harmless but odd. One option: skip the customer email when `pago_manual_en` is set and the estado is past `pagado`.

## Out-of-Scope Observations

- A replay of the same approved payment on an `arrepentido` or `cancelado` order (a new eventoId for an already-paid order) raises `pago_en_pedido_cancelado` ("hay que devolverle el dinero"). This was the case before the fix and is not a regression. The refund is owed for an arrepentido order anyway, but the alert can repeat, and each repeat clears a prior review mark.
- After a revert to `pendiente_pago`, a payment that arrived while the order was `arrepentido` stays only as an alert. It is not re-applied, because the event was already processed. Rare, and the admin sees the alert.

## Verdict

**Fix round:** all findings addressed, with no new Critical or Important breakage. I1–I9, #13, #18, #22, M1, M2, M3 and M8 are ADDRESSED. `lib/` and `_shared/` are byte-identical. N1 should be carried into Task 16 as a check on the Nave connector.
