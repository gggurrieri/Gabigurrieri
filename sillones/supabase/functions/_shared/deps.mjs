// Dependencias de las funciones de pedido y pago (crear-pago, webhook-pago, estado-pedido), armadas desde
// el entorno de Supabase. NO es copia de lib/: solo existe para el servidor (Deno).
// Variables: ENTORNO, PAGOS_MODO, SIMULADO_SECRETO, SIMULADO_URL_PANTALLA (opcional), SITIO_URL,
// EMAIL_COMERCIO (opcional), EMAIL_API_KEY y EMAIL_REMITENTE (Resend, ver email.mjs); SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.45';
import { crearDbPedidos } from './db-pedidos.mjs';
import { crearEnviarEmail } from './email.mjs';

const VARIABLES = ['ENTORNO', 'PAGOS_MODO', 'SIMULADO_SECRETO', 'SIMULADO_URL_PANTALLA', 'SITIO_URL', 'SUPABASE_URL', 'EMAIL_COMERCIO', 'EMAIL_API_KEY', 'EMAIL_REMITENTE'];

export function crearDepsDesdeEntorno() {
  const env = Object.fromEntries(VARIABLES.map((k) => [k, Deno.env.get(k)]));
  const db = crearDbPedidos(createClient(env.SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  }));
  return { db, env, enviarEmail: crearEnviarEmail(env) };
}
