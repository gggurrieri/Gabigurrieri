// Edge Function: arrepentimiento (POST, pública). Registra el botón de arrepentimiento por número de pedido
// y email. Envoltorio fino: arma las dependencias desde el entorno (_shared/deps.mjs) y delega en
// lib/servidor-arrepentimiento.mjs, probado en Node.
import { manejarArrepentimiento } from '../_shared/servidor-arrepentimiento.mjs';
import { crearDepsDesdeEntorno } from '../_shared/deps.mjs';

const deps = crearDepsDesdeEntorno();

Deno.serve((req) => manejarArrepentimiento(req, deps));
