// Edge Function: consulta a medida (pública, sin login). Valida con las mismas reglas que el
// navegador, sube la foto (opcional) al bucket privado `consultas` e inserta con la service role.
import { createClient } from 'npm:@supabase/supabase-js@2.45';
import { validarConsulta, consultaAFila } from '../_shared/consulta.mjs';

const MAX_CUERPO = 7_500_000; // ~5 MB de foto en base64 + texto
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const invalido = (campos) => responder({ error: 'datos_invalidos', campos }, 400);

// Primeros bytes que debe tener cada tipo de imagen.
const FIRMAS = {
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  webp: (b) => String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'metodo_no_permitido' }, 405);

  try {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_CUERPO) return invalido({ cuerpo: 'Demasiado grande' });
    const crudo = await req.text();
    if (crudo.length > MAX_CUERPO) return invalido({ cuerpo: 'Demasiado grande' });
    let c;
    try { c = JSON.parse(crudo); } catch { return invalido({ cuerpo: 'JSON inválido' }); }
    if (!c || typeof c !== 'object' || Array.isArray(c)) return invalido({ cuerpo: 'JSON inválido' });

    // Honeypot: un bot completó el campo oculto. Respondemos igual y no guardamos nada.
    if (typeof c.sitio_web === 'string' && c.sitio_web !== '') return responder({ ok: true });

    const errores = validarConsulta(c);
    if (Object.keys(errores).length) return invalido(errores);

    const db = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));

    let fotoPath = null;
    if (c.foto) {
      const [, tipo, b64] = c.foto.match(/^data:image\/(jpeg|png|webp);base64,(.*)$/s);
      let bytes;
      try { bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); } catch { return invalido({ foto: 'Foto inválida' }); }
      if (!FIRMAS[tipo](bytes)) return invalido({ foto: 'La foto no coincide con su formato' });
      fotoPath = `${crypto.randomUUID()}.${tipo === 'jpeg' ? 'jpg' : tipo}`;
      const { error } = await db.storage.from('consultas').upload(fotoPath, bytes, { contentType: `image/${tipo}` });
      if (error) throw error;
    }

    const { error } = await db.from('consultas').insert(consultaAFila(c, fotoPath));
    if (error) {
      if (fotoPath) await db.storage.from('consultas').remove([fotoPath]);
      throw error;
    }
    return responder({ ok: true });
  } catch (e) {
    console.error('consulta-a-medida', e);
    return responder({ error: 'error_interno' }, 500);
  }
});
