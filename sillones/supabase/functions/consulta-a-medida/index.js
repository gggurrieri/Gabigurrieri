// Edge Function: consulta a medida. Valida con las mismas reglas que el navegador,
// sube la foto (opcional) a fotos/consultas/<uuid>.<ext> e inserta con la service role.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { validarConsulta } from '../_shared/consulta.mjs';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'metodo_no_permitido' }, 405);

  let c;
  try { c = await req.json(); } catch { return responder({ error: 'json_invalido' }, 400); }
  const errores = validarConsulta(c);
  if (Object.keys(errores).length) return responder({ error: 'consulta_invalida', errores }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));

  let fotoPath = null;
  if (c.foto) {
    const [, tipo, b64] = c.foto.match(/^data:image\/(jpeg|png|webp);base64,(.*)$/s);
    const ext = tipo === 'jpeg' ? 'jpg' : tipo;
    fotoPath = `consultas/${crypto.randomUUID()}.${ext}`;
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const { error } = await db.storage.from('fotos').upload(fotoPath, bytes, { contentType: `image/${tipo}` });
    if (error) return responder({ error: 'foto_no_subida' }, 500);
  }

  const contacto = [c.telefono, c.email].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  const { error } = await db.from('consultas').insert({
    modelo_id: c.modeloId || null,
    nombre: c.nombre.trim(),
    contacto,
    mensaje: String(c.mensaje ?? '').trim(),
    medidas: { ...c.medidas, tela: c.tela ?? null, cp: c.cp ?? null, fotoPath },
    atendida: false, // estado "nueva"
  });
  if (error) return responder({ error: 'no_guardada' }, 500);
  return responder({ ok: true });
});
