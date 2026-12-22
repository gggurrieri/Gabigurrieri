/* Pantallas. Atajos abre esta página con ?vuelta=… cada vez que se frena una
   app; sin ese parámetro se muestra el resumen y la configuración.         */
(function () {
  const R = window.Reglas, CLAVE = 'freno_v1';
  const $ = s => document.querySelector(s);
  const APPS = [['Slack', 'slack://'], ['Gmail', 'googlegmail://'], ['Teams', 'msteams://'],
    ['Outlook', 'ms-outlook://'], ['Otra', '']];
  const BASE = { vuelta: null, apps: ['Slack', 'Gmail', 'Teams'], intentos: [] };

  function leer() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE)) || {};
      return { ...BASE, ...d, intentos: Array.isArray(d.intentos) ? d.intentos : [] };
    } catch { return { ...BASE, intentos: [] }; }
  }
  /* Se lee antes de cada cambio: Atajos abre una pestaña nueva por intento. */
  function cambiar(f) {
    const d = leer(); f(d);
    try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch { /* sin espacio: la pausa sigue igual */ }
    return d;
  }
  const crear = (tag, texto, clase) => {
    const e = document.createElement(tag); e.textContent = texto; if (clase) e.className = clase; return e;
  };
  const veces = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  /* ---------- Pausa ---------- */
  function pausa(id, datos) {
    $('#pausa').hidden = false;
    const faltan = R.diasHasta(datos.vuelta, new Date());
    $('#faltan').textContent = faltan === 1 ? 'Volvés mañana' : `Volvés en ${faltan} días`;
    const intento = datos.intentos.find(i => i.id === id);
    const cerrar = extra => cambiar(d => Object.assign(d.intentos.find(i => i.id === id) || {}, extra));
    const mostrar = s => ['#espera', '#pedir', '#logrado', '#entraste'].forEach(x => { $(x).hidden = x !== s; });

    /* Cuenta solo el tiempo con la pantalla a la vista. */
    let pasado = 0, antes = Date.now();
    const total = intento.espera * 1000;
    const pintar = () => {
      $('#segundos').textContent = Math.ceil((total - pasado) / 1000);
      $('#pausa').style.setProperty('--avance', Math.min(1, pasado / total));
    };
    const reloj = setInterval(() => {
      const ahora = Date.now();
      if (!document.hidden) pasado += Math.min(ahora - antes, 1000);
      antes = ahora;
      pintar();
      if (pasado >= total) {
        clearInterval(reloj);
        $('#cuentaTexto').textContent = 'Ya respiraste';
        $('#urgente').disabled = false;
      }
    }, 250);
    pintar();

    const reflejo = () => {
      clearInterval(reloj);
      const d = cerrar({ fin: 'reflejo' });
      const n = R.resumen(d.intentos, R.dia(new Date())).evitados;
      $('#logradoTexto').textContent = `Hoy frenaste ${veces(n, 'vez', 'veces')} antes de entrar.`;
      mostrar('#logrado');
    };
    $('#reflejo').onclick = $('#reflejo2').onclick = reflejo;
    $('#urgente').onclick = () => { mostrar('#pedir'); $('#motivo').focus(); };

    const motivo = () => $('#motivo').value.trim();
    const enlaces = APPS.filter(([n]) => datos.apps.includes(n)).map(([nombre, esquema]) => {
      const a = crear('a', nombre === 'Otra' ? 'Otra app' : nombre, 'boton claro');
      a.href = '#';
      a.onclick = e => {
        if (!motivo()) { e.preventDefault(); $('#motivo').focus(); return; }
        a.href = R.urlAtajo(R.regla(leer().vuelta, R.finDelPase(new Date())), esquema);
        cerrar({ fin: 'urgente', motivo: motivo(), app: nombre });
        setTimeout(() => mostrar('#entraste'), 0);
      };
      return a;
    });
    $('#destinos').replaceChildren(...enlaces);
    const habilitar = () => enlaces.forEach(a => a.setAttribute('aria-disabled', String(!motivo())));
    $('#motivo').oninput = habilitar; habilitar();
  }

  /* ---------- Resumen y configuración ---------- */
  function panel(datos) {
    $('#panel').hidden = false;
    const hoy = new Date(), faltan = datos.vuelta ? R.diasHasta(datos.vuelta, hoy) : null;
    const activo = faltan > 0;
    const larga = datos.vuelta && new Date(datos.vuelta + 'T12:00').toLocaleDateString('es-AR',
      { weekday: 'long', day: 'numeric', month: 'long' });
    if (activo) {
      $('#estado').textContent = `Freno puesto hasta el ${larga}`;
      $('#estadoTexto').textContent = datos.intentos.length
        ? 'Ese día se apaga solo.'
        : 'Todavía no saltó ninguna vez. Abrí una app del trabajo para probarlo.';
    } else {
      $('#estado').textContent = faltan === null ? 'Desconectá del trabajo' : 'Ya volviste';
      $('#estadoTexto').textContent = faltan === null
        ? 'Una pausa antes de abrir Slack, Gmail o Teams. Se configura una vez y se apaga sola cuando volvés.'
        : 'El freno se apagó. Para las próximas vacaciones, poné otra fecha.';
    }

    $('#resumen').hidden = !datos.intentos.length;
    const r = R.resumen(datos.intentos, R.dia(hoy));
    $('#hoyIntentos').textContent = r.intentos;
    $('#hoyEvitados').textContent = r.evitados;
    $('#hoyEntradas').textContent = r.entradas;
    const dias = [...new Set(datos.intentos.map(i => i.dia))].sort().reverse();
    $('#dias').replaceChildren(...dias.map(d => {
      const x = R.resumen(datos.intentos, d), li = document.createElement('li');
      li.append(crear('b', new Date(d + 'T12:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' })),
        crear('p', `${veces(x.intentos, 'intento', 'intentos')}, ${veces(x.entradas, 'entrada', 'entradas')}`),
        ...x.motivos.map(m => crear('p', `“${m}”`)));
      return li;
    }));

    $('#ajustes').open = !activo;
    $('#apagar').hidden = !activo;
    $('#apps').replaceChildren(...APPS.map(([n]) => {
      const l = crear('label', ''), c = document.createElement('input');
      c.type = 'checkbox'; c.value = n; c.checked = datos.apps.includes(n);
      l.append(c, n === 'Otra' ? 'Otra app' : n); return l;
    }));
    const manana = new Date(hoy); manana.setDate(manana.getDate() + 1);
    $('#vuelta').min = R.dia(manana);
    if (activo) $('#vuelta').value = datos.vuelta;

    $('#activar').onclick = e => {
      const vuelta = $('#vuelta').value;
      const apps = [...document.querySelectorAll('#apps input:checked')].map(c => c.value);
      const error = !apps.length ? 'Elegí al menos una app en el paso 1.'
        : !vuelta ? 'Falta la fecha de regreso en el paso 1.'
          : R.diasHasta(vuelta, new Date()) < 1 ? 'La fecha de regreso tiene que ser desde mañana.' : '';
      $('#errorConfig').textContent = error; $('#errorConfig').hidden = !error;
      if (error) { e.preventDefault(); return; }
      cambiar(d => { d.vuelta = vuelta; d.apps = apps; });
      e.currentTarget.href = R.urlAtajo(R.regla(vuelta));
    };
    $('#apagar').onclick = e => {
      cambiar(d => { d.vuelta = null; });
      e.currentTarget.href = R.urlAtajo(R.regla(null));
      setTimeout(() => { $('#apagar').hidden = true; $('#estado').textContent = 'Freno apagado';
        $('#estadoTexto').textContent = 'Para volver a ponerlo, tocá Guardar y activar.'; }, 0);
    };

    const direccion = location.origin + location.pathname + '?vuelta=';
    $('#direccion').textContent = direccion;
    $('#copiarDireccion').dataset.copiar = direccion;
    document.querySelectorAll('[data-copiar]').forEach(b => {
      b.onclick = async () => {
        try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = 'Copiado'; }
        catch { b.textContent = 'Mantené apretado el texto'; }
      };
    });
  }

  /* ---------- Arranque ---------- */
  const q = new URLSearchParams(location.search);
  let datos = leer(), id = q.get('intento');
  if (q.has('vuelta')) {
    const desdeUrl = R.vueltaDesdeSello(q.get('vuelta'));
    datos = cambiar(d => {
      d.vuelta = d.vuelta || desdeUrl;
      if (!d.vuelta || R.diasHasta(d.vuelta, new Date()) < 1) return;
      const hoy = R.dia(new Date());
      id = String(Date.now());
      d.intentos.push({ id, dia: hoy, fin: null,
        espera: R.espera(d.intentos.filter(i => i.dia === hoy).length) });
    });
    /* La dirección pasa a nombrar este intento: recargar no suma otro. */
    history.replaceState(null, '', id ? '?intento=' + id : './');
  }
  const abierto = datos.intentos.find(i => i.id === id && i.fin === null);
  if (abierto && datos.vuelta && R.diasHasta(datos.vuelta, new Date()) > 0) pausa(id, datos); else panel(datos);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
})();
