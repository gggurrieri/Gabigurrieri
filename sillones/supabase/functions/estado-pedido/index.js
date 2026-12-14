// Edge Function: estado-pedido (GET, pública). Estado de un pedido por número y token, o ?salud=1.
// Envoltorio fino: arma las dependencias desde el entorno y delega en lib/servidor-pago.mjs (probado en Node).
// Variables: ENTORNO, PAGOS_MODO, SIMULADO_SECRETO, SIMULADO_URL_PANTALLA, SITIO_URL, EMAIL_COMERCIO;
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { manejarEstado } from '../_shared/servidor-pago.mjs';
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

Deno.serve((req) => manejarEstado(req, deps));
