// Punto de entrada de datos del panel: demo o Supabase, igual que js/datos.mjs.
import { modoDemo } from '../datos.mjs';

let instancia = null;

export function obtenerDatosAdmin() {
  if (!instancia) {
    instancia = (async () => {
      const cfg = globalThis.DEM_CONFIG ?? {};
      if (modoDemo(cfg)) {
        const { crearDatosAdminDemo } = await import('./datos-admin-demo.mjs');
        const resp = await fetch(new URL('../../demo/catalogo.json', import.meta.url));
        if (!resp.ok) throw new Error('No se pudo cargar el catálogo de demostración');
        const catalogo = await resp.json();
        const ejemplos = await fetch(new URL('../../demo/pedidos.json', import.meta.url));   // pedidos y consultas de ejemplo
        return crearDatosAdminDemo({ ...catalogo, ...(ejemplos.ok ? await ejemplos.json() : {}) });
      }
      const [{ createClient }, { crearDatosAdminSupabase }] = await Promise.all([
        import('https://esm.sh/@supabase/supabase-js@2.45'),
        import('./datos-admin-supabase.mjs'),
      ]);
      return crearDatosAdminSupabase(createClient(cfg.supabaseUrl, cfg.supabaseAnonKey));
    })();
    instancia.catch(() => { instancia = null; });
  }
  return instancia;
}
