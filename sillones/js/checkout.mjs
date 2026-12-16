// Checkout: contacto, entrega (domicilio con cotización o retiro) y medio de pago. Resumen recalculado en pantalla.
// Con Supabase, crear-pago recalcula el precio en el servidor; en modo demo no se cobra nada.
import { montarLayout } from './layout.mjs';
import { crearCarrito, revisarCarrito, resumenCompra } from '../lib/carrito.mjs';
import { validarCliente } from '../lib/validacion.mjs';
import { cotizarEnvio } from '../lib/envio.mjs';
import { formatoPesos, textoCuotas } from '../lib/precio.mjs';
import { el, describirItem } from './carrito-pagina.mjs';

const CONDICIONES_IVA = ['Responsable Inscripto', 'Monotributista', 'Exento'];

// Errores de negocio de crear-pago (400 { error }) en palabras de la persona.
const MENSAJES_ERROR = {
  producto_no_disponible: 'Hay productos en tu carrito que ya no están disponibles. Volvé al carrito para revisarlo.',
  combinacion_no_disponible: 'Hay productos en tu carrito que ya no están disponibles. Volvé al carrito para revisarlo.',
  cantidad_invalida: 'Revisá las cantidades del carrito (hasta 5 por producto).',
  orientacion_requerida: 'Falta elegir la orientación de un producto. Volvé al carrito para revisarlo.',
  envio_fuera_de_zona: 'No llegamos a ese código postal con envío propio. Elegí retiro por el local o escribinos por WhatsApp.',
  cp_invalido: 'Revisá el código postal',
  retiro_no_habilitado: 'El retiro por el local no está disponible en este momento.',
  carrito_vacio: 'Tu carrito está vacío',
};

function campo(nombre, etiqueta, { tipo = 'text', modo = null, auto = null } = {}) {
  const label = el('label', 'checkout__campo');
  label.append(etiqueta);
  const input = el('input'); input.name = nombre; input.type = tipo;
  if (modo) input.inputMode = modo;
  if (auto) input.autocomplete = auto;
  const err = el('span', 'checkout__error'); err.dataset.error = nombre; err.setAttribute('role', 'alert');
  label.append(input, err);
  return { label, input, err };
}

function opcion(nombre, valor, titulo, checked) {
  const label = el('label', 'checkout__opcion');
  const r = el('input'); r.type = 'radio'; r.name = nombre; r.value = valor; r.checked = !!checked;
  const caja = el('span'); caja.append(el('strong', null, titulo));
  label.append(r, caja);
  return { label, radio: r, caja };
}

