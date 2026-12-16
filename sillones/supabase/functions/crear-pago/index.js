// Edge Function: crear-pago (POST, pública). Valida, recalcula el precio en el servidor, crea el pedido e inicia el pago.
// Envoltorio fino: arma las dependencias desde el entorno (_shared/deps.mjs) y delega en
// lib/servidor-pago.mjs, probado en Node.
import { manejarCrearPago } from '../_shared/servidor-pago.mjs';
import { crearDepsDesdeEntorno } from '../_shared/deps.mjs';

const deps = crearDepsDesdeEntorno();

Deno.serve((req) => manejarCrearPago(req, deps));
