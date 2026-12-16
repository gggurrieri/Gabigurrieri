// Edge Function: webhook-pago (POST). Aviso del proveedor de pago, verificado por firma.
// Envoltorio fino: arma las dependencias desde el entorno (_shared/deps.mjs) y delega en
// lib/servidor-pago.mjs, probado en Node.
// Desplegar SIN verificación de JWT (verify_jwt = false, fijado en supabase/config.toml): el proveedor no
// manda la clave de Supabase; la autenticidad la da la firma que comprueba el conector.
import { manejarWebhook } from '../_shared/servidor-pago.mjs';
import { crearDepsDesdeEntorno } from '../_shared/deps.mjs';

const deps = crearDepsDesdeEntorno();

Deno.serve((req) => manejarWebhook(req, deps));
