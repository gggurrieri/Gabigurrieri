// Checkout: contacto, entrega (domicilio con cotización o retiro) y medio de pago. Resumen recalculado en pantalla.
import { montarLayout } from './layout.mjs';
import { crearCarrito, revisarCarrito, resumenCompra } from '../lib/carrito.mjs';
import { validarCliente } from '../lib/validacion.mjs';
import { cotizarEnvio } from '../lib/envio.mjs';
import { formatoPesos, textoCuotas } from '../lib/precio.mjs';
import { el, describirItem } from './carrito-pagina.mjs';

const CONDICIONES_IVA = ['Responsable Inscripto', 'Monotributista', 'Exento'];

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
    boton.disabled = envio.bloquea;
  }

  form.addEventListener('input', pintar);
  form.addEventListener('change', pintar);

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const datosForm = {
      nombre: nombre.input.value, email: email.input.value, telefono: telefono.input.value,
      documento: documento.input.value, facturaA: facturaA.checked, cuit: cuit.input.value, condicionIva: iva.value,
    };
    const errores = validarCliente(datosForm);
    if (entrega() === 'domicilio') {
      if (!direccion.input.value.trim()) errores.direccion = 'Ingresá tu dirección de entrega';
      const c = cotizacion();
      if (!c) errores.cp = 'Ingresá tu código postal';
      else if (c.tipo !== 'zona') errores.cp = 'Revisá el código postal';
    }
    form.querySelectorAll('[data-error]').forEach((e) => { e.textContent = errores[e.dataset.error] ?? ''; });
    const primero = Object.keys(errores)[0];
    if (primero) { form.elements[primero]?.focus(); avisoPago.textContent = 'Revisá los datos marcados.'; return; }
    avisoPago.textContent = '';
    // Demo: no se cobra. Task 11 reemplaza esto por crear-pago en el servidor.
    carrito.vaciar();
    location.href = 'gracias.html?demo=1';
  });

  pintar();
}
