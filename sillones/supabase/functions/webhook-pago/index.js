// Edge Function: webhook-pago (POST). Aviso del proveedor de pago, verificado por firma.
// Envoltorio fino: arma las dependencias desde el entorno y delega en lib/servidor-pago.mjs (probado en Node).
// Variables: ENTORNO, PAGOS_MODO, SIMULADO_SECRETO, SIMULADO_URL_PANTALLA, SITIO_URL, EMAIL_COMERCIO;
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase.
// Desplegar SIN verificación de JWT (verify_jwt = false): el proveedor no manda la clave de Supabase;
// la autenticidad la da la firma que comprueba el conector.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { manejarWebhook } from '../_shared/servidor-pago.mjs';
import { crearDbPedidos } from '../_shared/db-pedidos.mjs';
import { crearEnviarEmail } from '../_shared/email.mjs';

const env = Object.fromEntries(
  ['ENTORNO', 'PAGOS_MODO', 'SIMULADO_SECRETO', 'SIMULADO_URL_PANTALLA', 'SITIO_URL', 'SUPABASE_URL', 'EMAIL_COMERCIO']
    .map((k) => [k, Deno.env.get(k)]),
);
const db = crearDbPedidos(createClient(env.SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
}));
const deps = { db, env, enviarEmail: crearEnviarEmail(env) };

Deno.serve((req) => manejarWebhook(req, deps));
