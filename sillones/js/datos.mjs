// Punto de entrada de datos para las páginas: demo o Supabase según la configuración.
// Demo si DEM_CONFIG.supabaseUrl está vacío o la URL trae ?demo=1 (se recuerda en sessionStorage).

let instancia = null;

export function modoDemo(cfg) {
  if (cfg.entorno === 'produccion') return !cfg.supabaseUrl; // en producción se ignora ?demo=1
  try {
    if (new URLSearchParams(globalThis.location?.search ?? '').get('demo') === '1') {
      globalThis.sessionStorage?.setItem('dem_demo', '1');
    }
    if (globalThis.sessionStorage?.getItem('dem_demo') === '1') return true;
  } catch { /* sessionStorage no disponible */ }
  return !cfg.supabaseUrl;
}

export function obtenerDatos() {
  if (!instancia) {
    instancia = (async () => {
      const cfg = globalThis.DEM_CONFIG ?? {};
      if (modoDemo(cfg)) {
        const { crearDatosDemo } = await import('./datos-demo.mjs');
        const resp = await fetch(new URL('../demo/catalogo.json', import.meta.url));
        if (!resp.ok) throw new Error('No se pudo cargar el catálogo de demostración');
        return crearDatosDemo(await resp.json());
      }
      const [{ createClient }, { crearDatosSupabase }] = await Promise.all([
        import('https://esm.sh/@supabase/supabase-js@2.45'),
        import('./datos-supabase.mjs'),
      ]);
      const cliente = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
      return crearDatosSupabase(cliente, cfg.supabaseUrl);
    })();
    instancia.catch(() => { instancia = null; });
  }
  return instancia;
}
