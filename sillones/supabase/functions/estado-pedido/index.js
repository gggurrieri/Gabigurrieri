// Edge Function: estado-pedido (GET, pública). Estado de un pedido por número y token, o ?salud=1.
// Envoltorio fino: arma las dependencias desde el entorno (_shared/deps.mjs) y delega en
// lib/servidor-pago.mjs, probado en Node.
import { manejarEstado } from '../_shared/servidor-pago.mjs';
import { crearDepsDesdeEntorno } from '../_shared/deps.mjs';

const deps = crearDepsDesdeEntorno();

Deno.serve((req) => manejarEstado(req, deps));