export async function iniciar() {
  const { datos, config } = await montarLayout({ titulo: 'Finalizar compra' });
  const cont = document.getElementById('checkout');
  const carrito = crearCarrito(globalThis.localStorage);
  const [modelos, zonas] = await Promise.all([datos.listarModelos(), datos.listarZonas()]);
  const items = carrito.items();
  const revisados = revisarCarrito(items, modelos);
  cont.replaceChildren();

  if (!items.length) {
    cont.append(el('p', null, 'Tu carrito está vacío'), Object.assign(el('a', 'boton', 'Ver productos'), { href: 'productos.html' }));
    return;
  }
  if (revisados.some((r) => !r.disponible)) {
    cont.append(el('p', 'carrito__aviso', 'Hay productos en tu carrito que ya no están disponibles. Quitalos para continuar.'),
      Object.assign(el('a', 'boton', 'Volver al carrito'), { href: 'carrito.html' }));
    return;
  }

  const pct = config.descuento_transferencia_pct ?? 0;
  const retiroOk = !!config.retiro_habilitado;
  const form = el('form', 'checkout'); form.dataset.checkout = ''; form.noValidate = true;

  // Contacto
  const fsC = el('fieldset', 'checkout__grupo'); fsC.append(el('legend', null, 'Tus datos'));
  const nombre = campo('nombre', 'Nombre y apellido', { auto: 'name' });
  const email = campo('email', 'Email', { tipo: 'email', modo: 'email', auto: 'email' });
  const telefono = campo('telefono', 'Teléfono', { tipo: 'tel', modo: 'tel', auto: 'tel' });
  const documento = campo('documento', 'DNI o CUIT', { modo: 'numeric' });
  const lf = el('label', 'checkout__opcion');
  const facturaA = el('input'); facturaA.type = 'checkbox'; facturaA.name = 'facturaA';
  lf.append(facturaA, el('span', null, 'Necesito factura A'));
  const panelA = el('div', 'checkout__sub'); panelA.hidden = true;
  const cuit = campo('cuit', 'CUIT', { modo: 'numeric' });
  const lIva = el('label', 'checkout__campo'); lIva.append('Condición frente al IVA');
  const iva = el('select'); iva.name = 'condicionIva';
  iva.append(new Option('Elegí una opción', ''), ...CONDICIONES_IVA.map((c) => new Option(c, c)));
  const errIva = el('span', 'checkout__error'); errIva.dataset.error = 'condicionIva'; errIva.setAttribute('role', 'alert');
  lIva.append(iva, errIva);
  panelA.append(cuit.label, lIva);
  fsC.append(nombre.label, email.label, telefono.label, documento.label, lf, panelA);

  // Entrega
  const fsE = el('fieldset', 'checkout__grupo'); fsE.append(el('legend', null, 'Entrega'));
  const oDom = opcion('entrega', 'domicilio', 'Envío a domicilio', true);
  fsE.append(oDom.label);
  const panelDom = el('div', 'checkout__sub');
  const direccion = campo('direccion', 'Calle, número y localidad', { auto: 'street-address' });
  const cp = campo('cp', 'Código postal', { modo: 'text', auto: 'postal-code' });
  const estado = el('p', 'checkout__estado'); estado.dataset.envioEstado = ''; estado.setAttribute('aria-live', 'polite');
  panelDom.append(direccion.label, cp.label, estado);
  fsE.append(panelDom);
  let oRet = null; const panelRet = el('div', 'checkout__sub'); panelRet.hidden = true; panelRet.dataset.retiroInfo = '';
  if (retiroOk) {
    oRet = opcion('entrega', 'retiro', 'Retiro por el local', false);
    panelRet.append(el('p', null, `Retirás en: ${config.retiro_direccion ?? ''}`));
    fsE.append(oRet.label, panelRet);
  }

  // Pago
  const fsP = el('fieldset', 'checkout__grupo'); fsP.append(el('legend', null, 'Medio de pago'));
  const oTar = opcion('medio', 'tarjeta', 'Tarjeta de crédito o débito', true);
  const cuotas = textoCuotas(config.cuotas_sin_interes ?? 0);
  if (cuotas) oTar.caja.append(el('small', null, cuotas));
  const oTra = opcion('medio', 'transferencia', 'Transferencia bancaria', false);
  const textoTra = el('small'); oTra.caja.append(textoTra);
  fsP.append(oTar.label, oTra.label);

  // Resumen
  const resumen = el('div', 'checkout__resumen'); resumen.dataset.resumen = '';
  const boton = el('button', 'boton', 'Pagar'); boton.type = 'submit';
  const avisoPago = el('p', 'checkout__error'); avisoPago.setAttribute('role', 'alert');

  const lista = el('ul', 'checkout__items');
  for (const r of revisados) {
    const d = describirItem(r.item, modelos.find((m) => m.slug === r.item.modeloSlug), datos);
    lista.append(el('li', null, `${r.item.cantidad} × ${d.nombre} — ${d.detalle}`));
  }

  form.append(fsC, fsE, fsP, el('h2', null, 'Resumen'), lista, resumen, avisoPago, boton);
  cont.append(form);

  const entrega = () => (form.elements.entrega.value || 'domicilio');
  const medio = () => form.elements.medio.value;
  const cotizacion = () => (cp.input.value.trim() ? cotizarEnvio(cp.input.value, zonas) : null);

  function envioActual() {
    if (entrega() === 'retiro') return { monto: 0, texto: formatoPesos(0), bloquea: false };
    const c = cotizacion();
    if (c?.tipo === 'zona') return { monto: c.zona.costo, texto: formatoPesos(c.zona.costo), bloquea: false };
    return { monto: 0, texto: 'A calcular', bloquea: !!c };
  }

  let enviando = false; // evita pedir dos veces mientras crear-pago responde

  function pintar() {
    const dom = entrega() === 'domicilio';
    panelDom.hidden = !dom; panelRet.hidden = dom || !retiroOk;
    panelA.hidden = !facturaA.checked;
    const c = cotizacion();
    estado.replaceChildren();
    if (dom && c?.tipo === 'zona') {
      estado.textContent = `Envío a ${c.zona.nombre}: ${formatoPesos(c.zona.costo)}. Llega en ${c.zona.plazoDias} días hábiles luego de fabricado.`;
    } else if (dom && c?.tipo === 'fuera_de_zona') {
      estado.append('No llegamos a ese código postal con envío propio. ');
      if (retiroOk) estado.append('Podés elegir retiro por el local o ');
      const wa = el('a', null, 'escribirnos por WhatsApp');
      wa.href = `https://wa.me/${encodeURIComponent(config.whatsapp ?? '')}?text=${encodeURIComponent(`Hola! Quiero comprar y mi código postal es ${c.cp}. ¿Pueden enviar?`)}`;
      wa.target = '_blank'; wa.rel = 'noopener';
      estado.append(wa, '.');
    } else if (dom && c?.tipo === 'cp_invalido') {
      estado.textContent = 'Revisá el código postal';
    } else if (dom) {
      estado.textContent = 'Ingresá tu código postal para calcular el envío.';
    }
    const envio = envioActual();
    const res = resumenCompra({ revisados, medio: medio(), envio: envio.monto, descuentoPct: pct });
    const conTransf = resumenCompra({ revisados, medio: 'transferencia', envio: envio.monto, descuentoPct: pct });
    textoTra.textContent = `${pct}% de descuento sobre los productos: total ${formatoPesos(conTransf.total)}`;
    const fila = (t, v, extra) => { const p = el('p', 'checkout__fila'); p.append(el('span', null, t), el('span', null, v)); if (extra) Object.assign(p.dataset, extra); return p; };
    resumen.replaceChildren(
      fila('Subtotal', formatoPesos(res.subtotal)),
      fila('Envío', envio.texto),
      ...(res.descuento ? [fila(`Descuento por transferencia (${pct}%)`, `-${formatoPesos(res.descuento)}`)] : []),
      fila('Total', formatoPesos(res.total), { total: '' }),
    );
    resumen.querySelector('[data-total]').classList.add('checkout__fila--total');
    if (medio() === 'transferencia' && config.cbu_alias) resumen.append(el('p', 'checkout__nota', `Te mostramos los datos para transferir (${config.cbu_alias}) al confirmar.`));
    boton.disabled = envio.bloquea || enviando;
  }

  form.addEventListener('input', pintar);
  form.addEventListener('change', pintar);

  // Aviso de cambio de precio (409): se muestra el total nuevo y se pide confirmar de nuevo.
  const avisoPrecio = el('div', 'checkout__precio'); avisoPrecio.dataset.precioCambio = ''; avisoPrecio.hidden = true;
  avisoPrecio.setAttribute('role', 'alert');
  avisoPago.before(avisoPrecio);

  const datosCliente = () => ({
    nombre: nombre.input.value, email: email.input.value, telefono: telefono.input.value,
    documento: documento.input.value, facturaA: facturaA.checked, cuit: cuit.input.value, condicionIva: iva.value,
  });
  const mostrarErrores = (errores) => form.querySelectorAll('[data-error]').forEach((e) => { e.textContent = errores[e.dataset.error] ?? ''; });

  // Con Supabase: el servidor recalcula el precio y crea el pedido. totalVisto es el total que vio la persona.
  async function pagar(totalVisto) {
    if (enviando) return;
    enviando = true;
    avisoPrecio.hidden = true; avisoPrecio.replaceChildren();
    avisoPago.textContent = '';
    boton.disabled = true; boton.textContent = 'Procesando…';
    const cuerpo = {
      items: carrito.items(), cliente: datosCliente(), medio: medio(), totalVisto,
      entrega: entrega() === 'retiro' ? { tipo: 'retiro' } : { tipo: 'domicilio', cp: cp.input.value.trim(), direccion: direccion.input.value.trim() },
    };
    let r = null;
    try { r = await datos.crearPago(cuerpo); } catch { r = null; }
    if (r?.status === 200 && r.cuerpo?.numero && r.cuerpo?.token) {
      // El botón queda deshabilitado mientras se navega: no se crea un segundo pedido.
      if (cuerpo.medio === 'tarjeta' && r.cuerpo.urlPago) {
        // El carrito se vacía en gracias cuando el pago queda aprobado: si se rechaza, se reintenta con él.
        location.href = r.cuerpo.urlPago;
        return;
      }
      carrito.vaciar(); // transferencia: el pedido quedó creado
      location.href = `gracias.html?${new URLSearchParams({ numero: r.cuerpo.numero, token: r.cuerpo.token })}`;
      return;
    }
    enviando = false;
    boton.textContent = 'Pagar';
    pintar();
    if (r?.status === 409 && Number.isInteger(r.cuerpo?.total)) {
      const nuevo = r.cuerpo.total;
      const confirmar = el('button', 'boton', `Confirmar y pagar ${formatoPesos(nuevo)}`); confirmar.type = 'button';
      confirmar.dataset.confirmarPrecio = '';
      confirmar.addEventListener('click', () => pagar(nuevo));
      avisoPrecio.append(el('p', null, `El precio cambió: ahora es ${formatoPesos(nuevo)}`), confirmar);
      avisoPrecio.hidden = false;
      return;
    }
    if (r?.status === 400 && r.cuerpo?.error === 'datos_invalidos') {
      mostrarErrores(r.cuerpo.campos ?? {});
      avisoPago.textContent = 'Revisá los datos marcados.';
      return;
    }
    if (r?.status === 400) {
      avisoPago.textContent = MENSAJES_ERROR[r.cuerpo?.error] ?? 'No pudimos procesar el pedido. Revisá los datos y probá de nuevo.';
      return;
    }
    avisoPago.textContent = 'No pudimos iniciar el pago. Probá de nuevo en unos minutos.';
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const datosForm = datosCliente();
    const errores = validarCliente(datosForm);
    if (entrega() === 'domicilio') {
      if (!direccion.input.value.trim()) errores.direccion = 'Ingresá tu dirección de entrega';
      const c = cotizacion();
      if (!c) errores.cp = 'Ingresá tu código postal';
      else if (c.tipo !== 'zona') errores.cp = 'Revisá el código postal';
    }
    mostrarErrores(errores);
    const primero = Object.keys(errores)[0];
    if (primero) { form.elements[primero]?.focus(); avisoPago.textContent = 'Revisá los datos marcados.'; return; }
    avisoPago.textContent = '';
    if (typeof datos.crearPago === 'function') {
      const { total } = resumenCompra({ revisados, medio: medio(), envio: envioActual().monto, descuentoPct: pct });
      pagar(total);
      return;
    }
    // Demo: no se cobra nada.
    carrito.vaciar();
    location.href = 'gracias.html?demo=1';
  });

  pintar();
}
