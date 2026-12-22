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
    ver('#pausa');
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
      $('#espera .orbe').style.setProperty('--avance', Math.min(1, pasado / total));
    };
    const reloj = setInterval(() => {
      const ahora = Date.now();
      if (!document.hidden) pasado += Math.min(ahora - antes, 1000);
      antes = ahora;
      pintar();
      if (pasado >= total) {
        clearInterval(reloj);
        $('#segundos').textContent = '✓';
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
      const a = crear('a', nombre === 'Otra' ? 'Otra app' : nombre);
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

  const ver = s => ['#pausa', '#bienvenida', '#guia', '#panel'].forEach(x => { $(x).hidden = x !== s; });
  const activo = d => !!d.vuelta && R.diasHasta(d.vuelta, new Date()) > 0;
  /* Quien ya frenó alguna app tiene Atajos andando, aunque no haya cerrado la guía. */
  const atajosListos = d => !!d.listo || d.intentos.length > 0;

  /* ---------- Inicio ---------- */
  function inicio() {
    const d = leer();
    if (activo(d)) return panel(d);
    ver('#bienvenida');
    if (d.vuelta) {
      $('#bienvenidaTitulo').textContent = 'Ya volviste';
      $('#bienvenidaTexto').textContent = 'El freno se apagó. Para las próximas vacaciones, poné otra fecha.';
      $('#empezar').textContent = 'Poner otra fecha';
    }
    $('#empezar').onclick = () => guia();
    $('#verResumen').hidden = !d.intentos.length;
    $('#verResumen').onclick = () => panel(leer());
  }

  /* ---------- Configuración, un paso por pantalla ---------- */
  const PASO = 'freno_paso';
  function guia(desde) {
    const d = leer(), rapida = atajosListos(d) && !desde;
    const pasos = rapida ? ['apps', 'fecha', 'activar'] : ['apps', 'fecha', 'atajo', 'activar', 'automatizacion'];
    let n = Math.max(0, pasos.indexOf(desde)), activado = !!desde && activo(d);
    ver('#guia');

    $('#apps').replaceChildren(...APPS.map(([a]) => {
      const l = crear('label', a === 'Otra' ? 'Otra app' : a), c = document.createElement('input');
      c.type = 'checkbox'; c.value = a; c.checked = d.apps.includes(a);
      c.onchange = pintar; l.append(c); return l;
    }));
    const manana = new Date(); manana.setDate(manana.getDate() + 1);
    $('#vuelta').min = R.dia(manana);
    $('#vuelta').value = activo(d) ? d.vuelta : '';
    $('#vuelta').oninput = pintar;
    $('#notaApps').hidden = !rapida;

    const elegidas = () => [...document.querySelectorAll('#apps input:checked')].map(c => c.value);
    const fechaBien = () => !!$('#vuelta').value && R.diasHasta($('#vuelta').value, new Date()) > 0;

    function pintar() {
      const paso = pasos[n], ultimo = n === pasos.length - 1;
      document.querySelectorAll('#guia section').forEach(x => { x.hidden = x.dataset.paso !== paso; });
      $('#progreso i').style.width = (n + 1) / pasos.length * 100 + '%';
      $('#progreso').setAttribute('aria-valuemax', pasos.length);
      $('#progreso').setAttribute('aria-valuenow', n + 1);
      $('#errorFecha').hidden = !$('#vuelta').value || fechaBien();
      $('#activar').classList.toggle('principal', !activado);
      $('#activar').textContent = activado ? 'Guardar de nuevo' : 'Guardar y activar';
      $('#siguiente').textContent = ultimo ? 'Listo' : 'Siguiente';
      $('#siguiente').disabled = (paso === 'apps' && !elegidas().length) ||
        (paso === 'fecha' && !fechaBien()) || (paso === 'activar' && !activado);
      /* Si iOS recarga la página al volver de Atajos, se retoma acá. */
      if (activado) sessionStorage.setItem(PASO, paso);
    }
    const mover = m => { n += m; pintar(); scrollTo(0, 0); };
    const salir = () => { sessionStorage.removeItem(PASO); inicio(); scrollTo(0, 0); };

    $('#atras').onclick = () => n ? mover(-1) : salir();
    $('#cerrar').onclick = salir;
    $('#siguiente').onclick = () => {
      if (pasos[n] === 'fecha') activado = false;
      if (n < pasos.length - 1) return mover(1);
      cambiar(x => { x.listo = true; }); salir();
    };
    $('#activar').onclick = e => {
      const vuelta = $('#vuelta').value;
      cambiar(x => { x.vuelta = vuelta; x.apps = elegidas(); });
      e.currentTarget.href = R.urlAtajo(R.regla(vuelta));
      activado = true; setTimeout(pintar, 0);
    };

    const direccion = location.origin + location.pathname + '?vuelta=';
    $('#direccion').textContent = $('#copiarDireccion').dataset.copiar = direccion;
    document.querySelectorAll('[data-copiar]').forEach(b => {
      b.onclick = async () => {
        try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = 'Copiado'; }
        catch { b.textContent = 'Copialo a mano'; }
      };
    });
    pintar();
  }

  /* ---------- Resumen ---------- */
  function panel(d) {
    ver('#panel');
    const puesto = activo(d), listo = atajosListos(d), hoy = R.dia(new Date());
    const fecha = (x, o) => new Date(x + 'T12:00').toLocaleDateString('es-AR', o);
    $('#estado').textContent = puesto ? `Hasta el ${fecha(d.vuelta, { weekday: 'long', day: 'numeric', month: 'long' })}` : 'Freno apagado';
    $('#estadoTexto').textContent = !puesto ? 'Poné una fecha para volver a usarlo.'
      : !listo ? 'Falta la automatización de Atajos para que empiece a frenar.'
        : !d.intentos.length ? 'Todavía no saltó. Abrí una app del trabajo para probarlo.'
          : `${d.apps.map(a => a === 'Otra' ? 'otra app' : a).join(', ')}. Ese día se apaga solo.`;
    $('#terminar').hidden = !puesto || listo;
    $('#terminar').onclick = () => guia('atajo');

    $('#resumen').hidden = !d.intentos.length;
    const r = R.resumen(d.intentos, hoy);
    $('#hoyIntentos').textContent = r.intentos;
    $('#hoyEvitados').textContent = r.evitados;
    $('#hoyEntradas').textContent = r.entradas;
    const dias = [...new Set(d.intentos.map(i => i.dia))].sort().reverse();
    $('#dias').replaceChildren(...dias.map(x => {
      const y = R.resumen(d.intentos, x), li = document.createElement('li');
      li.append(crear('b', x === hoy ? 'Hoy' : fecha(x, { weekday: 'long', day: 'numeric', month: 'short' })),
        crear('p', `${veces(y.intentos, 'intento', 'intentos')}, ${veces(y.entradas, 'entrada', 'entradas')}`),
        ...y.motivos.map(m => crear('p', `“${m}”`)));
      return li;
    }));

    $('#cambiar').onclick = () => guia();
    $('#verGuia').hidden = !puesto || !listo;
    $('#verGuia').onclick = () => guia('atajo');
    $('#apagar').hidden = !puesto;
    $('#apagar').onclick = e => {
      cambiar(x => { x.vuelta = null; });
      e.currentTarget.href = R.urlAtajo(R.regla(null));
      setTimeout(() => panel(leer()), 0);
    };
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
  const retomar = sessionStorage.getItem(PASO);
  if (abierto && activo(datos)) pausa(id, datos);
  else if (retomar && activo(datos)) guia(retomar);
  else inicio();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
})();
