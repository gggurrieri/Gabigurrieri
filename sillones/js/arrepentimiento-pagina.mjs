// Página del botón de arrepentimiento: número de pedido + email (+ motivo opcional), sin login.
// Muestra el código que devuelve el servidor. En modo demostración no hay servidor ni búsqueda de pedido.
import { montarLayout } from './layout.mjs';

const MAX_MOTIVO = 500;

function nodo(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto != null) n.textContent = texto;
  return n;
}

function campo(nombre, etiqueta, control) {
  const label = nodo('label', 'checkout__campo');
  label.append(etiqueta);
  control.name = nombre;
  const err = nodo('span', 'checkout__error'); err.dataset.error = nombre; err.setAttribute('role', 'alert');
  label.append(control, err);
  return { label, err };
}

export async function iniciar() {
  const { datos } = await montarLayout({ titulo: 'Botón de arrepentimiento' });
  const cont = document.getElementById('arrepentimiento');
  cont.replaceChildren();

  const form = nodo('form', 'arrepentimiento__form');
  form.noValidate = true;
  const num = nodo('input'); num.type = 'text'; num.inputMode = 'numeric'; num.autocomplete = 'off'; num.required = true;
  const mail = nodo('input'); mail.type = 'email'; mail.autocomplete = 'email'; mail.required = true;
  const motivo = nodo('textarea'); motivo.rows = 4; motivo.maxLength = MAX_MOTIVO;
  const cNum = campo('numero', 'Número de pedido', num);
  const cMail = campo('email', 'Email con el que compraste', mail);
  const cMotivo = campo('motivo', 'Motivo (opcional)', motivo);
  const aviso = nodo('p', 'checkout__error'); aviso.dataset.aviso = ''; aviso.setAttribute('role', 'alert');
  const enviar = nodo('button', 'boton', 'Arrepentirme de la compra'); enviar.type = 'submit';
  form.append(
    nodo('p', 'checkout__nota', 'Si te arrepentiste de tu compra, completá estos datos. No necesitás iniciar sesión.'),
    cNum.label, cMail.label, cMotivo.label, aviso, enviar,
  );
  cont.append(form);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    for (const c of [cNum, cMail, cMotivo]) c.err.textContent = '';
    aviso.textContent = '';
    const numero = /^\d{1,9}$/.test(num.value.trim()) ? Number(num.value.trim()) : null;
    const email = mail.value.trim();
    let hayError = false;
    if (!numero) { cNum.err.textContent = 'Ingresá el número de pedido (solo números)'; hayError = true; }
    if (!email.includes('@')) { cMail.err.textContent = 'Ingresá un email válido'; hayError = true; }
    if (hayError) return;

    enviar.disabled = true;
    try {
      const r = await datos.solicitarArrepentimiento({ numero, email, motivo: motivo.value.trim() });
      if (r.status === 200) return mostrarCodigo(cont, r.cuerpo);
      if (r.status === 404) aviso.textContent = r.cuerpo?.mensaje ?? 'No encontramos un pedido con esos datos';
      else if (r.status === 409) aviso.textContent = 'Este pedido ya fue cancelado o ya registraste el arrepentimiento. Si tenés dudas, escribinos por WhatsApp.';
      else if (r.status === 400) aviso.textContent = 'Revisá los datos ingresados.';
      else aviso.textContent = 'No pudimos registrar tu arrepentimiento. Probá de nuevo en unos minutos o escribinos por WhatsApp.';
    } catch {
      aviso.textContent = 'No pudimos registrar tu arrepentimiento. Probá de nuevo en unos minutos o escribinos por WhatsApp.';
    }
    enviar.disabled = false;
  });
}

function mostrarCodigo(cont, { codigo, fueraDePlazo }) {
  const caja = nodo('div', 'arrepentimiento__listo');
  caja.dataset.estado = 'registrado';
  const codigoNodo = nodo('p', 'arrepentimiento__codigo', codigo); codigoNodo.dataset.codigo = '';
  caja.append(
    nodo('h2', null, 'Registramos tu arrepentimiento'),
    nodo('p', null, 'Tu código es:'),
    codigoNodo,
    nodo('p', null, 'Guardalo: lo vas a necesitar si nos escribís. También te lo enviamos por email.'),
    nodo('p', null, 'Te contactaremos para coordinar la devolución.'),
  );
  if (fueraDePlazo) caja.append(nodo('p', 'checkout__nota', 'Pasaron más de 10 días desde la entrega, así que vamos a analizar tu caso.'));
  const volver = nodo('a', 'boton boton--claro', 'Volver al inicio'); volver.href = 'index.html';
  caja.append(volver);
  cont.replaceChildren(caja);
  codigoNodo.scrollIntoView?.({ block: 'center' });
}
