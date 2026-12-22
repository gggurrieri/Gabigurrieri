/* Reglas puras: sin DOM ni almacenamiento, para poder probarlas con node. */
(function (raiz) {
  const PASE_MIN = 10;
  const ESPERAS = [20, 40, 60];
  const ATAJO = 'Freno regla';
  const p2 = n => String(n).padStart(2, '0');

  const dia = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  /* AAAAMMDDHHmm: el mismo formato que arma Atajos, para comparar números. */
  const sello = d => Number(dia(d).replace(/-/g, '') + p2(d.getHours()) + p2(d.getMinutes()));
  const finDelPase = d => sello(new Date(d.getTime() + PASE_MIN * 60000));
  const espera = previos => ESPERAS[Math.min(previos, ESPERAS.length - 1)];

  const diasHasta = (vuelta, hoy) =>
    Math.round((Date.parse(vuelta) - Date.parse(dia(hoy))) / 86400000);

  const regla = (vuelta, pase = 0) =>
    JSON.stringify({ pase, vuelta: vuelta ? Number(vuelta.replace(/-/g, '') + '0000') : 0 });

  function vueltaDesdeSello(s) {
    const m = /^(\d{4})(\d\d)(\d\d)\d{4}$/.exec(s || '');
    if (!m) return null;
    const f = `${m[1]}-${m[2]}-${m[3]}`;
    return Number.isNaN(Date.parse(f)) ? null : f;
  }

  const urlAtajo = (texto, abrir) =>
    'shortcuts://x-callback-url/run-shortcut?name=' + encodeURIComponent(ATAJO) +
    '&input=text&text=' + encodeURIComponent(texto) +
    (abrir ? '&x-success=' + encodeURIComponent(abrir) : '');

  function resumen(intentos, d) {
    const hoy = intentos.filter(i => i.dia === d);
    const urg = hoy.filter(i => i.fin === 'urgente');
    return { intentos: hoy.length, evitados: hoy.length - urg.length,
      entradas: urg.length, motivos: urg.map(i => i.motivo) };
  }

  const api = { PASE_MIN, ATAJO, dia, sello, finDelPase, espera, diasHasta, regla,
    vueltaDesdeSello, urlAtajo, resumen };
  if (typeof module !== 'undefined') module.exports = api; else raiz.Reglas = api;
})(this);
