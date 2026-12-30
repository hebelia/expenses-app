/**
 * Mis gastos: lee Mercado Pago, categoriza y pregunta lo que no sabe.
 * No depende de Android ni de iOS: todo lo que necesita del móvil lo pide al objeto global "Movil"
 * (archivos, red, avisos y clave cifrada). Para otra plataforma basta con escribir ese objeto.
 *
 * Las funciones que terminan en "_" son internas. Las que empiezan con "api" las usa la pantalla.
 */

const DIAS_HISTORIAL = 360; // Mercado Pago no deja consultar más de un año
const DIAS_POR_REPORTE = 90;
const DIAS_REPASO = 3; // cada lectura vuelve a mirar unos días atrás, por si algo cambió
const HORAS_ENTRE_REPORTES = 24;
const DETALLES_POR_VUELTA = 300;

// ---------------------------------------------------------------- Categorías

// clase: "gasto" suma en lo que sale, "ingreso" en lo que entra, "neutro" no suma.
const CATEGORIAS = [
  { id: 'super', nombre: 'Supermercado', clase: 'gasto' },
  { id: 'comida', nombre: 'Comida afuera', clase: 'gasto' },
  { id: 'uber', nombre: 'Uber y taxis', clase: 'gasto', grupo: 'transporte' },
  { id: 'colectivo', nombre: 'Colectivo y SUBE', clase: 'gasto', grupo: 'transporte' },
  { id: 'transporte', nombre: 'Otros transportes', clase: 'gasto', grupo: 'transporte' },
  { id: 'alquiler', nombre: 'Alquiler', clase: 'gasto', grupo: 'casa' },
  { id: 'expensas', nombre: 'Expensas', clase: 'gasto', grupo: 'casa' },
  { id: 'luz', nombre: 'Luz', clase: 'gasto', grupo: 'casa' },
  { id: 'gas', nombre: 'Gas', clase: 'gasto', grupo: 'casa' },
  { id: 'agua', nombre: 'Agua', clase: 'gasto', grupo: 'casa' },
  { id: 'internet', nombre: 'Internet y celular', clase: 'gasto', grupo: 'casa' },
  { id: 'tgi', nombre: 'TGI', clase: 'gasto', grupo: 'casa' },
  { id: 'seguro', nombre: 'Seguro de alquiler', clase: 'gasto', grupo: 'casa' },
  { id: 'casa', nombre: 'Servicios', clase: 'gasto', grupo: 'casa' },
  { id: 'hogar', nombre: 'Hogar', clase: 'gasto', grupo: 'casa' },
  { id: 'suscripciones', nombre: 'Suscripciones', clase: 'gasto' },
  { id: 'salud', nombre: 'Salud y cuidado', clase: 'gasto' },
  { id: 'compras', nombre: 'Compras', clase: 'gasto' },
  { id: 'ocio', nombre: 'Salidas y ocio', clase: 'gasto' },
  { id: 'educacion', nombre: 'Educación', clase: 'gasto' },
  { id: 'mascotas', nombre: 'Mascotas', clase: 'gasto' },
  { id: 'personas', nombre: 'Familia y amigos', clase: 'gasto' },
  { id: 'deudas', nombre: 'Tarjeta y préstamos', clase: 'gasto' },
  { id: 'impuestos', nombre: 'Impuestos y comisiones', clase: 'gasto' },
  { id: 'otros', nombre: 'Otros gastos', clase: 'gasto' },
  { id: 'sueldo', nombre: 'Sueldo', clase: 'ingreso' },
  { id: 'ventas', nombre: 'Ventas y trabajos', clase: 'ingreso' },
  { id: 'rendimientos', nombre: 'Rendimientos', clase: 'ingreso' },
  { id: 'devoluciones', nombre: 'Devoluciones', clase: 'ingreso' },
  { id: 'otros_ingresos', nombre: 'Otros ingresos', clase: 'ingreso' },
  { id: 'propio', nombre: 'Entre mis cuentas', clase: 'neutro' },
  { id: 'cambio', nombre: 'Cambio de dólares', clase: 'neutro', solo: 'entra' },
  { id: 'empresa', nombre: 'Lo paga la empresa', clase: 'neutro', solo: 'sale' },
];

// Se busca la palabra completa en el nombre del comercio y su rubro, sin acentos. Gana la primera.
const PALABRAS = [
  ['suscripciones', 'netflix|spotify|disney|hbo|youtube|prime video|amazon prime|paramount|meli|icloud|apple|google one|google|chatgpt|openai|claude|anthropic|canva|twitch|crunchyroll|patreon|discord|cursor|crunchyro|subscription|suscripcion'],
  ['mascotas', 'veterinaria|veterinario|pet|pets|petshop|puppis|mascotas?|perros?|gatos?|cachorros?|royal canin'],
  ['salud', 'farmacia|drog|drogueria|farmacity|farmacias|pharmacy|dr ahorro|medic[oa]s?|clinica|hospital|odontolog[oa]|osde|swiss medical|galeno|optica|laboratorio|peluqueria|barberia|estetica|perfumeria|gimnasio|gym|megatlon|sportclub|health|beauty'],
  ['uber', 'uber|cabify|didi|taxi|taxis|remis|remises'],
  ['colectivo', 'sube|movi|colectivos?|omnibus'],
  ['transporte', 'ypf|shell|axion|puma energy|nafta|combustible|estacion de servicio|estacionamiento|parking|peaje|autopistas?|telepase|transport[ae]?|transporte|gas station|fuel'],
  ['comida', 'pedidosya|rappi|restaurante?s?|resto|bar|cafe|cafeteria|pizzeria|pizza|heladeria|helados|grido|freddo|mcdonald s|mcdonalds|burger king|mostaza|burger|hamburgueseria|parrilla|sushi|empanadas|panaderia|confiteria|starbucks|rotiseria|food and beverage|food'],
  ['super', 'super|supermercados?|carrefour|coto|jumbo|disco|vea|changomas|dia online|supermercado dia|autoservicio|almacen|verduleria|fruteria|carniceria|pescaderia|fiambreria|dietetica|granja|chino|kiosco|maxikiosco|kiosko|maxiconsumo|vital|makro|market|minimarket|grocery|groceries'],
  ['alquiler', 'alquiler|inmobiliaria'],
  ['expensas', 'expensas|consorcio'],
  ['luz', 'edenor|edesur|edelap|epec|epe|edea|edes|edet|edemsa|electricidad'],
  ['gas', 'metrogas|naturgy|camuzzi|ecogas|litoral gas|gasnor|gasnea'],
  ['agua', 'aysa|absa|assa|aguas santafesinas|aguas cordobesas'],
  ['internet', 'telecentro|fibertel|flow|personal flow|telecom personal|movistar|claro|tuenti|telecom|directv|internet'],
  ['tgi', 'tgi|tasa general de inmuebles|tasa municipal|abl'],
  ['casa', 'utilities|servicios publicos'],
  ['hogar', 'ferreteria|easy|sodimac|pintureria|muebleria|colchoneria'],
  ['educacion', 'universidad|facultad|colegio|escuela|instituto|curso|cursos|udemy|coursera|coderhouse|platzi|duolingo|libreria|education'],
  ['ocio', 'cine|cinemark|cinepolis|hoyts|teatro|entradas|ticketek|passline|allaccess|ticketmaster|steam|blizzard|riot|riot games|playstation|xbox|nintendo|boliche|hotel|airbnb|booking|despegar|aerolineas|flybondi|jetsmart|entertainment'],
  ['deudas', 'tarjeta de credito|resumen visa|resumen mastercard|prestamo|cuota prestamo|mercado credito|cuotas sin tarjeta'],
  ['impuestos', 'arca|afip|arba|agip|rentas|monotributo|patente|impuestos?|iibb|percepcion|sellos|comision|tax|taxes'],
  ['compras', 'mercado ?libre|vivero|shein|temu|tiendanube|fravega|garbarino|musimundo|zara|indumentaria|ropa|zapateria|calzado|dexter|nike|adidas|bazar|jugueteria|electronica|tienda|clothing|retail'],
].map(([cat, palabras]) => [cat, new RegExp('(^| )(' + palabras + ')( |$)')]);

// Descripciones que no dicen a quién se le pagó.
const GENERICAS = /^(|varios|producto|productos|venta|pago|compra|transferencia|bank transfer|transfer|money transfer|dinero|qr|pago qr|venta presencial|order|cobro|var|pago a comercio|retiro|sin detalle|money out|default item|generic item|\d+ items? adicional(es)?|(cobro|ticket|orden|order) [0-9a-f ]{6,})$/;

// ---------------------------------------------------------------- Datos guardados en el móvil

function leer_(nombre) { return JSON.parse(Movil.leer(nombre) || '[]'); }
function guardar_(nombre, filas) {
  if (!Movil.guardar(nombre, JSON.stringify(filas))) throw new Error('No se pudo guardar. ¿Queda espacio en el móvil?');
}
function props_() { return JSON.parse(Movil.leer('ajustes') || '{}'); }
function prop_(k) { const v = props_()[k]; return v === undefined ? null : v; }
function ponerProp_(k, v) {
  const p = props_();
  if (v === null || v === undefined) delete p[k]; else p[k] = String(v);
  guardar_('ajustes', p);
}
function esEjemplo_() { return prop_('VER_EJEMPLO') === 'si' || (!Movil.hayClave() && prop_('IMPORTADO') !== 'si' && prop_('SIN_MP') !== 'si'); }
function cuenta_() { return esEjemplo_() ? 'ejemplo' : prop_('CUENTA') || SIN_CUENTA; }
// Lo que se carga antes de tener Mercado Pago. Al vincularlo pasa a la cuenta nueva.
const SIN_CUENTA = 'local';

// ---------------------------------------------------------------- Utilidades

function texto_(s) { return String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 160); }
function normal_(s) {
  return texto_(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function numero_(s) {
  if (typeof s === 'number') return s;
  let t = String(s || '').trim();
  if (t.lastIndexOf(',') > t.lastIndexOf('.')) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return isFinite(n) ? n : 0;
}
function redondear_(n) { return Math.round(n * 100) / 100; }
function iso_(f) {
  const d = new Date(f);
  return isNaN(d) ? '' : d.toISOString();
}
// Argentina está siempre en UTC-3.
function dia_(iso) { return new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10); }
function ahora_() { return new Date(); }
function categoria_(id) { return categorias_().filter(c => c.id === id)[0]; }
/** Las de siempre y las que creó la persona: { id, nombre, icono, color }. Se releen al armar la pantalla. */
let propias = null;
function categorias_() {
  if (!propias) propias = JSON.parse(prop_('CATEGORIAS') || '[]').map(c => Object.assign({ clase: 'gasto', propia: true }, c));
  return CATEGORIAS.concat(propias);
}
function guardarPropias_(l) { ponerProp_('CATEGORIAS', JSON.stringify(l.map(c => ({ id: c.id, nombre: c.nombre, icono: c.icono, color: c.color })))); propias = null; }
/** Lo gastado para un límite. "todo" es de cuando la casa y el transporte no estaban separados: sigue valiendo para el grupo entero. */
function paraLimite_(porCat, l) { return redondear_(categorias_().filter(c => c.id === l.categoria || (l.todo && c.grupo === l.categoria)).reduce((s, c) => s + (porCat[c.id] || 0), 0)); }
function pesos_(n) { return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+$)/g, '.'); }

function csv_(texto) {
  const lineas = [];
  let fila = [], campo = '', comillas = false;
  const primera = texto.split('\n', 1)[0];
  const sep = primera.split(';').length > primera.split(',').length ? ';' : ',';
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); lineas.push(fila); fila = []; campo = ''; }
    else if (c !== '\r' && c !== '\ufeff') campo += c;
  }
  if (campo || fila.length) { fila.push(campo); lineas.push(fila); }
  const cab = (lineas.shift() || []).map(c => c.trim());
  return lineas.filter(f => f.length > 1).map(f => {
    const o = {};
    cab.forEach((c, i) => { o[c] = f[i] || ''; });
    return o;
  });
}

// ---------------------------------------------------------------- Mercado Pago

/** El móvil agrega la clave y solo deja pasar las consultas permitidas. */
function pedir_(ruta, cuerpo, claveNueva) {
  return new Promise(listo => Movil.pedir((codigo, texto) => listo({ codigo: codigo, texto: texto }), ruta, cuerpo ? JSON.stringify(cuerpo) : '', claveNueva || ''));
}
async function llamar_(ruta, cuerpo) {
  const r = await pedir_(ruta, cuerpo);
  if (r.codigo === 0) throw new Error(SIN_CONEXION);
  if (r.codigo === 401) throw new Error('Mercado Pago rechazó la clave. Pega una nueva en Ajustes.');
  if (r.codigo >= 300) throw new Error('Mercado Pago respondió con el error ' + r.codigo + ' en ' + ruta.split('?')[0]);
  return r.texto;
}
const SIN_CONEXION = 'Sin conexión. Se vuelve a intentar solo.';

/**
 * Fuentes de datos. Cada una devuelve { pagos: [...], filas: [...] } con lo que manda Mercado Pago.
 * Si Mercado Pago cierra una vía, se cambia o se agrega aquí y el resto de la app sigue igual.
 */
const FUENTES = {
  // Consulta directa de pagos: rápida.
  pagos: async function () {
    // PAGOS_ANIO: ya se leyó el historial completo una vez.
    const desde = prop_('PAGOS_ANIO') && prop_('PAGOS_HASTA');
    const fin = ahora_();
    let ini = desde ? new Date(desde).getTime() - DIAS_REPASO * 864e5 : fin.getTime() - DIAS_HISTORIAL * 864e5;
    const vistos = {};
    for (; ini < fin.getTime(); ini += 30 * 864e5) {
      const tramo = '&begin_date=' + new Date(ini).toISOString() + '&end_date=' + new Date(Math.min(ini + 30 * 864e5, fin.getTime())).toISOString();
      for (const filtro of ['', '&payer.id=' + prop_('CUENTA')]) {
        for (let desdeFila = 0; ; desdeFila += 50) {
          const d = JSON.parse(await llamar_('/v1/payments/search?sort=date_last_updated&criteria=asc&range=date_last_updated' +
            tramo + '&limit=50&offset=' + desdeFila + filtro));
          d.results.forEach(p => { vistos[p.id] = p; });
          if (!d.results.length || desdeFila + 50 >= d.paging.total) break;
        }
      }
    }
    return { pagos: Object.keys(vistos).map(k => vistos[k]), filas: [], alGuardar: () => { ponerProp_('PAGOS_HASTA', fin.toISOString()); ponerProp_('PAGOS_ANIO', 'si'); } };
  },

  // Reporte "Todas las transacciones": más completo, pero tarda unos minutos en generarse.
  // Se pide en una vuelta y se recoge en otra.
  reporte: async function () {
    const base = '/v1/account/settlement_report';
    const nada = { pagos: [], filas: [] };
    const pedido = JSON.parse(prop_('REPORTE_PEDIDO') || 'null');
    if (pedido) {
      // El número de reporte cambia cuando termina, así que se reconoce por sus fechas.
      const lista = [];
      for (let i = 0; i < 1000; i += 50) {
        const d = JSON.parse(await llamar_(base + '/search?limit=50&offset=' + i));
        (d.results || []).forEach(r => lista.push(r));
        if (!d.results || i + 50 >= d.paging.total) break;
      }
      const listo = lista.filter(r => r.file_name && /\.csv$/i.test(r.file_name) &&
        r.begin_date === pedido.desde && r.end_date === pedido.hasta &&
        new Date(r.date_created) >= new Date(new Date(pedido.cuando).getTime() - 60e3))[0];
      if (listo) {
        const texto = await llamar_(base + '/' + encodeURIComponent(listo.file_name));
        if (!/SOURCE_ID/.test(texto.split('\n', 1)[0])) throw new Error('El reporte de Mercado Pago cambió de formato.');
        return { pagos: [], filas: csv_(texto), alGuardar: () => {
          if (!pedido.atras) ponerProp_('REPORTE_HASTA', pedido.hasta);
          if (pedido.atras || !prop_('REPORTE_ATRAS')) ponerProp_('REPORTE_ATRAS', pedido.desde);
          ponerProp_('REPORTE_PEDIDO', null);
        } };
      }
      if (ahora_() - new Date(pedido.cuando) < HORAS_ENTRE_REPORTES * 3600e3) return nada;
    }
    const sinMs = f => new Date(f).toISOString().slice(0, 19) + 'Z';
    const pedir = async (ini, fin, atras) => {
      const r = JSON.parse(await llamar_(base, { begin_date: sinMs(ini), end_date: sinMs(fin) }));
      ponerProp_('REPORTE_PEDIDO', JSON.stringify({ desde: r.begin_date, hasta: r.end_date, cuando: ahora_().toISOString(), atras: atras }));
    };
    const ahora = ahora_().getTime(), ultimo = prop_('REPORTE_CUANDO'), hasta = prop_('REPORTE_HASTA');
    if (!ultimo || ahora - new Date(ultimo) >= HORAS_ENTRE_REPORTES * 3600e3) {
      await pedir(hasta ? new Date(hasta).getTime() - DIAS_REPASO * 864e5 : ahora - DIAS_POR_REPORTE * 864e5, ahora, false);
      ponerProp_('REPORTE_CUANDO', ahora_().toISOString());
    } else if (hasta) {
      // Primero lo reciente; después completa el año hacia atrás, de a tres meses.
      const viejo = prop_('REPORTE_ATRAS') ? new Date(prop_('REPORTE_ATRAS')).getTime() : ahora - DIAS_POR_REPORTE * 864e5;
      const tope = ahora - DIAS_HISTORIAL * 864e5;
      if (viejo > tope + 2 * 864e5) await pedir(Math.max(tope, viejo - DIAS_POR_REPORTE * 864e5), viejo, true);
    }
    return nada;
  },
};

// ---------------------------------------------------------------- De Mercado Pago a "movimiento"

function deApi_(p, yo) {
  const cobra = String(p.collector_id || (p.collector && p.collector.id) || '');
  const paga = String((p.payer && p.payer.id) || p.payer_id || '');
  const entra = cobra === String(yo);
  const punto = p.point_of_interaction || {};
  const negocio = punto.business_info || {};
  const devuelto = numero_(p.transaction_amount_refunded);
  const total = numero_(p.transaction_amount);
  let estado = 'espera';
  if (p.status === 'approved') estado = 'ok';
  if (p.status === 'refunded' || p.status === 'charged_back' || (total > 0 && devuelto >= total)) estado = 'devuelto';
  if (p.status === 'cancelled' || p.status === 'rejected') estado = 'anulado';
  return {
    clave: 'p:' + p.id, fecha: iso_(p.date_approved || p.date_created), tipo: entra ? 'entra' : 'sale',
    monto: redondear_(estado === 'ok' ? total - devuelto : total), moneda: p.currency_id || 'ARS',
    descripcion: texto_(p.description), rubro: texto_(negocio.branch),
    contraparte: entra ? (paga === cobra ? '' : paga) : cobra,
    operacion: entra && p.payment_type_id === 'bank_transfer' ? 'bank_transfer' : entra && paga === cobra && p.operation_type === 'money_transfer' ? 'account_fund' : texto_(p.operation_type),
    estado: estado, fuente: 'pagos', detalle: 'si',
  };
}

/** Según cómo esté configurado, el reporte trae o no el detalle de la venta. Aquí se le quita lo que sobra. */
function detalleReporte_(s) {
  return texto_(texto_(s).replace(/"/g, ' ').replace(/^\s*\+\s*(?=\d+ item)/i, '').replace(/\*/g, ' ').replace(/\s+/g, ' ').trim().replace(/^producto de (?=\S)/i, ''));
}

function deReporte_(f) {
  const tipoFila = (f.TRANSACTION_TYPE || '').toUpperCase();
  const monto = numero_(f.TRANSACTION_AMOUNT);
  const real = numero_(f.REAL_AMOUNT);
  const signo = real || monto;
  const fecha = iso_(f.TRANSACTION_DATE || f.SETTLEMENT_DATE);
  if (!fecha || (!monto && !real)) return [];
  const pago = tipoFila === 'SETTLEMENT';
  const clave = pago && f.SOURCE_ID ? 'p:' + f.SOURCE_ID : ['r', f.SOURCE_ID, tipoFila, monto, fecha].join(':');
  const base = {
    clave: clave, fecha: fecha, tipo: signo < 0 ? 'sale' : 'entra', monto: redondear_(Math.abs(monto || real)), moneda: 'ARS',
    descripcion: '', rubro: '', contraparte: '', operacion: tipoFila.toLowerCase(), estado: 'ok', fuente: 'reporte',
    detalle: pago && f.SOURCE_ID ? 'falta' : 'si',
  };
  if (pago) {
    const medio = f.PAYMENT_METHOD_TYPE, venta = detalleReporte_(f.SALE_DETAIL);
    base.descripcion = venta;
    if (f.POS_ID) base.contraparte = 'caja-' + f.POS_ID;
    if (/mercado ?libre/i.test(f.BUSINESS_UNIT || '')) base.rubro = 'Mercado Libre';
    if (medio === 'bank_transfer') base.operacion = 'bank_transfer';
    else if (/^qr$/i.test(f.SUB_UNIT || '')) base.operacion = 'qr';
    // El rendimiento diario de la cuenta: entra dinero sin medio de pago. No hay más detalle que pedir.
    else if (medio === '' && 'SALE_DETAIL' in f && !venta && base.tipo === 'entra') { base.operacion = 'rendimiento'; base.detalle = 'si'; }
    if (base.tipo === 'entra' && f.PAYER_NAME) base.quien = texto_(f.PAYER_NAME);
  }
  const lista = [base];
  // Lo que Mercado Pago descuenta aparte del pago.
  [['TAXES_AMOUNT', 'Impuestos', 'impuesto'], ['FEE_AMOUNT', 'Comisión de Mercado Pago', 'comision']].forEach(([col, nombre, op]) => {
    const n = numero_(f[col]);
    if (n) lista.push(Object.assign({}, base, { clave: clave + ':' + op, tipo: n < 0 ? 'sale' : 'entra', monto: redondear_(Math.abs(n)), descripcion: nombre, rubro: '', contraparte: '', quien: '', operacion: op, detalle: 'si' }));
  });
  return lista;
}

const DEVOLUCION = /^(refund|chargeback|dispute)/;
/** Fila del reporte que no es un pago con detalle, ni un impuesto o comisión. */
function esFilaSuelta_(m) { return m.clave.indexOf('r:') === 0 && !/^(impuesto|comision)$/.test(m.operacion); }
function idDe_(m) { return m.clave.split(':')[1]; }

/** Une lo nuevo con lo guardado, sin repetir y sin tocar lo que la persona ya eligió. Modifica "guardados". */
function unir_(guardados, nuevos, cuenta) {
  const indice = {};
  guardados.forEach(m => { if (m.cuenta === cuenta) indice[m.clave] = m; });
  nuevos.forEach(n => {
    let m = indice[n.clave];
    if (n.fuente === 'reporte' && DEVOLUCION.test(n.operacion)) {
      // Si conocemos el pago original, basta con volver a pedir su detalle: ahí ya viene lo devuelto.
      const original = indice['p:' + idDe_(n)];
      if (original && original.fuente === 'pagos') { if (original.estado === 'ok') original.detalle = 'falta'; return; }
    }
    // El mismo movimiento puede venir por las dos vías: vale el de la consulta, que trae más datos.
    if (esFilaSuelta_(n) && indice['p:' + idDe_(n)]) return;
    if (m) {
      if (n.fuente === 'reporte') {
        // Un reporte con más columnas completa lo que faltaba, sin pisar lo que dijo la consulta.
        if (m.fuente === 'reporte') m.operacion = n.operacion;
        if (n.detalle === 'si') m.detalle = 'si';
        ['descripcion', 'contraparte', 'rubro', 'quien'].forEach(k => { if (!m[k] && n[k]) m[k] = n[k]; });
        return;
      }
      Object.keys(n).forEach(k => { if (n[k] || !/^(descripcion|contraparte|rubro)$/.test(k)) m[k] = n[k]; });
    } else {
      if (n.estado === 'espera' || n.estado === 'anulado') return;
      m = Object.assign({ cuenta: cuenta, categoria: '', origen: '', nota: '', reparto: null, origenReparto: '' }, n);
      guardados.push(m);
      indice[n.clave] = m;
    }
    if (n.fuente === 'pagos') {
      guardados.forEach(o => { if (o.cuenta === cuenta && esFilaSuelta_(o) && idDe_(o) === idDe_(n)) o.estado = 'anulado'; });
    }
  });
  // Un retiro cancelado no salió nunca: no cuentan ni el retiro ni su cancelación.
  const cancelados = {};
  guardados.forEach(m => { if (m.cuenta === cuenta && /_cancel$/.test(m.operacion)) cancelados[idDe_(m)] = true; });
  guardados.forEach(m => { if (m.cuenta === cuenta && esFilaSuelta_(m) && cancelados[idDe_(m)] && !DEVOLUCION.test(m.operacion)) m.estado = 'anulado'; });
  return guardados;
}

// ---------------------------------------------------------------- Categorizar

/** Con qué se recuerda una respuesta: la cuenta que cobra o, si no, el nombre del comercio. */
function llave_(m) {
  if (m.ajeno || m.divide) return '';
  const nombre = normal_(m.descripcion);
  if (!GENERICAS.test(nombre) && !esTransferencia_(m)) return 'n:' + nombre;
  if (m.contraparte) return 'c:' + m.contraparte;
  return '';
}
/** Para los que no se distinguen entre sí: permite responder todos juntos si la persona lo pide. */
function grupo_(m) {
  if (llave_(m)) return '';
  return /payout|withdraw/.test(m.operacion) ? 'o:bancos' : esTransferencia_(m) ? 'o:transferencias' : 'o:sin nombre';
}
function regla_(m, reglas) { return reglas[m.tipo + '|' + (llave_(m) || grupo_(m))]; }
function esTransferencia_(m) { return /transfer|payout|withdraw/.test(m.operacion); }

/** Devuelve [categoria, origen]. Categoría vacía = hay que preguntar. */
function clasificar_(m, reglas, sueldo) {
  const suya = regla_(m, reglas);
  if (suya) return [suya.categoria, 'regla'];
  if (/^(impuesto|comision)$/.test(m.operacion)) return ['impuestos', 'auto'];
  if (DEVOLUCION.test(m.operacion)) return m.tipo === 'entra' ? ['devoluciones', 'auto'] : ['', ''];
  const t = normal_(m.descripcion + ' ' + m.rubro);
  if (/investment|rendimiento/.test(m.operacion) || /(^| )rendimientos?( |$)/.test(t)) return [m.tipo === 'entra' ? 'rendimientos' : 'propio', 'auto'];
  if (esCambio_(m, sueldo)) return ['cambio', 'auto'];
  if (m.tipo === 'entra') return ['otros_ingresos', 'auto'];
  if (!esTransferencia_(m)) {
    for (const [cat, re] of PALABRAS) if (re.test(t)) return [cat, 'auto'];
    if (m.operacion === 'recurring_payment') return ['suscripciones', 'auto'];
  }
  return ['', ''];
}

function reglas_(cuenta) {
  const r = {};
  leer_('reglas').forEach(x => { if (x.cuenta === cuenta) r[x.llave] = x; });
  return r;
}

function categorizarTodo_(movs, cuenta) {
  unirViejos_(movs, cuenta);
  unirAMano_(movs, cuenta);
  marcarPagos_(movs, cuenta);
  const reglas = reglas_(cuenta), sueldo = ingresos_(cuenta).sueldo, personas = leer_('personas'), mes = dia_(ahora_()).slice(0, 7), divididos = divididos_(movs, cuenta);
  movs.forEach(m => {
    if (m.cuenta !== cuenta || m.detalle === 'falta') return;
    if (m.origen !== 'manual') {
      const r = propuesta_(m, divididos) ? ['', ''] : clasificar_(m, reglas, sueldo);
      m.categoria = r[0];
      m.origen = r[1];
    }
    repartir_(m, regla_(m, reglas), personas, mes);
    if (m.partes) m.partes.forEach(x => actualizarParte_(x.reparto, dia_(m.fecha).slice(0, 7), personas, mes));
  });
}

// ---------------------------------------------------------------- Empezar de cero

/*
 * CERO: por lo anterior a este momento no se pregunta. Los movimientos, los gráficos y las cuentas siguen completos.
 * SALDO_CERO: { persona: { corte, cambio } }, para el saldo. Viaja al otro móvil y vale el último cambio.
 */
function saldosCero_() { return esEjemplo_() ? {} : JSON.parse(prop_('SALDO_CERO') || '{}'); }
function saldoCero_(persona) { return (saldosCero_()[persona] || {}).corte || ''; }
function cero_() { return esEjemplo_() ? '' : prop_('CERO') || ''; }
/** Lo cargado a mano solo tiene día: el momento es cuando se cargó, que está en su clave. */
function momento_(m) {
  if (m.ajeno) return m.momento || '';
  return m.fuente === 'mano' ? new Date(parseInt(m.clave.slice(2, 10), 36)).toISOString() : m.fecha;
}
/** ¿Quedó antes del corte? Si es del mismo día y no se sabe la hora, sí. */
function antesDe_(corte, dia, momento) { return !!corte && (dia < dia_(corte) || (dia === dia_(corte) && momento < corte)); }
function anterior_(m, corte) { return antesDe_(corte, dia_(m.fecha), momento_(m)); }

/** "desde" es la fecha y hora de Argentina, "2026-12-28T21:00". Con deshacer, vuelve atrás lo que se elija. */
function apiEmpezar(d) {
  if (esEjemplo_()) throw new Error('Sal de los datos inventados primero.');
  let corte = '';
  if (!d.deshacer) {
    const t = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(d.desde || '') ? new Date(d.desde.slice(0, 16) + ':00-03:00') : NaN;
    if (isNaN(t) || t > ahora_()) throw new Error('Elige un momento que ya pasó.');
    if (!d.preguntas && !d.saldo) throw new Error('Elige qué vuelve a cero.');
    corte = t.toISOString();
  }
  if (d.preguntas) ponerProp_('CERO', corte || null);
  if (d.saldo) {
    const s = saldosCero_();
    leer_('personas').forEach(p => { if (!d.deshacer || s[p.id]) s[p.id] = { corte: corte, cambio: Math.max(ahora_().getTime(), ((s[p.id] || {}).cambio || 0) + 1) }; });
    ponerProp_('SALDO_CERO', JSON.stringify(s));
  }
  recalcular_();
  return apiEstado(d.mes);
}

// ---------------------------------------------------------------- Un pago por varias cosas

function divididos_(movs, cuenta) { return movs.filter(m => m.cuenta === cuenta && m.partes && m.estado === 'ok'); }
/** Cada parte cuenta como un gasto aparte, con su nombre, su categoría y su reparto. */
function expandir_(movs) {
  return [].concat(...movs.map(m => {
    if (!m.partes) return [m];
    // Si Mercado Pago corrigió el monto, las partes se ajustan en proporción.
    const suma = m.partes.reduce((s, x) => s + x.monto, 0);
    let queda = m.monto;
    return m.partes.map((x, i) => {
      const monto = i === m.partes.length - 1 ? redondear_(queda) : redondear_(x.monto * m.monto / suma);
      queda -= monto;
      return Object.assign({}, m, { clave: m.clave + '#' + i, divide: m.clave, entero: m.monto, partes: null, nota: x.nombre, categoria: x.categoria, monto: monto, reparto: x.reparto, origen: 'manual', origenReparto: 'manual', mano: '' });
    });
  }));
}
/** Un pago parecido a otro que ya se dividió, un mes después: se pregunta con las mismas partes en lugar de clasificarlo solo. */
function propuesta_(m, divididos) {
  if (!divididos.length || m.tipo !== 'sale' || m.estado !== 'ok' || m.partes || m.sinPartir || m.mano || m.fuente === 'mano') return null;
  const mes = dia_(m.fecha).slice(0, 7), lejos = x => Math.abs(x.monto - m.monto);
  if (divididos.some(x => dia_(x.fecha).slice(0, 7) === mes && parecido_(x, m))) return null;
  const x = divididos.filter(o => { const d = dias_(dia_(o.fecha), dia_(m.fecha)); return d > 15 && d < 75 && parecido_(o, m); }).sort((a, b) => lejos(a) - lejos(b))[0];
  if (!x) return null;
  // Lo que cambia suele ser lo último, como las expensas: ahí va la diferencia.
  const previas = x.partes.slice(0, -1).reduce((s, y) => s + y.monto, 0), resto = redondear_(m.monto - previas);
  return x.partes.map((y, i) => ({ nombre: y.nombre, categoria: y.categoria, reparto: eleccion_(y.reparto), monto: resto <= 0 ? redondear_(y.monto * m.monto / x.monto) : i < x.partes.length - 1 ? y.monto : resto }));
}
function parecido_(a, b) { return (llave_(a) || grupo_(a)) === (llave_(b) || grupo_(b)) && b.monto > a.monto * 0.6 && b.monto < a.monto * 1.7; }
/** Al revés de reparto_(): lo que habría elegido la pantalla. */
function eleccion_(r) { return !r ? 'todo' : r.monto !== undefined ? 'monto:' + r.monto + ':' + r.persona : (r.deuda ? 'deuda:' : r.devuelve ? 'devuelve:' : 'persona:') + r.persona; }

/** Divide un pago en partes que suman el total. Sin partes, lo vuelve a juntar. */
function apiPartir(d) {
  const cuenta = cuenta_(), movs = leer_('movimientos'), m = movs.filter(x => x.cuenta === cuenta && x.clave === d.clave)[0];
  if (!m || m.tipo !== 'sale') throw new Error('No encontré ese movimiento.');
  if (!(d.partes || []).length) {
    Object.assign(m, { partes: null, sinPartir: true, categoria: '', origen: '', nota: '', reparto: null, origenReparto: '' });
  } else {
    const personas = leer_('personas'), partes = d.partes.map(x => {
      const c = categoria_(x.categoria), monto = redondear_(numero_(x.monto));
      if (!(monto > 0)) throw new Error('Escribe el monto de cada parte.');
      if (!c || c.clase === 'ingreso') throw new Error('Elige la categoría de cada parte.');
      return { nombre: texto_(x.nombre).slice(0, 60) || c.nombre, categoria: c.id, monto: monto, reparto: reparto_(x.reparto, personas) };
    });
    const falta = redondear_(m.monto - partes.reduce((s, x) => s + x.monto, 0));
    if (partes.length < 2) throw new Error('Hacen falta dos partes o más.');
    if (Math.abs(falta) >= 1) throw new Error(falta > 0 ? 'Faltan ' + pesos_(falta) + ' por repartir.' : 'Te pasaste por ' + pesos_(-falta) + '.');
    partes[partes.length - 1].monto = redondear_(partes[partes.length - 1].monto + falta);
    Object.assign(m, { partes: partes, categoria: partes[0].categoria, origen: 'manual', nota: '', reparto: null, origenReparto: 'manual' });
  }
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
  return apiEstado(d.mes);
}

// ---------------------------------------------------------------- Gastos compartidos

/*
 * personas: { id, nombre, regla: 'ingresos' | 'mitades' | 'fijo', miIngreso, miMoneda, suIngreso, suMoneda, miPorcentaje, categorias, desde, oculta }
 * movimiento.reparto, si se comparte:
 *   { persona, parte }           "parte" es la fracción que paga la dueña de la app
 *   "fija": la fracción viene de la app anterior y no cambia
 *   { persona, monto }           un monto escrito a mano: lo que paga la dueña de la app. Sin persona, el resto lo paga alguien que no está cargado
 *   { persona, devuelve: true }  dinero que entra porque la otra persona devolvió su parte, o que sale para pagarle la propia
 *   { persona, devuelve: true, deuda: true }  un préstamo o una deuda que no se divide: "sale" si me deben, "entra" si debo
 * movimiento.partes: [{ nombre, categoria, monto, reparto }] si un solo pago fue por varias cosas. Se cuentan por separado: ver expandir_().
 * movimiento.pago === 'otro': lo pagó la otra persona. No salió de esta cuenta, pero la parte propia sí cuenta.
 * La fracción queda guardada en cada gasto: si cambian los ingresos, los meses anteriores no se tocan.
 */

function parte_(p) {
  if (p.regla === 'mitades') return 0.5;
  if (p.regla === 'fijo') return p.miPorcentaje / 100;
  // En la misma moneda no hace falta el dólar: la proporción no cambia con su valor.
  const v = monedas_(p)[0] === monedas_(p)[1] ? 1 : cambio_();
  const mio = p.miIngreso * (monedas_(p)[0] === 'USD' ? v : 1), suyo = p.suIngreso * (monedas_(p)[1] === 'USD' ? v : 1);
  return v && mio + suyo > 0 ? mio / (mio + suyo) : 0.5;
}
/** Las versiones viejas no guardaban la moneda. Nadie gana menos de $20.000 por mes: esos montos estaban en dólares. */
function monedas_(p) {
  const de = (monto, moneda) => moneda || (monto > 0 && monto < 20000 ? 'USD' : 'ARS');
  return [de(p.miIngreso, p.miMoneda), de(p.suIngreso, p.suMoneda)];
}
/** Dólar cripto para comparar un ingreso en dólares con otro en pesos. Se busca una vez por mes, así la división no se mueve cada día. */
function cambio_() { return (JSON.parse(prop_('CAMBIO') || 'null') || { valor: 0 }).valor; }
function mezclan_() { return leer_('personas').some(p => !p.oculta && p.regla === 'ingresos' && p.miIngreso > 0 && p.suIngreso > 0 && monedas_(p)[0] !== monedas_(p)[1]); }
async function actualizarCambio_() {
  const mes = dia_(ahora_()).slice(0, 7), previo = JSON.parse(prop_('CAMBIO') || 'null');
  if (esEjemplo_() || !mezclan_() || (previo && previo.mes === mes)) return;
  const valor = await dolar_('');
  if (!valor) return;
  ponerProp_('CAMBIO', JSON.stringify({ mes: mes, valor: valor }));
  recalcular_();
}
/** El sueldo de Ingresos es también el ingreso para dividir: no se escribe dos veces. Vale el de este mes, si se corrigió. */
function miSueldo_() {
  const i = !esEjemplo_() && ingresos_(cuenta_());
  if (!i || !i.sueldo) return 0;
  const este = i.meses[dia_(ahora_()).slice(0, 7)];
  return este && este.propio ? este.monto : i.sueldo.monto;
}
function aplicarSueldo_() {
  const monto = miSueldo_(), personas = leer_('personas'), distintas = personas.filter(p => p.miIngreso !== monto || p.miMoneda !== 'USD');
  if (!monto || !distintas.length) return;
  distintas.forEach(p => { p.miIngreso = monto; p.miMoneda = 'USD'; });
  guardar_('personas', personas);
  recalcular_();
}
function miMonto_(m) {
  if (m.resta) return redondear_(miMonto_(sinResta_(m)) - m.monto);
  if (m.tipo !== 'sale' || !m.reparto) return m.monto;
  if (m.reparto.monto !== undefined) return Math.min(m.reparto.monto, m.monto);
  return m.reparto.parte === undefined ? m.monto : redondear_(m.monto * m.reparto.parte);
}

/** Convierte lo que elige la pantalla ("todo", "persona:ID", "devuelve:ID", "monto:123") en un reparto. */
function reparto_(eleccion, personas) {
  const [tipo, valor, con] = String(eleccion || '').split(':');
  const p = personas.filter(x => x.id === (tipo === 'monto' ? con : valor))[0];
  if (tipo === 'monto') return { persona: p ? p.id : '', monto: Math.max(0, numero_(valor)) };
  if (!p) return null;
  if (tipo === 'deuda') return { persona: p.id, devuelve: true, deuda: true };
  return tipo === 'devuelve' ? { persona: p.id, devuelve: true } : { persona: p.id, parte: parte_(p) };
}

/** Orden: lo elegido a mano, lo recordado para ese comercio y, si no, las categorías que se comparten siempre. */
function repartir_(m, regla, personas, mes) {
  const suMes = dia_(m.fecha).slice(0, 7);
  if (m.origenReparto !== 'manual') {
    if (regla && regla.reparto) {
      const nuevo = reparto_(regla.reparto, personas);
      const igual = nuevo && m.reparto && nuevo.persona === m.reparto.persona && !nuevo.devuelve === !m.reparto.devuelve;
      if (!igual) m.reparto = nuevo;
    } else if (suMes >= mes) {
      const p = m.tipo === 'sale' && personas.filter(x => !x.oculta && x.categorias.indexOf(m.categoria) >= 0 && dia_(m.fecha) >= x.desde)[0];
      m.reparto = p ? { persona: p.id, parte: parte_(p) } : null;
    }
  }
  actualizarParte_(m.reparto, suMes, personas, mes);
}
function actualizarParte_(reparto, suMes, personas, mes) {
  if (suMes < mes || !reparto || reparto.fija || reparto.parte === undefined) return;
  const p = personas.filter(x => x.id === reparto.persona && !x.oculta)[0];
  if (p) reparto.parte = parte_(p);
}

/** Lo compartido del mes con cada persona. */
const pagoOtro_ = m => (m.pago ? m.pago === 'otro' : !!m.ajeno);
function compartido_(movs, personas) {
  return personas.map(p => {
    const suyos = movs.map(sinResta_).filter(m => m.estado === 'ok' && m.moneda === 'ARS' && m.reparto && m.reparto.persona === p.id);
    const gastos = suyos.filter(m => m.tipo === 'sale' && clase_(m) === 'gasto');
    const total = redondear_(gastos.reduce((s, m) => s + m.monto, 0));
    const suyas = gastos.filter(pagoOtro_), pago = redondear_(suyas.reduce((s, m) => s + m.monto, 0));
    const pagos = (tipo, deuda) => redondear_(suyos.filter(m => m.reparto.devuelve && !m.reparto.deuda === !deuda && m.tipo === tipo).reduce((s, m) => s + m.monto, 0));
    const d = { devolvio: pagos('entra'), devolvi: pagos('sale') }, meDebe = pagos('sale', true), leDebo = pagos('entra', true);
    const deSuParte = total - pago - suma_(gastos.filter(m => !pagoOtro_(m)));
    return {
      id: p.id, nombre: p.nombre, total: total, miParte: suma_(gastos), suParte: redondear_(total - suma_(gastos)),
      devolvio: d.devolvio, devolvi: d.devolvi, meDebe: meDebe, leDebo: leDebo,
      // Lo que pagó cada uno. "saldo" positivo: la otra persona me debe.
      pague: redondear_(total - pago), pago: pago, saldo: redondear_(deSuParte - suma_(suyas) - d.devolvio + d.devolvi + meDebe - leDebo),
    };
  }).filter(x => x.total || x.devolvio || x.devolvi || x.meDebe || x.leDebo);
}

function moneda_(m) { return m === 'USD' || m === 'ARS' ? m : undefined; }
function apiPersona(d) {
  const personas = leer_('personas'), nombre = texto_(d.nombre);
  const previa = personas.filter(p => p.id === d.id)[0];
  const unida = previa && unidaCon_(previa.id);
  if (d.quitar) {
    if (unida) throw new Error('Primero separa los móviles.');
    if (previa) previa.oculta = true;
  } else {
    if (!nombre) throw new Error('Escribe un nombre.');
    const p = {
      id: previa ? previa.id : 'p' + ahora_().getTime().toString(36) + Math.random().toString(36).slice(2, 8), nombre: nombre, regla: d.regla,
      miIngreso: miSueldo_() || numero_(d.miIngreso), miMoneda: miSueldo_() ? 'USD' : moneda_(d.miMoneda), suIngreso: unida ? previa.suIngreso : numero_(d.suIngreso), suMoneda: unida ? previa.suMoneda : moneda_(d.suMoneda), miPorcentaje: numero_(d.miPorcentaje),
      categorias: (d.categorias || []).filter(c => categoria_(c) && categoria_(c).clase === 'gasto'),
      desde: previa ? previa.desde : dia_(ahora_()).slice(0, 7) + '-01',
    };
    if (['ingresos', 'mitades', 'fijo'].indexOf(p.regla) < 0) throw new Error('Elige cómo repartir.');
    p.cambio = previa && previa.regla === p.regla && (p.regla !== 'fijo' || previa.miPorcentaje === p.miPorcentaje) ? previa.cambio || 0 : Math.max(ahora_().getTime(), ((previa && previa.cambio) || 0) + 1);
    if (unida && p.regla === 'ingresos' && !p.suIngreso) throw new Error('Falta que ' + p.nombre + ' ponga su ingreso en su móvil.');
    if (p.regla === 'ingresos' && !(p.miIngreso > 0 && p.suIngreso > 0)) throw new Error('Escribe los dos ingresos.');
    if (p.regla === 'fijo' && !(d.miPorcentaje !== '' && p.miPorcentaje >= 0 && p.miPorcentaje <= 100)) throw new Error('Tu porcentaje va de 0 a 100.');
    // Una categoría se comparte siempre con una sola persona.
    personas.forEach(o => { if (o !== previa) o.categorias = o.categorias.filter(c => p.categorias.indexOf(c) < 0); });
    if (previa) personas[personas.indexOf(previa)] = p; else personas.push(p);
  }
  guardar_('personas', personas);
  recalcular_();
  return apiEstado(d.mes);
}

// ---------------------------------------------------------------- Gastos e ingresos cargados a mano

/** "medio" es 'efectivo' u 'otro'. Lo que no es efectivo puede llegar también desde Mercado Pago: ver unirAMano_(). */
function apiMano(d) {
  if (esEjemplo_()) throw new Error('Sal de los datos inventados para cargar los tuyos.');
  const cuenta = cuenta_(), monto = redondear_(numero_(d.monto)), tipo = d.tipo === 'entra' ? 'entra' : 'sale', c = categoria_(d.categoria);
  const otro = tipo === 'sale' && leer_('personas').filter(p => p.id === d.quien && !p.oculta)[0];
  if (!(monto > 0)) throw new Error('Escribe el monto.');
  if (!/^\d{4}-\d\d-\d\d$/.test(d.dia || '') || isNaN(new Date(d.dia)) || d.dia > dia_(ahora_())) throw new Error('Elige una fecha que ya pasó.');
  if (!c) throw new Error('Elige una categoría.');
  const movs = leer_('movimientos');
  let m = movs.filter(x => x.cuenta === cuenta && x.clave === d.clave && x.fuente === 'mano')[0];
  if (d.clave && !m) throw new Error('No encontré ese movimiento.');
  // Con una fecha anterior al corte se guardaría sin que se vea ni cambie el saldo.
  const con = /^(persona|devuelve|deuda):/.test(d.reparto || '') ? d.reparto.split(':')[1] : otro ? otro.id : '', corte = saldoCero_(con);
  if (corte && d.dia < dia_(corte) && !(m && anterior_(m, corte))) throw new Error('El saldo empezó de cero el ' + Number(dia_(corte).slice(8)) + '/' + Number(dia_(corte).slice(5, 7)) + '. Elige esa fecha o una posterior.');
  if (!m) {
    m = { cuenta: cuenta, clave: 'm:' + ahora_().getTime().toString(36) + Math.random().toString(36).slice(2, 10), moneda: 'ARS', rubro: '', contraparte: '', operacion: 'mano', estado: 'ok', fuente: 'mano', detalle: 'si', nota: '', reparto: null };
    movs.push(m);
  }
  Object.assign(m, { fecha: d.dia + 'T15:00:00.000Z', tipo: tipo, monto: monto, descripcion: texto_(d.nombre).slice(0, 60) || c.nombre, pago: otro ? 'otro' : '', medio: d.medio === 'efectivo' ? 'efectivo' : 'otro', categoria: c.id, origen: 'manual', origenReparto: 'manual' });
  if (d.reparto) m.reparto = reparto_(d.reparto, leer_('personas'));
  // Si lo pagó la otra persona y es todo mío, le debo todo.
  if (otro && !m.reparto) m.reparto = { persona: otro.id, monto: monto };
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
  return Object.assign(apiEstado(d.mes), { yaEstaba: !!m.unidoA });
}
/**
 * Anota un pago entre los dos, por más o por menos de lo que se debe, o una deuda que no se divide.
 * No es un gasto ni un ingreso: solo mueve el saldo. "quien" es 'otro' si paga la otra persona o si es quien debe.
 */
function apiPago(d) {
  const p = leer_('personas').filter(x => x.id === d.persona && !x.oculta)[0], otro = d.quien === 'otro';
  if (!p) throw new Error('No encontré a esa persona.');
  const nombre = d.deuda ? texto_(d.nombre) || 'Deuda' : (otro ? 'Pago de ' : 'Pago a ') + p.nombre;
  return apiMano({ clave: d.clave, tipo: !d.deuda === otro ? 'entra' : 'sale', medio: d.medio, monto: d.monto, dia: d.dia, nombre: nombre, categoria: 'propio', reparto: (d.deuda ? 'deuda:' : 'devuelve:') + p.id, mes: d.mes });
}
function apiManoBorrar(d) {
  const cuenta = cuenta_();
  guardar_('movimientos', leer_('movimientos').filter(m => !(m.cuenta === cuenta && m.fuente === 'mano' && m.clave === d.clave)));
  return apiEstado(d.mes);
}

/**
 * Un gasto cargado a mano puede llegar después desde Mercado Pago. Si coinciden tipo y monto, con 3 días de margen,
 * vale el de Mercado Pago con el nombre, la categoría y el reparto que ya había elegido la persona.
 * Una transferencia a una cuenta propia no es ese gasto: el gasto se pagó después, desde el otro banco.
 */
function unirAMano_(movs, cuenta) {
  const mios = movs.filter(m => m.cuenta === cuenta), porClave = {};
  if (!mios.some(m => m.fuente === 'mano')) return;
  mios.forEach(m => { porClave[m.clave] = m; });
  const reglas = reglas_(cuenta), sueldo = ingresos_(cuenta).sueldo;
  const propia = o => (o.origen === 'manual' ? o.categoria : clasificar_(o, reglas, sueldo)[0]) === 'propio' && !(o.reparto && o.reparto.devuelve);
  mios.filter(m => m.fuente === 'mano' && m.pago !== 'otro' && !m.viejo).forEach(m => {
    // El de Mercado Pago cambió de forma (por ejemplo, del reporte a la consulta): se busca de nuevo.
    if (m.unidoA && (!porClave[m.unidoA] || porClave[m.unidoA].estado === 'anulado')) { m.estado = 'ok'; m.unidoA = ''; }
    if (m.unidoA && m.categoria !== 'propio' && propia(porClave[m.unidoA])) {
      const o = porClave[m.unidoA];
      Object.assign(o, { mano: '', nota: o.nota === m.descripcion ? '' : o.nota, reparto: null });
      Object.assign(m, { estado: 'ok', unidoA: '' });
    }
    if (m.estado !== 'ok' || m.medio === 'efectivo') return;
    // Un pago entre los dos o una deuda solo puede ser una transferencia, no una compra del mismo monto.
    const mismoLado = (x, y) => { const corte = y.reparto ? saldoCero_(y.reparto.persona) : ''; return anterior_(x, corte) === anterior_(y, corte); };
    const sirve = o => (m.categoria === 'propio' ? /transfer|fund|payout|withdraw/.test(o.operacion) : !propia(o));
    const lejos = o => Math.abs(new Date(dia_(o.fecha)) - new Date(dia_(m.fecha))) / 864e5;
    const o = mios.filter(x => x.fuente !== 'mano' && x.estado === 'ok' && !x.mano && !x.deViejo && x.tipo === m.tipo && x.moneda === 'ARS' && x.monto === m.monto && sirve(x) && mismoLado(x, m) &&
      !/^(impuesto|comision|rendimiento)$/.test(x.operacion) && (m.distintos || []).indexOf(x.clave) < 0 && lejos(x) <= 3).sort((a, b) => lejos(a) - lejos(b))[0];
    if (!o) return;
    m.estado = 'anulado';
    m.unidoA = o.clave;
    o.mano = m.clave;
    if (o.origen !== 'manual') { o.categoria = m.categoria; o.origen = 'manual'; o.nota = m.descripcion; }
    if (o.origenReparto !== 'manual') { o.reparto = m.reparto; o.origenReparto = 'manual'; }
  });
}
/** La persona avisa que no eran el mismo: vuelven a contar los dos. */
function apiDistintos(d) {
  const cuenta = cuenta_(), movs = leer_('movimientos');
  // Uno mío que tapó lo que anotó la otra persona.
  if (/^a:/.test(d.clave)) {
    const mio = movs.filter(x => x.cuenta === cuenta && x.clave === String(d.anotado).split('#')[0])[0];
    if (!mio) throw new Error('No encontré ese movimiento.');
    mio.distintos = (mio.distintos || []).concat(d.clave);
    guardar_('movimientos', movs);
    return apiEstado(d.mes);
  }
  const o = movs.filter(x => x.cuenta === cuenta && x.clave === d.clave)[0], m = o && movs.filter(x => x.cuenta === cuenta && x.clave === o.mano)[0], filas = o && o.deViejo ? movs.filter(x => x.cuenta === cuenta && x.viejo && x.unidoA === o.clave) : [];
  if (filas.length) {
    filas.forEach(x => { x.distintos = (x.distintos || []).concat(o.clave); x.unidoA = ''; });
    dejarComoEstaba_(o);
    categorizarTodo_(movs, cuenta);
    guardar_('movimientos', movs);
    return apiEstado(d.mes);
  }
  if (!m) throw new Error('No encontré ese movimiento.');
  m.distintos = (m.distintos || []).concat(o.clave);
  m.estado = 'ok';
  m.unidoA = '';
  Object.assign(o, { mano: '', nota: '', categoria: '', origen: '', reparto: null, origenReparto: '' });
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
  return apiEstado(d.mes);
}

// ---------------------------------------------------------------- Datos de la app anterior

/*
 * Dos archivos: los gastos (paid_by, split_snapshot) y los pagos entre los dos (from_user, to_user).
 * Cada fila queda como un movimiento cargado a mano con "viejo". En cada lectura se busca su pareja en Mercado Pago:
 *   con pareja       cuenta el de Mercado Pago con la división de la fila. "deViejo" guarda cómo estaba, para deshacer.
 *   servicio         suma como gasto: se pagó desde otro banco.
 *   de antes         si Mercado Pago no tiene datos de esa fecha, suma como gasto.
 *   el resto         ya está en el historial con otro monto: no suma, solo descuenta la parte de la otra persona ("resta").
 */
const SERVICIOS = ['alquiler', 'expensas', 'luz', 'gas', 'agua', 'internet', 'tgi', 'seguro'];
const DE_ANTES = { rent: 'alquiler', buildingfees: 'expensas', rentinsurance: 'seguro', electricity: 'luz', gas: 'gas', water: 'agua', internet: 'internet', tgi: 'tgi', groceries: 'super', transport: 'transporte', home: 'hogar', health: 'salud', entertainment: 'ocio', services: 'casa' };
// Lo que se escribe a mano para acordarse, que no es el nombre de un comercio.
const PALABRAS_A_MANO = [
  ['mascotas', 'vacuna|veterinari[oa]|perr[oa]s?|gat[oa]s?|mascotas?'], ['uber', 'uber|taxi'], ['salud', 'gimnasio|farmacia|remedios?'], ['personas', 'regalos?'],
  ['comida', 'pizzas?|helados?|ramen|asado|hamburguesas?|almuerzo|cena|merienda|panaderia|cafeteria|postre|nuggets|chipa'],
  ['super', 'super|supermercado|chinos?|coto|leche|quesos?|huevos|papas|papitas|fideos|arroz|atun|jabon|jabones|papel|limpiapisos|galletas|galletitas|manzanas|pollo|kiosko|kiosco|chicles|sprite'],
].map(([cat, palabras]) => [cat, new RegExp('(^| )(' + palabras + ')( |$)')]);
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function categoriaVieja_(f) {
  const fija = DE_ANTES[normal_(f.category).replace(/ /g, '')], t = normal_(f.description);
  if (fija === 'transporte' && /(^| )uber( |$)/.test(t)) return 'uber';
  if (fija) return fija;
  const c = PALABRAS_A_MANO.concat(PALABRAS).filter(([, re]) => re.test(t))[0];
  return c ? c[0] : 'otros';
}
/** "queso 19 septiembre", "coto 24/09": el día verdadero suele estar en la descripción. */
function diaEscrito_(texto, dia) {
  const t = String(texto || '').toLowerCase(), con = /(?:^|\D)(\d{1,2})(?:\s+de)?\s+([a-z]{3,10})/g, anio = Number(dia.slice(0, 4));
  let d, mes, m = /(?:^|\D)(\d{1,2})\/(\d{1,2})(?:\D|$)/.exec(t);
  if (m) { d = Number(m[1]); mes = Number(m[2]); }
  while (!mes && (m = con.exec(t))) { const i = MESES_LARGOS.findIndex(x => x === m[2] || x.slice(0, 3) === m[2] || (m[2] === 'sept' && x === 'septiembre')); if (i >= 0) { d = Number(m[1]); mes = i + 1; } }
  if (!mes || mes > 12 || !d || d > 31) return '';
  const r = a => a + '-' + ('0' + mes).slice(-2) + '-' + ('0' + d).slice(-2);
  return isNaN(Date.parse(r(anio))) ? '' : r(anio) <= dia ? r(anio) : r(anio - 1);
}
const DEUDA_VIEJA = /ajuste (de )?deuda/;

function apiAnterior_(filas, d) {
  if (esEjemplo_()) throw new Error('Sal de los datos inventados primero.');
  const pagos = 'from_user' in filas[0], guardado = JSON.parse(prop_('ANTERIOR') || '{}');
  const nombres = [].concat(...filas.map(f => (pagos ? [f.from_user, f.to_user] : [f.paid_by]))).filter((x, i, l) => x && l.indexOf(x) === i);
  const yo = d.yo || guardado.yo;
  const personas = leer_('personas').filter(p => !p.oculta);
  if (!personas.length) throw new Error('Primero agrega en Compartido a la persona con la que compartes.');
  if (nombres.indexOf(yo) < 0) return Object.assign(apiEstado(d.mes), { quienEres: nombres });
  const otro = nombres.filter(n => n !== yo)[0], unida = prop_('PERSONA_UNIDA');
  const p = personas.filter(x => normal_(x.nombre) === normal_(otro))[0] || personas.filter(x => x.id === unida)[0] || personas[0];
  const cuenta = cuenta_(), movs = leer_('movimientos'), ya = {}, nuevas = [], hoy = dia_(ahora_());
  movs.forEach(m => { if (m.cuenta === cuenta) ya[m.clave] = true; });
  const poner = (f, x) => {
    const t = Date.parse(String(f.created_at).replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')) || Date.parse(f.date + 'T15:00:00Z');
    const clave = 'm:' + t.toString(36).padStart(8, '0') + 'v' + normal_(f.id).replace(/ /g, '').slice(0, 14) + (x.sufijo || ''), monto = redondear_(Number(f.amount_ars));
    if (ya[clave] || !/^\d{4}-\d\d-\d\d$/.test(f.date) || f.date > hoy || !((x.monto || monto) > 0)) return;
    ya[clave] = true;
    nuevas.push(Object.assign({ cuenta: cuenta, clave: clave, moneda: 'ARS', rubro: '', contraparte: '', operacion: 'mano', estado: 'ok', fuente: 'mano', detalle: 'si', nota: '', fecha: f.date + 'T15:00:00.000Z', monto: monto, pago: '', medio: 'otro', origen: 'manual', origenReparto: 'manual' }, x, { viejo: { escrito: diaEscrito_(x.descripcion, f.date), segura: !!DE_ANTES[normal_(f.category).replace(/ /g, '')] }, sufijo: undefined }));
  };
  if (pagos) {
    filas.forEach(f => poner(f, { tipo: f.from_user === yo ? 'sale' : 'entra', categoria: 'propio', descripcion: (f.from_user === yo ? 'Pago a ' : 'Pago de ') + p.nombre, reparto: { persona: p.id, devuelve: true } }));
  } else {
    // Lo que se escribe igual que lo de una categoría clara va a esa: por ejemplo, el nombre de la mascota.
    const veces = {}, suelta = t => normal_(t).split(' ').filter((w, i, l) => w.length > 3 && l.indexOf(w) === i), cat = filas.map(categoriaVieja_);
    filas.forEach((f, i) => { if (cat[i] !== 'otros') suelta(f.description).forEach(w => { veces[w] = veces[w] || { n: 0 }; veces[w].n++; veces[w][cat[i]] = (veces[w][cat[i]] || 0) + 1; }); });
    filas.forEach((f, i) => {
      if (cat[i] !== 'otros') return;
      suelta(f.description).forEach(w => { const v = veces[w]; if (v && v.n >= 3) Object.keys(v).forEach(c => { if (c !== 'n' && v[c] >= v.n * 0.8) cat[i] = c; }); });
    });
    const alquileres = filas.filter((f, i) => cat[i] === 'alquiler' && !/expensas/i.test(f.description)).sort((a, b) => (a.date < b.date ? 1 : -1));
    filas.forEach((f, i) => {
      let split = {};
      try { split = JSON.parse(f.split_snapshot); } catch (e) { /* sin división: es todo de quien pagó */ }
      const mio = f.paid_by === yo, parte = yo in split ? Math.min(1, Math.max(0, Number(split[yo]) || 0)) : mio ? 1 : 0, deuda = DEUDA_VIEJA.test(normal_(f.description));
      if (mio ? deuda && parte === 1 : !parte) return; // no cambia nada
      const base = { tipo: 'sale', categoria: cat[i], descripcion: texto_(f.description).slice(0, 60).replace(/^./, x => x.toUpperCase()) || categoria_(cat[i]).nombre, pago: mio ? '' : 'otro', reparto: mio && parte === 1 ? null : { persona: p.id, parte: parte, fija: true } };
      if (deuda && parte === (mio ? 0 : 1)) return poner(f, Object.assign(base, { tipo: mio ? 'sale' : 'entra', pago: '', categoria: 'propio', reparto: { persona: p.id, devuelve: true, deuda: true } }));
      // Alquiler y expensas en una sola fila: se separan con el último alquiler conocido.
      const previo = /alquiler/i.test(f.description) && /expensas/i.test(f.description) && !SERVICIOS.includes(DE_ANTES[normal_(f.category).replace(/ /g, '')]) && alquileres.filter(a => a.date < f.date && Number(a.amount_ars) < Number(f.amount_ars))[0];
      if (previo) {
        const alq = redondear_(Number(previo.amount_ars));
        poner(f, Object.assign({}, base, { sufijo: 'a', categoria: 'alquiler', descripcion: 'Alquiler', monto: alq }));
        poner(f, Object.assign({}, base, { sufijo: 'b', categoria: 'expensas', descripcion: 'Expensas', monto: redondear_(Number(f.amount_ars) - alq) }));
      } else poner(f, base);
    });
  }
  const todos = movs.concat(nuevas);
  ponerProp_('ANTERIOR', JSON.stringify({ yo: yo }));
  categorizarTodo_(todos, cuenta);
  guardar_('movimientos', todos);
  return Object.assign(apiEstado(d.mes), { importados: nuevas.length, deAntes: pagos ? 'pagos' : 'gastos' });
}

function dejarComoEstaba_(o) { Object.assign(o, o.deViejo); delete o.deViejo; }
/** Qué tan lejos están la fila y el pago de Mercado Pago, o -1 si no pueden ser el mismo. Casi siempre se anotaba el mismo día o después. */
function lejosDe_(m, o) {
  const dia = dia_(o.fecha), d = Math.round((Date.parse(dia_(m.fecha)) - Date.parse(dia)) / 864e5), e = m.viejo.escrito && Math.abs(Date.parse(m.viejo.escrito) - Date.parse(dia)) / 864e5;
  if (m.viejo.escrito) return e <= 3 ? e : -1;
  return d >= -3 && d <= 10 ? (d < 0 ? -2 * d : d) : -1;
}
/** ¿"o" podría ser el pago de esta fila? Sin mirar el monto ni la fecha. */
function sirveViejo_(m, o) {
  if (o.viejo || o.estado !== 'ok' || o.moneda !== 'ARS' || o.mano || o.deViejo || (m.distintos || []).indexOf(o.clave) >= 0 || /^(impuesto|comision|rendimiento)$/.test(o.operacion)) return false;
  if (o.fuente === 'mano') return o.tipo === m.tipo && pagoOtro_(o) === pagoOtro_(m) && !(o.reparto && o.reparto.devuelve) === !(m.reparto && m.reparto.devuelve);
  if (m.pago === 'otro' || o.tipo !== m.tipo) return false;
  if (m.reparto && m.reparto.devuelve) return esTransferencia_(o) || o.operacion === 'account_fund';
  return !(o.reparto && o.reparto.devuelve);
}
function unirViejos_(movs, cuenta) {
  const mios = movs.filter(m => m.cuenta === cuenta), viejos = mios.filter(m => m.viejo), porClave = {};
  if (!viejos.length) return;
  mios.forEach(m => { porClave[m.clave] = m; });
  const reglas = reglas_(cuenta), sueldo = ingresos_(cuenta).sueldo;
  viejos.filter(m => m.unidoA).forEach(m => {
    const o = porClave[m.unidoA], devuelve = m.reparto && m.reparto.devuelve;
    // La persona avisó que era para una cuenta suya: el gasto se pagó después, desde el otro banco.
    const propia = o && !devuelve && !o.partes && o.categoria === 'propio' && !(o.reparto && o.reparto.devuelve);
    if (o && o.estado !== 'anulado' && !propia) return;
    if (propia) { m.viejo.entero = true; m.distintos = (m.distintos || []).concat(o.clave); delete o.deViejo; }
    m.unidoA = '';
  });
  const libres = () => viejos.filter(m => !m.unidoA);
  const juntar = (o, filas) => {
    const m = filas[0];
    filas.forEach(x => { x.unidoA = o.clave; });
    if (o.fuente === 'mano') return; // ya lo había cargado en esta app: queda como lo puso
    o.deViejo = { categoria: o.categoria, origen: o.origen, nota: o.nota, reparto: o.reparto, origenReparto: o.origenReparto, partes: o.partes || null };
    if (o.partes) return;
    const suya = o.origen === 'manual' ? o.categoria : clasificar_(o, reglas, sueldo)[0], util = suya && suya !== 'propio';
    if (filas.length > 1) {
      Object.assign(o, { partes: filas.map(x => ({ nombre: x.descripcion, categoria: x.categoria, monto: x.monto, reparto: x.reparto })), categoria: m.categoria, origen: 'manual', nota: '', reparto: null, origenReparto: 'manual' });
    } else if (m.reparto && m.reparto.devuelve) {
      Object.assign(o, { categoria: 'propio', origen: 'manual', reparto: m.reparto, origenReparto: 'manual' });
    } else {
      if (!(util && (o.origen === 'manual' || !m.viejo.segura || (m.categoria === 'transporte' && /^(uber|colectivo)$/.test(suya))))) { o.categoria = m.categoria; }
      else o.categoria = suya;
      o.origen = 'manual';
      if (!o.nota && GENERICAS.test(normal_(o.descripcion))) o.nota = m.descripcion;
      if (!o.reparto) { o.reparto = m.reparto; o.origenReparto = 'manual'; }
    }
  };
  // Mismo monto. Primero las parejas más cercanas en el tiempo.
  const parejas = [];
  libres().forEach(m => {
    const margen = m.reparto && m.reparto.devuelve ? Math.max(1, m.monto * 0.002) : 1;
    mios.forEach(o => {
      if (Math.abs(o.monto - m.monto) > margen || !sirveViejo_(m, o)) return;
      const d = lejosDe_(m, o);
      if (d >= 0) parejas.push({ m: m, o: o, d: d + Math.abs(o.monto - m.monto) / 10 });
    });
  });
  const tomado = {};
  parejas.sort((a, b) => a.d - b.d).forEach(x => { if (x.m.unidoA || tomado[x.o.clave]) return; tomado[x.o.clave] = true; juntar(x.o, [x.m]); });
  // Una transferencia por dos servicios anotados el mismo día, como alquiler y expensas.
  const servicios = libres().filter(m => m.pago !== 'otro' && SERVICIOS.includes(m.categoria));
  servicios.forEach((a, i) => servicios.slice(i + 1).forEach(b => {
    if (a.unidoA || b.unidoA || a.fecha !== b.fecha) return;
    const o = mios.filter(x => esTransferencia_(x) && x.fuente !== 'mano' && Math.abs(x.monto - a.monto - b.monto) <= 1 && sirveViejo_(a, x) && sirveViejo_(b, x) && lejosDe_(a, x) >= 0).sort((x, y) => lejosDe_(a, x) - lejosDe_(a, y))[0];
    if (o) juntar(o, a.monto >= b.monto ? [a, b] : [b, a]);
  }));
  // Un "gasto" grande de la otra persona que es todo mío y entró como transferencia: me pasó la plata. Lo que pagué con ella ya cuenta.
  libres().filter(m => m.pago === 'otro' && m.reparto.parte === 1 && m.monto >= 50000).forEach(m => {
    const o = mios.filter(x => x.tipo === 'entra' && x.estado === 'ok' && x.moneda === 'ARS' && x.fuente !== 'mano' && !x.mano && !x.deViejo && esTransferencia_(x) && !(x.reparto && x.reparto.devuelve) && (m.distintos || []).indexOf(x.clave) < 0 && x.monto >= m.monto - 1 && x.monto <= m.monto * 1.01 && Math.abs(dias_(dia_(x.fecha), dia_(m.fecha)) - 1) <= 2)[0];
    if (!o) return;
    m.unidoA = o.clave;
    o.deViejo = { categoria: o.categoria, origen: o.origen, nota: o.nota, reparto: o.reparto, origenReparto: o.origenReparto, partes: null };
    Object.assign(o, { categoria: 'propio', origen: 'manual', nota: o.nota || m.descripcion, reparto: { persona: m.reparto.persona, devuelve: true, deuda: true }, origenReparto: 'manual' });
  });
  const primero = desdeCuando_(mios);
  viejos.forEach(m => {
    m.resta = !m.unidoA && !m.viejo.entero && m.pago !== 'otro' && !(m.reparto && m.reparto.devuelve) && !SERVICIOS.includes(m.categoria) && !!primero && dia_(m.fecha) >= primero;
    m.estado = m.unidoA || (m.resta && !m.reparto) ? 'anulado' : 'ok';
  });
}
/** El primer día del que hay datos de Mercado Pago. */
function desdeCuando_(mios) { return mios.filter(m => m.fuente !== 'mano' && m.estado !== 'anulado').map(m => dia_(m.fecha)).sort()[0] || ''; }
function sinResta_(m) { return m.resta ? Object.assign({}, m, { resta: false }) : m; }

/** Lo que falta confirmar: montos parecidos, y qué transferencias fueron a la cuenta con la que se pagan los servicios. */
function anteriorEstado_(movs, reglas) {
  const viejos = movs.filter(m => m.viejo);
  if (!viejos.length || esEjemplo_()) return null;
  const libres = viejos.filter(m => !m.unidoA && m.pago !== 'otro' && !m.viejo.entero && !(m.reparto && m.reparto.devuelve)), pares = [], usados = {};
  const ver = m => ({ clave: m.clave, dia: dia_(m.fecha), monto: m.monto, nombre: nombre_(m, reglas) });
  libres.filter(m => m.reparto || SERVICIOS.includes(m.categoria)).forEach(m => movs.forEach(o => {
    const dif = Math.abs(o.monto - m.monto) / m.monto;
    if (dif > 0.04 || o.fuente === 'mano' || o.partes || !sirveViejo_(m, o)) return;
    const d = lejosDe_(m, o), distinta = o.categoria && m.categoria !== 'otros' && o.categoria !== m.categoria && !/^(otros|propio|super|comida)$/.test(o.categoria);
    if (d >= 0 && d <= 5 && !distinta) pares.push({ m: m, o: o, n: d + dif * 100 });
  }));
  const dudas = [];
  pares.sort((a, b) => a.n - b.n).forEach(x => { if (usados[x.m.clave] || usados[x.o.clave]) return; usados[x.m.clave] = usados[x.o.clave] = true; dudas.push({ fila: ver(x.m), pago: ver(x.o), parece: !SERVICIOS.includes(x.m.categoria) }); });
  // Los servicios que suman como gasto salieron de otra cuenta: la transferencia que la cargó no tiene que sumar también.
  const primero = desdeCuando_(movs), serv = viejos.filter(m => !m.unidoA && m.estado === 'ok' && m.pago !== 'otro' && SERVICIOS.includes(m.categoria) && dia_(m.fecha) >= primero), meses = {};
  serv.forEach(m => { const k = dia_(m.fecha).slice(0, 7); meses[k] = (meses[k] || 0) + m.monto; });
  const total = Object.keys(meses).reduce((s, k) => s + meses[k], 0), medio = total / (Object.keys(meses).length || 1), maximo = Math.max(0, ...Object.keys(meses).map(k => meses[k])), ultimo = serv.map(m => dia_(m.fecha)).sort().pop();
  const bancos = !serv.length ? [] : movs.filter(o => o.tipo === 'sale' && o.estado === 'ok' && /payout|withdraw/.test(o.operacion) && !o.deViejo && !o.mano && !o.partes && !usados[o.clave] && o.categoria !== 'propio' && o.origen !== 'manual' && !(o.reparto && o.reparto.devuelve) && dia_(o.fecha) <= masDias_(ultimo, 15))
    .sort((a, b) => b.monto - a.monto).map(o => Object.assign(ver(o), { parece: o.monto >= medio / 2 && o.monto <= maximo * 1.2 }));
  const sueltos = viejos.filter(m => m.resta && m.reparto && !usados[m.clave]);
  return {
    revisado: !!JSON.parse(prop_('ANTERIOR') || '{}').revisado, total: viejos.length, unidos: viejos.filter(m => m.unidoA).length, sumados: viejos.filter(m => m.estado === 'ok' && !m.resta).length,
    servicios: redondear_(total), dudas: dudas, bancos: bancos, sueltos: sueltos.map(ver),
  };
}

/** Las respuestas de la revisión. iguales: [[fila, pago]], distintas: [[fila, pago]], bancos y sumar: claves. */
function apiRevisar(d) {
  const cuenta = cuenta_(), movs = leer_('movimientos'), porClave = {}, reglas = reglas_(cuenta), sueldo = ingresos_(cuenta).sueldo;
  movs.forEach(m => { if (m.cuenta === cuenta) porClave[m.clave] = m; });
  if (d.deshacer) {
    movs.forEach(o => { if (o.cuenta === cuenta && o.deViejo) dejarComoEstaba_(o); });
    ponerProp_('ANTERIOR', null);
    const quedan = movs.filter(m => !(m.cuenta === cuenta && m.viejo));
    categorizarTodo_(quedan, cuenta);
    guardar_('movimientos', quedan);
    return apiEstado(d.mes);
  }
  (d.distintas || []).forEach(([a, b]) => { const m = porClave[a]; if (m && m.viejo) m.distintos = (m.distintos || []).concat(b); });
  // Dice que es el mismo: la fila toma el monto de Mercado Pago y se une como cualquier otra.
  (d.iguales || []).forEach(([a, b]) => { const m = porClave[a], o = porClave[b]; if (m && o && m.viejo && !m.unidoA && sirveViejo_(m, o)) { m.monto = o.monto; m.viejo.escrito = dia_(o.fecha); } });
  (d.sumar || []).forEach(a => { const m = porClave[a]; if (m && m.viejo) m.viejo.entero = true; });
  (d.bancos || []).forEach(k => {
    const o = porClave[k];
    if (!o || o.deViejo || o.tipo !== 'sale') return;
    o.deViejo = { categoria: o.categoria, origen: o.origen, nota: o.nota, reparto: o.reparto, origenReparto: o.origenReparto, partes: o.partes || null };
    Object.assign(o, { categoria: 'propio', origen: 'manual', reparto: null, origenReparto: 'manual' });
  });
  ponerProp_('ANTERIOR', JSON.stringify(Object.assign(JSON.parse(prop_('ANTERIOR') || '{}'), { revisado: true })));
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
  return apiEstado(d.mes);
}

/** Pasa a la cuenta de Mercado Pago lo que se cargó antes de tenerla. */
function adoptar_(cuenta) {
  ['movimientos', 'reglas', 'limites'].forEach(nombre => {
    const filas = leer_(nombre);
    if (!filas.some(f => f.cuenta === SIN_CUENTA)) return;
    const yaEsta = f => nombre !== 'movimientos' && filas.some(g => g.cuenta === cuenta && (nombre === 'reglas' ? g.llave === f.llave : g.categoria === f.categoria));
    guardar_(nombre, filas.filter(f => f.cuenta !== SIN_CUENTA || !yaEsta(f)).map(f => (f.cuenta === SIN_CUENTA ? Object.assign(f, { cuenta: cuenta }) : f)));
  });
  const todo = JSON.parse(Movil.leer('ingresos') || '{}'), previo = todo[SIN_CUENTA];
  if (previo) {
    const suyo = todo[cuenta] || {};
    todo[cuenta] = { sueldo: suyo.sueldo || previo.sueldo, meses: Object.assign({}, previo.meses, suyo.meses), meta: suyo.meta || previo.meta };
    delete todo[SIN_CUENTA];
    guardar_('ingresos', todo);
  }
  ponerProp_('SIN_MP', null);
}

// ---------------------------------------------------------------- Lectura automática

let lectura = null;

/** Corre sola cada hora y al abrir la app. Nunca hay dos lecturas a la vez. */
function sincronizar() {
  const cuenta = cuenta_();
  if (lectura && lectura.cuenta === cuenta) return lectura.promesa;
  const esta = { cuenta: cuenta };
  esta.promesa = (lectura ? lectura.promesa : Promise.resolve()).then(leerTodo_).then(sincronizarUnion_).finally(() => { if (lectura === esta) lectura = null; });
  lectura = esta;
  return esta.promesa;
}

async function leerTodo_() {
  if (esEjemplo_()) { cargarEjemplo_(); return; }
  separarCategorias_();
  aplicarSueldo_();
  try { await actualizarDolar_(cuenta_()); await actualizarCambio_(); } catch (e) { /* se intenta en la próxima lectura */ }
  if (!Movil.hayClave()) return; // solo hay reportes importados
  // Desde esta versión se aprovechan más datos del reporte: se vuelve a pedir una vez.
  if (prop_('FORMATO') !== '2') {
    LECTURA.filter(k => /^REPORTE/.test(k)).forEach(k => ponerProp_(k, null));
    ponerProp_('FORMATO', '2');
  }
  const cuenta = prop_('CUENTA');
  const errores = [];
  let leidas = 0;
  for (const nombre of Object.keys(FUENTES)) {
    try {
      const d = await FUENTES[nombre]();
      // Si mientras tanto cambió la clave, esto ya no corresponde a la cuenta activa.
      if (cuenta_() !== cuenta) return;
      let nuevos = d.pagos.map(p => deApi_(p, cuenta));
      d.filas.forEach(f => { nuevos = nuevos.concat(deReporte_(f)); });
      if (nuevos.length) incorporar_(nuevos, cuenta);
      if (d.alGuardar) d.alGuardar();
      leidas++;
    } catch (e) {
      errores.push(e.message);
    }
  }
  try { await completarDetalles_(cuenta); } catch (e) { errores.push(e.message); }
  if (cuenta_() !== cuenta) return;
  ponerProp_('ERROR', errores.length ? errores.filter((e, i) => errores.indexOf(e) === i).join(' ') : null);
  if (leidas) ponerProp_('ULTIMA', ahora_().toISOString());
}

function incorporar_(nuevos, cuenta) {
  const movs = leer_('movimientos');
  unir_(movs, nuevos, cuenta);
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
}

/** El reporte no trae el nombre del comercio: se pide pago por pago. */
async function completarDetalles_(cuenta) {
  const faltan = leer_('movimientos').filter(m => m.cuenta === cuenta && m.detalle === 'falta').slice(0, DETALLES_POR_VUELTA);
  if (!faltan.length) return;
  const nuevos = [], sinDetalle = {};
  for (let i = 0; i < faltan.length; i += 5) {
    const grupo = faltan.slice(i, i + 5);
    const respuestas = await Promise.all(grupo.map(m => pedir_('/v1/payments/' + idDe_(m))));
    respuestas.forEach((r, j) => {
      if (r.codigo === 200) nuevos.push(deApi_(JSON.parse(r.texto), cuenta));
      // 403 y 404 no se van a arreglar solos. Con otros errores se reintenta en la próxima vuelta.
      else if (r.codigo === 403 || r.codigo === 404) sinDetalle[grupo[j].clave] = true;
    });
  }
  if (cuenta_() !== cuenta) return;
  const movs = leer_('movimientos');
  movs.forEach(m => { if (m.cuenta === cuenta && sinDetalle[m.clave]) m.detalle = 'no hay'; });
  unir_(movs, nuevos, cuenta);
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
}

// ---------------------------------------------------------------- Resumen, preguntas y consejos

function clase_(m) {
  if (m.estado !== 'ok' || m.moneda !== 'ARS') return 'neutro';
  if (m.reparto && m.reparto.devuelve) return 'neutro';
  if (!m.categoria) return m.tipo === 'sale' ? 'gasto' : 'ingreso';
  if (categoria_(m.categoria).clase === 'neutro') return 'neutro';
  return m.tipo === 'sale' ? 'gasto' : 'ingreso';
}
/** Suma lo que paga la persona al final, no lo que salió de su cuenta. */
function suma_(l) { return redondear_(l.reduce((s, m) => s + miMonto_(m), 0)); }
function mesAnterior_(mes) {
  const [a, m] = mes.split('-').map(Number);
  return m === 1 ? (a - 1) + '-12' : a + '-' + ('0' + (m - 1)).slice(-2);
}
/** Un período es un mes "2026-12", un trimestre "2026-T4", un semestre "2026-S2", un año "2026" o dos fechas "2026-12-01..2026-12-15". "previo" es con qué compararlo. */
function periodo_(id, hoy) {
  let m;
  if ((m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(id || '')) && m[1] <= m[2]) {
    const largo = dias_(m[1], m[2]);
    return { id: id, tipo: 'fechas', desde: m[1], hasta: m[2], previo: { desde: masDias_(m[1], -largo), hasta: masDias_(m[1], -1) } };
  }
  // Partes del año: "2026-T3" es el tercer trimestre y "2026-S1" el primer semestre.
  if ((m = /^(\d{4})-([ST])([1-4])$/.exec(id || '')) && (m[2] === 'T' || m[3] <= 2)) {
    const largo = m[2] === 'T' ? 3 : 6, ini = (m[3] - 1) * largo, mesDe = n => new Date(Date.UTC(Number(m[1]), n, 1)).toISOString().slice(0, 7);
    return { id: id, tipo: m[2] === 'T' ? 'trimestre' : 'semestre', desde: mesDe(ini) + '-01', hasta: finDeMes_(mesDe(ini + largo - 1)), previo: { desde: mesDe(ini - largo) + '-01', hasta: finDeMes_(mesDe(ini - 1)) } };
  }
  if (/^\d{4}$/.test(id || '')) return { id: id, tipo: 'anio', desde: id + '-01-01', hasta: id + '-12-31', previo: { desde: id - 1 + '-01-01', hasta: id - 1 + '-12-31' } };
  const mes = /^\d{4}-\d{2}$/.test(id || '') ? id : hoy.slice(0, 7), antes = mesAnterior_(mes);
  return { id: mes, tipo: 'mes', desde: mes + '-01', hasta: finDeMes_(mes), previo: { desde: antes + '-01', hasta: finDeMes_(antes) } };
}
function masDias_(dia, n) { return new Date(Date.parse(dia) + n * 864e5).toISOString().slice(0, 10); }
function dias_(desde, hasta) { return Math.round((Date.parse(hasta) - Date.parse(desde)) / 864e5) + 1; }
function finDeMes_(mes) { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); }
function entre_(movs, p) { return movs.filter(m => { const d = dia_(m.fecha); return d >= p.desde && d <= p.hasta; }); }

/** Gasto acumulado día por día, y el del período anterior para comparar. */
function acumulado_(movs, p, hoy) {
  const serie = (q, tope) => {
    const porDia = {};
    entre_(movs, q).filter(m => clase_(m) === 'gasto').forEach(m => { const d = dia_(m.fecha); porDia[d] = (porDia[d] || 0) + miMonto_(m); });
    const l = [];
    let total = 0;
    for (let d = q.desde; d <= q.hasta && d <= tope; d = masDias_(d, 1)) { total += porDia[d] || 0; l.push(Math.round(total)); }
    return l;
  };
  return { largo: dias_(p.desde, p.hasta), actual: serie(p, hoy), previo: hayDatos_(movs, p.previo) ? serie(p.previo, hoy) : [] };
}
/** El período anterior solo sirve para comparar si la app tiene datos desde su comienzo. */
function hayDatos_(movs, q) { return movs.some(m => !m.calculado && dia_(m.fecha) <= masDias_(q.desde, 3)); }

function porMes_(movs) {
  const r = {};
  movs.forEach(m => {
    const c = clase_(m), k = dia_(m.fecha).slice(0, 7);
    if (c === 'neutro') return;
    r[k] = r[k] || { mes: k, entra: 0, sale: 0 };
    r[k][c === 'gasto' ? 'sale' : 'entra'] = redondear_(r[k][c === 'gasto' ? 'sale' : 'entra'] + miMonto_(m));
  });
  return Object.keys(r).sort().map(k => r[k]);
}

function conclusiones_(movs, p, hoy, reglas, juntos) {
  const lista = [], suyos = entre_(movs, p), gastos = suyos.filter(m => clase_(m) === 'gasto'), total = suma_(gastos);
  if (!total) return lista;
  const enCurso = hoy >= p.desde && hoy < p.hasta, gastaste = juntos ? 'Gastaron' : 'Gastaste';
  // Si la app empezó a anotar a mitad del período, el promedio cuenta desde ahí.
  const primero = suyos.map(m => dia_(m.fecha)).sort()[0], ini = hayDatos_(movs, p) ? p.desde : primero;
  const pasaron = dias_(p.desde, enCurso ? hoy : p.hasta), vistos = dias_(ini, enCurso ? hoy : p.hasta), largo = dias_(p.desde, p.hasta);
  const corto = d => Number(d.slice(8)) + '/' + Number(d.slice(5, 7));
  const cats = gastosPorCategoria_(gastos), nombre = c => categoria_(c).nombre;

  // Contra el período anterior, hasta la misma altura.
  if (hayDatos_(movs, p.previo)) {
    let hasta = p.previo.hasta;
    if (enCurso) hasta = p.tipo === 'anio' ? p.previo.desde.slice(0, 4) + hoy.slice(4) : masDias_(p.previo.desde, pasaron - 1);
    if (hasta > p.previo.hasta) hasta = p.previo.hasta;
    const previos = entre_(movs, { desde: p.previo.desde, hasta: hasta }).filter(m => clase_(m) === 'gasto'), antes = suma_(previos);
    const cual = { mes: 'que el mes anterior', trimestre: 'que el trimestre anterior', semestre: 'que el semestre anterior', anio: 'que el año anterior', fechas: 'que en los ' + pasaron + ' días previos' }[p.tipo] + (enCurso && p.tipo !== 'fechas' ? ' a esta altura' : '');
    if (antes) {
      const cambio = Math.round((total / antes - 1) * 100);
      lista.push(Math.abs(cambio) < 3 ? { icono: 'igual', titulo: gastaste + ' casi lo mismo', texto: 'Casi lo mismo ' + cual + '.' }
        : { icono: cambio > 0 ? 'sube' : 'baja', titulo: gastaste + ' ' + Math.abs(cambio) + '% ' + (cambio > 0 ? 'más' : 'menos'), texto: pesos_(Math.abs(total - antes)) + ' ' + (cambio > 0 ? 'más' : 'menos') + ' ' + cual + '.' });
      // Qué categoría explica el cambio, si una sola pesa de verdad.
      const catsAntes = gastosPorCategoria_(previos), signo = total > antes ? 1 : -1;
      const difs = Object.keys(Object.assign({}, cats, catsAntes)).filter(c => c !== 'sin').map(c => [c, ((cats[c] || 0) - (catsAntes[c] || 0)) * signo]).sort((a, b) => b[1] - a[1])[0];
      if (Math.abs(cambio) >= 3 && difs && difs[1] >= antes * 0.05) lista.push({ icono: difs[0], titulo: nombre(difs[0]) + (signo > 0 ? ' subió ' : ' bajó ') + pesos_(difs[1]), texto: 'Es lo que más explica el cambio.' });
    }
  }
  const mayor = Object.keys(cats).filter(c => c !== 'sin').sort((a, b) => cats[b] - cats[a])[0];
  if (mayor) lista.push({ icono: mayor, titulo: nombre(mayor) + ' es lo que más pesa', texto: 'Se lleva ' + Math.round(cats[mayor] / total * 100) + ' de cada $100' + (cats.sin > cats[mayor] ? ', sin contar lo que no tiene categoría.' : '.') });
  const caro = gastos.slice().sort((a, b) => miMonto_(b) - miMonto_(a))[0];
  if (gastos.length > 1) lista.push({ icono: caro.categoria || 'sin', titulo: 'El mayor gasto: ' + pesos_(miMonto_(caro)), texto: nombre_(caro, reglas) + ', el ' + corto(dia_(caro.fecha)) + '. Es el ' + Math.round(miMonto_(caro) / total * 100) + '% del total.' });

  // A dónde va el período, o cuánto fue en promedio.
  const meses = porMes_(suyos);
  if (meses.length > 2) {
    const orden = meses.slice().sort((a, b) => b.sale - a.sale), alto = orden[0], bajo = orden.filter(m => m.mes !== hoy.slice(0, 7)).pop(), de = m => MESES[Number(m.mes.slice(5)) - 1];
    lista.push({ icono: 'dia', titulo: 'Promedio por mes: ' + pesos_(total / meses.length), texto: 'El más caro fue ' + de(alto) + ', con ' + pesos_(alto.sale) + (bajo && bajo !== alto ? '. El más barato, ' + de(bajo) + ', con ' + pesos_(bajo.sale) : '') + '.' });
  } else if (enCurso && p.tipo === 'mes' && vistos >= 7 && pasaron < largo) {
    // Los gastos muy grandes, como el alquiler, pasan una vez: no se proyectan.
    const grandes = gastos.filter(m => miMonto_(m) > total * 0.2), resto = total - suma_(grandes);
    lista.push({ icono: 'dia', titulo: 'A este ritmo, ' + (juntos ? 'terminan' : 'terminas') + ' en ' + pesos_(total + resto / vistos * (largo - pasaron)), texto: 'Van ' + pesos_(resto / vistos) + ' por día' + (grandes.length ? ', sin contar los gastos más grandes.' : '.') });
  } else {
    lista.push({ icono: 'dia', titulo: 'Promedio por día: ' + pesos_(total / vistos), texto: 'Sobre ' + vistos + (vistos === 1 ? ' día.' : ' días.') });
  }
  if (juntos) {
    const pagoYo = redondear_(gastos.filter(m => !pagoOtro_(m)).reduce((s, m) => s + m.monto, 0)), parte = Math.round(pagoYo / total * 100);
    if (gastos.length > 2) lista.push({ icono: 'personas', titulo: parte > 55 ? 'Pusiste más plata tú' : parte < 45 ? 'Puso más plata la otra persona' : 'Los dos pusieron parecido', texto: 'Pagaste ' + parte + ' de cada $100. El saldo ya lo tiene en cuenta.' });
  }
  // Dónde se repite: muchos gastos chicos o el mismo lugar una y otra vez.
  const lugares = {};
  gastos.forEach(m => { const k = nombre_(m, reglas); if (!GENERICAS.test(normal_(k)) && !(categoria_(m.categoria) || { nombre: '' }).nombre.startsWith(k)) (lugares[k] = lugares[k] || []).push(m); });
  const lugar = Object.keys(lugares).sort((a, b) => lugares[b].length - lugares[a].length)[0];
  if (lugar && lugares[lugar].length >= 4) lista.push({ icono: lugares[lugar][0].categoria || 'sin', titulo: lugar + ': ' + lugares[lugar].length + ' veces', texto: 'Suma ' + pesos_(suma_(lugares[lugar])) + '.' });
  if (gastos.length >= 20) {
    const chicos = gastos.filter(m => miMonto_(m) < total * 0.01), suman = suma_(chicos);
    if (suman > total * 0.1) lista.push({ icono: 'otros', titulo: chicos.length + ' gastos chicos suman ' + pesos_(suman), texto: 'Son ' + Math.round(suman / total * 100) + ' de cada $100. Cada uno es de menos de ' + pesos_(total * 0.01) + '.' });
  }
  const entro = suma_(suyos.filter(m => clase_(m) === 'ingreso'));
  if (entro > total) lista.push({ icono: 'baja', titulo: 'Te quedó el ' + Math.round((1 - total / entro) * 100) + '% de lo que entró', texto: pesos_(entro - total) + ' de ' + pesos_(entro) + '.' });
  return lista;
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function gastosPorCategoria_(movs) {
  const r = {};
  movs.forEach(m => { if (clase_(m) === 'gasto') { const c = m.categoria || 'sin'; r[c] = redondear_((r[c] || 0) + miMonto_(m)); } });
  // Un descuento de la app anterior puede superar lo que hay en su categoría: el resto se quita de las más grandes.
  Object.keys(r).filter(c => r[c] < 0).forEach(c => {
    let falta = -r[c];
    delete r[c];
    Object.keys(r).filter(k => r[k] > 0).sort((a, b) => r[b] - r[a]).forEach(k => { const x = Math.min(r[k], falta); r[k] = redondear_(r[k] - x); falta = redondear_(falta - x); });
  });
  return r;
}
function nombre_(m, reglas) {
  if (m.divide) return m.nota;
  if (m.ajeno || m.fuente === 'mano') return m.descripcion;
  const k = llave_(m);
  const r = k && reglas[m.tipo + '|' + k];
  if (r && r.nombre) return r.nombre;
  if (m.nota) return m.nota;
  if (!GENERICAS.test(normal_(m.descripcion))) return m.descripcion;
  if (m.quien) return m.quien;
  if (/payout|withdraw/.test(m.operacion)) return 'Transferencia a otro banco';
  if (m.operacion === 'rendimiento') return 'Rendimiento de tu cuenta';
  if (m.operacion === 'qr') return 'Pago con QR';
  if (m.operacion === 'account_fund') return 'Ingreso de dinero';
  if (DEVOLUCION.test(m.operacion)) return 'Devolución';
  if (esTransferencia_(m)) return m.tipo === 'sale' ? 'Transferencia enviada' : 'Transferencia recibida';
  return m.tipo === 'sale' ? 'Pago sin nombre' : 'Cobro';
}

function preguntas_(movs, reglas, divididos) {
  const grupos = {}, parecidos = {};
  movs.forEach(m => {
    if (m.categoria || m.estado !== 'ok' || m.detalle === 'falta' || (m.reparto && m.reparto.devuelve)) return;
    const partes = propuesta_(m, divididos), k = partes ? m.clave : llave_(m) || m.clave;
    const g = grupos[k] = grupos[k] || { clave: m.clave, llave: llave_(m), grupo: grupo_(m), nombre: nombre_(m, reglas), total: 0, veces: 0, fecha: '', tipo: m.tipo, partes: partes, banco: /payout|withdraw/.test(m.operacion) };
    g.total = redondear_(g.total + m.monto);
    g.veces++;
    if (g.grupo) parecidos[m.tipo + g.grupo] = (parecidos[m.tipo + g.grupo] || 0) + 1;
    if (m.fecha > g.fecha) { g.fecha = m.fecha; g.clave = m.clave; }
  });
  return Object.keys(grupos).map(k => Object.assign(grupos[k], { dia: dia_(grupos[k].fecha), parecidos: grupos[k].grupo ? parecidos[grupos[k].tipo + grupos[k].grupo] : 0 })).sort((a, b) => b.total - a.total);
}

function consejos_(movs, limites, hoy, reglas) {
  const lista = [];
  const mes = hoy.slice(0, 7), previo = mesAnterior_(mes), dia = Number(hoy.slice(8));
  const [a, m] = mes.split('-').map(Number);
  const diasMes = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const gastos = movs.filter(x => clase_(x) === 'gasto');
  const este = gastos.filter(x => dia_(x.fecha).slice(0, 7) === mes);
  const antes = gastos.filter(x => dia_(x.fecha).slice(0, 7) === previo);
  const totalEste = suma_(este), porCat = gastosPorCategoria_(este);

  // Límites que puso la persona.
  limites.forEach(l => {
    const va = paraLimite_(porCat, l), nombre = l.todo ? { casa: 'La casa', transporte: 'El transporte' }[l.categoria] : categoria_(l.categoria).nombre;
    if (va > l.monto) lista.push({ peso: 100, titulo: nombre + ': pasaste tu límite', texto: 'Llevas ' + pesos_(va) + ' y tu límite era ' + pesos_(l.monto) + '.' });
    else if (va >= l.monto * 0.8) lista.push({ peso: 90, titulo: nombre + ': queda poco', texto: 'Te quedan ' + pesos_(l.monto - va) + ' hasta fin de mes.' });
  });

  // Posible cobro doble: mismo comercio y monto con menos de 10 minutos de diferencia.
  const recientes = este.filter(x => llave_(x)).sort((x, y) => (x.fecha < y.fecha ? -1 : 1));
  recientes.forEach((x, i) => {
    const y = recientes.slice(i + 1).filter(z => z.monto === x.monto && llave_(z) === llave_(x) && new Date(z.fecha) - new Date(x.fecha) < 10 * 60e3)[0];
    if (y) lista.push({ peso: 95, titulo: '¿Te cobraron dos veces?', texto: nombre_(x, reglas) + ': dos pagos de ' + pesos_(x.monto) + ' casi seguidos el ' + dia_(x.fecha).slice(8) + '/' + dia_(x.fecha).slice(5, 7) + '. Revísalo.' });
  });

  // Sale más de lo que entra.
  const entro = suma_(movs.filter(x => clase_(x) === 'ingreso' && dia_(x.fecha).slice(0, 7) === mes));
  if (entro > 0 && totalEste > entro) lista.push({ peso: 85, titulo: 'Gastaste más de lo que entró', texto: 'La diferencia este mes es de ' + pesos_(totalEste - entro) + '.' });

  // Suscripciones: subas de precio y total.
  const subs = este.filter(x => x.categoria === 'suscripciones');
  subs.forEach(x => {
    const v = antes.filter(y => y.categoria === 'suscripciones' && llave_(y) === llave_(x))[0];
    if (v && x.monto > v.monto * 1.1) lista.push({ peso: 70, titulo: nombre_(x, reglas) + ' subió de precio', texto: 'Pasó de ' + pesos_(v.monto) + ' a ' + pesos_(x.monto) + '. ¿La sigues usando?' });
  });
  if (subs.length >= 2) lista.push({ peso: 50, titulo: 'Tienes ' + subs.length + ' cobros de suscripciones', texto: 'Suman ' + pesos_(suma_(subs)) + ' este mes. Cancela las que no uses.' });

  // Categoría que creció frente a los mismos días del mes pasado, solo si ese mes está completo.
  const primera = movs.filter(x => !x.calculado).map(x => dia_(x.fecha)).sort()[0] || hoy;
  if (dia >= 5 && primera <= previo + '-04') {
    const antesIgual = gastosPorCategoria_(antes.filter(x => Number(dia_(x.fecha).slice(8)) <= dia));
    const minimo = suma_(antes) * 0.03;
    Object.keys(porCat).filter(c => c !== 'sin' && antesIgual[c] && porCat[c] > antesIgual[c] * 1.25 && porCat[c] - antesIgual[c] > minimo)
      .sort((x, y) => (porCat[y] - antesIgual[y]) - (porCat[x] - antesIgual[x])).slice(0, 2)
      .forEach(c => lista.push({ peso: 60, titulo: categoria_(c).nombre + ': gastas más que el mes pasado', texto: pesos_(porCat[c] - antesIgual[c]) + ' más que a esta altura del mes anterior.' }));
  }

  // Muchos gastos pequeños en el mismo lugar.
  const lugares = {};
  este.forEach(x => { const k = llave_(x); if (k && x.categoria !== 'suscripciones') (lugares[k] = lugares[k] || []).push(x); });
  Object.keys(lugares).map(k => lugares[k]).filter(l => l.length >= 4).sort((x, y) => suma_(y) - suma_(x)).slice(0, 1)
    .forEach(l => lista.push({ peso: 40, titulo: l.length + ' pagos en ' + nombre_(l[0], reglas), texto: 'Suman ' + pesos_(suma_(l)) + ' este mes. Con uno menos por semana ahorras unos ' + pesos_(suma_(l) / l.length * 4) + ' al mes.' }));
  return lista.sort((x, y) => y.peso - x.peso).slice(0, 6);
}

/** Medallas del mes. "avance" va de 0 a 1. Solo premian: nunca restan ni retan. */
function logros_(movs, p, hoy, limites) {
  if (p.tipo !== 'mes') return [];
  const suyos = entre_(movs, p).filter(m => m.estado === 'ok' && !m.calculado && m.detalle !== 'falta'), gastos = suyos.filter(m => clase_(m) === 'gasto');
  if (!suyos.length) return [];
  const hasta = hoy < p.hasta ? hoy : p.hasta, conGasto = {};
  gastos.forEach(m => { conGasto[dia_(m.fecha)] = true; });
  const libres = dias_(p.desde, hasta) - Object.keys(conGasto).length;
  const corte = cero_(), listos = suyos.filter(m => m.categoria || anterior_(m, corte)).length, faltan = suyos.length - listos;
  const cats = gastosPorCategoria_(gastos), dentro = limites.filter(l => paraLimite_(cats, l) <= l.monto).length;
  const l = [
    { id: 'orden', titulo: 'Todo en orden', texto: faltan ? 'Te falta' + (faltan === 1 ? ' 1 respuesta' : 'n ' + faltan + ' respuestas') : 'Respondiste todo', avance: listos / suyos.length },
    { id: 'libres', titulo: 'Días sin gastar', texto: libres + ' de 5 este mes', avance: Math.min(1, libres / 5) },
    { id: 'limites', titulo: 'Límites a salvo', texto: limites.length ? dentro + ' de ' + limites.length + ' a salvo' : 'Pon tu primer límite', avance: limites.length ? dentro / limites.length : 0 },
  ];
  if (hayDatos_(movs, p.previo)) {
    const tope = hoy < p.hasta ? masDias_(p.previo.desde, dias_(p.desde, hoy) - 1) : p.previo.hasta;
    const antes = suma_(entre_(movs, { desde: p.previo.desde, hasta: tope < p.previo.hasta ? tope : p.previo.hasta }).filter(m => clase_(m) === 'gasto'));
    const ahora = suma_(gastos);
    if (antes) l.push({ id: 'menos', titulo: 'Menos que antes', texto: ahora <= antes ? 'Gastaste ' + pesos_(antes - ahora) + ' menos' : 'Te pasaste por ' + pesos_(ahora - antes), avance: Math.min(1, antes / ahora) });
  }
  return l;
}

// ---------------------------------------------------------------- Ingresos en dólares y ahorro

/*
 * ingresos: { [cuenta]: { sueldo, meses, meta } }
 *   sueldo: { monto, reembolso, recibido, dia, desde, aPesos }   en dólares; "recibido" es lo que llega después de la comisión
 *   meses:  { "2026-12": { recibido, reembolso, monto, valor, fecha, fija, manual } }   lo de cada mes queda guardado: no cambia después
 *   meta:   { nombre, monto, moneda, inicial, desde }
 * El sueldo de cada mes se suma como un movimiento calculado, que no se guarda con los de Mercado Pago.
 */
function ingresos_(cuenta) { return Object.assign({ sueldo: null, meses: {}, meta: null }, JSON.parse(Movil.leer('ingresos') || '{}')[cuenta]); }
function guardarIngresos_(cuenta, i) {
  const todo = JSON.parse(Movil.leer('ingresos') || '{}');
  todo[cuenta] = i;
  guardar_('ingresos', todo);
}
function diaDeCobro_(mes, dia) { const fin = finDeMes_(mes); return Math.min(dia, Number(fin.slice(8))) === Number(fin.slice(8)) ? fin : mes + '-' + ('0' + dia).slice(-2); }
function mesesEntre_(desde, hasta) {
  const l = [];
  for (let m = hasta; m >= desde && l.length < 14; m = mesAnterior_(m)) l.push(m);
  return l;
}

/** Dólar cripto en pesos, a lo que se vende. "dia" vacío = ahora. Es una consulta pública: no lleva ningún dato de la persona. */
async function dolar_(dia) {
  if (esEjemplo_()) return 1500;
  for (let i = 0; i < (dia ? 4 : 1); i++) {
    const r = await new Promise(listo => Movil.cotizar((codigo, texto) => listo({ codigo: codigo, texto: texto }), dia ? masDias_(dia, -i) : ''));
    if (r.codigo === 0) return 0;
    if (r.codigo === 200) {
      let v = 0;
      try { v = Number(JSON.parse(r.texto).compra); } catch (e) { /* respuesta rara: se prueba con el día anterior */ }
      if (v > 1 && isFinite(v)) return v;
    }
  }
  return 0;
}

/** Una vez por mes, el día de cobro, fija el valor. Antes de ese día usa el de hoy, como previsión. */
async function actualizarDolar_(cuenta) {
  const s = ingresos_(cuenta).sueldo, hoy = dia_(ahora_());
  if (!s) return;
  for (const mes of mesesEntre_(s.desde, hoy.slice(0, 7))) {
    const r = ingresos_(cuenta).meses[mes], cobro = diaDeCobro_(mes, s.dia), llego = cobro <= hoy;
    if (r && (r.fija || (!llego && r.fecha === hoy))) continue;
    const valor = await dolar_(cobro < hoy ? cobro : '');
    if (!valor) continue;
    const i = ingresos_(cuenta);
    // Mientras se consultaba, la persona pudo cambiarlo o quitarlo.
    if (!i.sueldo || (i.meses[mes] && i.meses[mes].fija)) continue;
    const de = i.meses[mes] && i.meses[mes].propio ? i.meses[mes] : i.sueldo;
    i.meses[mes] = { propio: de !== i.sueldo, monto: de.monto, reembolso: de.reembolso, recibido: de.recibido, valor: valor, fecha: llego ? cobro : hoy, fija: llego };
    guardarIngresos_(cuenta, i);
  }
}

function sueldos_(cuenta) {
  const i = ingresos_(cuenta);
  if (!i.sueldo) return [];
  return Object.keys(i.meses).map(mes => {
    const r = i.meses[mes], dia = r.fija && !r.manual ? r.fecha : diaDeCobro_(mes, i.sueldo.dia);
    return {
      cuenta: cuenta, clave: 's:' + mes, fecha: dia + 'T15:00:00.000Z', tipo: 'entra', monto: redondear_((r.recibido - r.reembolso) * r.valor), moneda: 'ARS',
      descripcion: 'Sueldo en dólares', rubro: '', contraparte: '', operacion: 'sueldo', estado: 'ok', fuente: 'calculo', detalle: 'si', categoria: 'sueldo', origen: 'auto', nota: '', reparto: null, calculado: true,
    };
  });
}

/** Dinero que entra a Mercado Pago sin nombre de quién lo manda: si la persona cambia ahí sus dólares, ya está contado en el sueldo. */
function esCambio_(m, sueldo) {
  return !!sueldo && sueldo.aPesos && m.tipo === 'entra' && !m.quien && dia_(m.fecha).slice(0, 7) >= sueldo.desde &&
    (/^(bank_transfer|account_fund)$/.test(m.operacion) || (esTransferencia_(m) && !m.contraparte));
}

function estadoIngresos_(cuenta, movs, delMes, hoy) {
  const i = ingresos_(cuenta), mesHoy = hoy.slice(0, 7);
  const meses = Object.keys(i.meses).sort().map(mes => {
    const r = i.meses[mes];
    return Object.assign({ mes: mes, neto: redondear_(r.recibido - r.reembolso), comision: redondear_(r.monto + r.reembolso - r.recibido), pesos: redondear_((r.recibido - r.reembolso) * r.valor), previsto: !r.fija }, r);
  });
  const entran = delMes.filter(m => m.estado === 'ok' && m.moneda === 'ARS' && m.tipo === 'entra');
  // Un mes sirve para medir el ahorro si la app tiene sus datos desde el comienzo.
  const ahorro = porMes_(movs).filter(m => hayDatos_(movs, { desde: m.mes + '-01' })).map(m => ({ mes: m.mes, entra: m.entra, sale: m.sale, quedo: redondear_(m.entra - m.sale), enCurso: m.mes === mesHoy }));
  const valor = meses.length ? meses[meses.length - 1].valor : 0;
  let meta = null;
  if (i.meta) {
    const enSuMoneda = i.meta.moneda === 'USD' ? n => redondear_(n / valor) : n => n;
    const cerrados = ahorro.filter(a => a.mes >= i.meta.desde && !a.enCurso), va = ahorro.filter(a => a.enCurso)[0];
    const llevas = Math.max(0, i.meta.inicial + (i.meta.moneda === 'USD' && !valor ? 0 : enSuMoneda(cerrados.reduce((s, a) => s + a.quedo, 0))));
    const camino = va && !(i.meta.moneda === 'USD' && !valor) ? enSuMoneda(Math.max(0, va.quedo)) : 0;
    const ultimos = ahorro.filter(a => !a.enCurso).slice(-3), ritmo = ultimos.length && !(i.meta.moneda === 'USD' && !valor) ? enSuMoneda(ultimos.reduce((s, a) => s + a.quedo, 0) / ultimos.length) : 0;
    const falta = Math.max(0, i.meta.monto - llevas);
    meta = Object.assign({ llevas: redondear_(llevas), camino: redondear_(camino), falta: redondear_(falta), faltanMeses: falta && ritmo > 0 ? Math.ceil(falta / ritmo) : 0 }, i.meta);
  }
  return {
    sueldo: i.sueldo, meses: meses, valor: valor, ahorro: ahorro, meta: meta, anteriores: !!i.sueldo && i.sueldo.desde < mesHoy,
    deSueldo: suma_(entran.filter(m => m.calculado)), deOtros: suma_(entran.filter(m => !m.calculado && clase_(m) === 'ingreso')),
    cambiado: suma_(entran.filter(m => m.categoria === 'cambio')),
  };
}

function recategorizar_(cuenta) {
  const movs = leer_('movimientos');
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
}

async function apiSueldo(d) {
  const cuenta = cuenta_(), i = ingresos_(cuenta), hoy = dia_(ahora_()), mes = hoy.slice(0, 7);
  if (d.quitar) {
    i.sueldo = null;
    i.meses = {};
  } else {
    const s = { monto: numero_(d.monto), reembolso: numero_(d.reembolso), recibido: numero_(d.recibido), dia: Math.round(numero_(d.dia)), aPesos: !!d.aPesos };
    if (!(s.monto > 0)) throw new Error('Escribe tu sueldo en dólares.');
    if (s.reembolso < 0) throw new Error('El reintegro no puede ser negativo.');
    if (d.recibido === '') s.recibido = s.monto + s.reembolso;
    if (!(s.recibido > s.reembolso)) throw new Error('Lo que recibes tiene que ser más que el reintegro.');
    if (s.recibido > s.monto + s.reembolso + 0.005) throw new Error('Lo que recibes no puede ser más que tu sueldo y el reintegro juntos.');
    if (!(s.dia >= 1 && s.dia <= 31)) throw new Error('El día de cobro va de 1 a 31.');
    const primero = leer_('movimientos').filter(m => m.cuenta === cuenta).map(m => dia_(m.fecha).slice(0, 7)).sort()[0] || mes;
    s.desde = d.anteriores && primero < mes ? primero : mes;
    // Los meses ya cobrados no cambian. El de ahora sí, salvo que se haya escrito a mano.
    Object.keys(i.meses).forEach(k => { if (k < s.desde || (k === mes && !i.meses[k].manual && !i.meses[k].propio)) delete i.meses[k]; });
    i.sueldo = s;
  }
  guardarIngresos_(cuenta, i);
  aplicarSueldo_();
  if (!d.quitar) await actualizarDolar_(cuenta);
  recategorizar_(cuenta);
  return apiEstado(d.mes);
}

/** Corrige un mes: cuánto llegó de verdad y a cuánto se cambió. */
function apiSueldoMes(d) {
  const cuenta = cuenta_(), i = ingresos_(cuenta), recibido = numero_(d.recibido), valor = numero_(d.valor);
  if (!i.sueldo || !/^\d{4}-\d{2}$/.test(d.cual || '')) throw new Error('No encontré ese mes.');
  const r = i.meses[d.cual] || { monto: i.sueldo.monto, reembolso: i.sueldo.reembolso };
  if (!(recibido > r.reembolso)) throw new Error('Lo que recibes tiene que ser más que el reintegro.');
  const mismoValor = r.valor && (d.valor === '' || valor === r.valor);
  if (!mismoValor && !(valor > 1)) throw new Error('Escribe a cuánto estaba el dólar, en pesos.');
  // Sin comisión, lo que llega es el sueldo de ese mes. Con comisión, el sueldo oficial sigue siendo el mismo.
  const neto = redondear_(recibido - r.reembolso), sinComision = i.sueldo.recibido >= i.sueldo.monto + i.sueldo.reembolso - 0.005;
  // "propio": el monto lo escribió la persona. Si no tocó el dólar, su valor se sigue buscando solo.
  i.meses[d.cual] = Object.assign({}, r, { monto: sinComision ? neto : Math.max(r.monto, neto), recibido: recibido, propio: true },
    mismoValor ? {} : { valor: valor, fecha: dia_(ahora_()), fija: true, manual: true });
  guardarIngresos_(cuenta, i);
  aplicarSueldo_();
  return apiEstado(d.mes);
}

function apiMeta(d) {
  const cuenta = cuenta_(), i = ingresos_(cuenta);
  if (d.quitar) i.meta = null;
  else {
    const m = { nombre: texto_(d.nombre).slice(0, 40), monto: numero_(d.monto), moneda: d.moneda === 'USD' ? 'USD' : 'ARS', inicial: Math.max(0, numero_(d.inicial)), desde: i.meta ? i.meta.desde : dia_(ahora_()).slice(0, 7) };
    if (!m.nombre) throw new Error('Ponle un nombre a tu meta.');
    if (!(m.monto > 0)) throw new Error('Escribe cuánto quieres juntar.');
    i.meta = m;
  }
  guardarIngresos_(cuenta, i);
  return apiEstado(d.mes);
}

// ---------------------------------------------------------------- Lo que usa la pantalla

/** "mes" es cualquier período de periodo_(). */
function apiEstado(mes) {
  propias = null;
  const cuenta = cuenta_(), hoy = dia_(ahora_());
  const periodo = periodo_(mes, hoy);
  const reglas = reglas_(cuenta);
  const enteros = leer_('movimientos').filter(m => m.cuenta === cuenta && m.estado !== 'anulado'), todos = expandir_(enteros), ocultos = anotados_(todos), corte = cero_();
  const deMp = todos.filter(m => !ocultos[m.clave]), movs = deMp.concat(sueldos_(cuenta), ajenos_(deMp, ocultos));
  const limites = leer_('limites').filter(l => l.cuenta === cuenta);
  const personas = leer_('personas');
  const unidos = {};
  leer_('movimientos').forEach(m => { if (m.viejo && m.unidoA) unidos[m.unidoA] = true; });
  const delMes = entre_(movs, periodo), porCategoria = gastosPorCategoria_(delMes);
  return {
    mes: periodo.id, periodo: periodo, hoy: hoy, primerDia: deMp.map(m => dia_(m.fecha)).sort()[0] || hoy, cero: corte && dia_(corte), saldoCero: Object.keys(saldosCero_()).map(k => saldoCero_(k)).sort().map(c => c && dia_(c)).pop() || '',
    meses: movs.map(m => dia_(m.fecha).slice(0, 7)).concat(hoy.slice(0, 7)).filter((x, i, l) => l.indexOf(x) === i).sort(),
    entra: suma_(delMes.filter(m => clase_(m) === 'ingreso')),
    sale: suma_(delMes.filter(m => clase_(m) === 'gasto')),
    saleCuenta: redondear_(delMes.filter(m => clase_(m) === 'gasto' && !pagoOtro_(m) && !m.resta).reduce((s, m) => s + m.monto, 0)),
    porCategoria: porCategoria,
    compartido: compartido_(delMes, personas),
    saldos: compartido_(movs.filter(m => !m.reparto || !anterior_(m, saldoCero_(m.reparto.persona))), personas).reduce((r, x) => Object.assign(r, { [x.id]: x.saldo }), {}),
    juntos: personas.some(p => !p.oculta) || delMes.some(m => m.reparto && m.reparto.persona) ? juntos_(movs, periodo, hoy, reglas) : null,
    union: estadoUnion_(), anterior: anteriorEstado_(leer_('movimientos').filter(m => m.cuenta === cuenta), reglas),
    conclusiones: conclusiones_(movs, periodo, hoy, reglas),
    acumulado: dias_(periodo.desde, periodo.hasta) <= 62 ? acumulado_(movs, periodo, hoy) : null,
    porMes: dias_(periodo.desde, periodo.hasta) > 62 ? porMes_(delMes) : [],
    ingresos: estadoIngresos_(cuenta, movs, delMes, hoy),
    personas: personas.filter(p => !p.oculta).map(p => Object.assign({ parte: parte_(p) }, p, { miMoneda: monedas_(p)[0], suMoneda: monedas_(p)[1] })),
    miSueldo: miSueldo_(), cambio: cambio_(),
    movimientos: delMes.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0)).map(m => ({
      clave: m.clave, dia: dia_(m.fecha), tipo: m.tipo, monto: m.monto, moneda: m.moneda, nombre: nombre_(m, reglas),
      categoria: m.categoria, origen: m.origen, estado: m.estado, leyendo: m.detalle === 'falta', recordable: !!llave_(m), calculado: !!m.calculado, ajeno: !!m.ajeno, pagoOtro: pagoOtro_(m), anotado: m.anotado || '', aMano: m.fuente === 'mano', medio: m.medio || '', resta: !!m.resta, unido: !!m.mano, unidoViejo: !!m.deViejo && unidos[m.clave] === true, divide: m.divide || '', entero: m.entero || 0, eleccion: eleccion_(m.reparto), banco: /payout|withdraw/.test(m.operacion),
      miMonto: miMonto_(m), reparto: m.reparto || null, clase: clase_(m), con: m.reparto ? (personas.filter(p => p.id === m.reparto.persona)[0] || {}).nombre || '' : '',
    })),
    preguntas: preguntas_(movs.filter(m => !anterior_(m, corte)), reglas, divididos_(enteros, cuenta)),
    logros: logros_(movs, periodo, hoy, limites),
    consejos: consejos_(movs, limites, hoy, reglas),
    limites: limites.map(l => ({ categoria: l.categoria, monto: l.monto, todo: !!l.todo, va: paraLimite_(porCategoria, l) })),
    categorias: categorias_(), historia: historia_(movs),
    ajustes: {
      ejemplo: esEjemplo_(), inicio: esEjemplo_() && !Movil.hayClave() && prop_('VER_EJEMPLO') !== 'si', hayClave: Movil.hayClave(), sinMp: !Movil.hayClave() && prop_('IMPORTADO') !== 'si', permisoAvisos: Movil.permisoAvisos(), cuentaPrueba: prop_('CUENTA_PRUEBA') === 'si',
      ultima: prop_('ULTIMA') || '', error: esEjemplo_() ? '' : prop_('ERROR') || '', avisos: prop_('AVISOS') !== 'no', tema: prop_('TEMA') || 'auto',
    },
  };
}

/** El mismo resumen, mirando solo lo que comparten y con el monto entero en lugar de la parte de cada uno. */
function juntos_(movs, periodo, hoy, reglas) {
  const suyos = movs.filter(m => m.reparto && m.reparto.persona && !m.reparto.devuelve && clase_(m) === 'gasto').map(m => Object.assign({}, m, { resta: false, reparto: null, pago: pagoOtro_(m) ? 'otro' : 'yo' }));
  const delMes = entre_(suyos, periodo), largo = dias_(periodo.desde, periodo.hasta) > 62;
  return {
    sale: suma_(delMes), cuantos: delMes.length, porCategoria: gastosPorCategoria_(delMes), conclusiones: conclusiones_(suyos, periodo, hoy, reglas, true),
    acumulado: largo ? null : acumulado_(suyos, periodo, hoy), porMes: largo ? porMes_(delMes) : [],
  };
}

/** Guarda la categoría de un movimiento. Con recordar=true se aplica a los pasados y futuros iguales. */
function apiCategorizar(d) {
  if (!categoria_(d.categoria)) throw new Error('Esa categoría no existe.');
  const cuenta = cuenta_();
  const movs = leer_('movimientos');
  const m = movs.filter(x => x.cuenta === cuenta && x.clave === d.clave)[0];
  if (!m) throw new Error('No encontré ese movimiento.');
  // "todas" responde de una vez los que no se distinguen entre sí. El nombre vale solo para este.
  m.sinPartir = true;
  const todas = !!(d.todas && grupo_(m)), k = llave_(m) || (todas ? grupo_(m) : ''), nombre = texto_(d.nombre);
  // Un monto escrito a mano vale solo para ese gasto.
  const repartoFijo = /^(todo$|persona:|devuelve:)/.test(d.reparto || '');
  if ((d.recordar || todas) && k) {
    const llave = m.tipo + '|' + k;
    const guardadas = leer_('reglas');
    const previa = guardadas.filter(r => r.cuenta === cuenta && r.llave === llave)[0];
    const resto = guardadas.filter(r => r !== previa);
    resto.push({
      cuenta: cuenta, llave: llave, categoria: d.categoria, nombre: todas ? '' : nombre || (previa ? previa.nombre : ''),
      reparto: repartoFijo ? d.reparto : (previa && previa.reparto) || '',
    });
    guardar_('reglas', resto);
    m.origen = '';
    if (todas && nombre) m.nota = nombre;
    if (repartoFijo) m.origenReparto = '';
  } else {
    m.categoria = d.categoria;
    m.origen = 'manual';
    if (nombre) m.nota = nombre;
  }
  if (d.reparto && !(repartoFijo && (d.recordar || todas) && k)) {
    m.reparto = reparto_(d.reparto, leer_('personas'));
    m.origenReparto = 'manual';
  }
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
  return apiEstado(d.mes);
}

/** Crea una categoría, la cambia o la borra. Lo que tenía una borrada pasa a "Otros gastos". */
function apiCategoria(d) {
  const mias = categorias_().filter(c => c.propia), previa = mias.filter(c => c.id === d.id)[0], nombre = texto_(d.nombre).slice(0, 30);
  if (d.id && !previa) throw new Error('No encontré esa categoría.');
  if (d.quitar) {
    cambiarCategoria_(d.id, 'otros');
    guardarPropias_(mias.filter(c => c !== previa));
    recalcular_();
    return apiEstado(d.mes);
  }
  if (!nombre) throw new Error('Escribe un nombre.');
  if (categorias_().some(c => c !== previa && normal_(c.nombre) === normal_(nombre))) throw new Error('Ya existe una con ese nombre.');
  const c = previa || { id: 'c' + ahora_().getTime().toString(36) + Math.random().toString(36).slice(2, 6) };
  Object.assign(c, { nombre: nombre, icono: icono_(d.icono), color: color_(d.color) });
  guardarPropias_(previa ? mias : mias.concat(c));
  return Object.assign(apiEstado(d.mes), { creada: c.id });
}
function icono_(t) { return /^[a-z_]{2,30}$/.test(t || '') ? t : 'category'; }
function color_(t) { return /^(azul|rojo|amar|verde|mora|nara|turq|rosa|lima|gris)$/.test(t || '') ? t : 'azul'; }
/** Pasa todo lo que usa una categoría a otra. */
function cambiarCategoria_(de, a) {
  const cambiar = x => { if (x.categoria === de) x.categoria = a; };
  const movs = leer_('movimientos'), reglas = leer_('reglas'), personas = leer_('personas'), ajenos = leer_('ajenos');
  movs.forEach(m => { cambiar(m); (m.partes || []).forEach(cambiar); });
  reglas.forEach(cambiar);
  ajenos.forEach(cambiar);
  personas.forEach(p => { p.categorias = p.categorias.filter(c => c !== de); });
  guardar_('movimientos', movs);
  guardar_('reglas', reglas);
  guardar_('ajenos', ajenos);
  guardar_('personas', personas);
  guardar_('limites', leer_('limites').filter(l => l.categoria !== de));
}

/** Una vez: lo que la persona había puesto en "Casa y servicios" o "Transporte" pasa a la categoría separada que diga su nombre. */
const SEPARADAS = {
  casa: [['seguro', /(^| )seguro( |$)/], ['alquiler', /(^| )alquiler( |$)/], ['expensas', /(^| )expensas?( |$)/], ['luz', /(^| )(luz|electricidad|epe|edenor|edesur|epec)( |$)/], ['agua', /(^| )(agua|aguas|aysa|assa)( |$)/], ['internet', /(^| )(internet|wifi|celular|telefono|flow|fibertel|movistar|claro|personal)( |$)/], ['tgi', /(^| )(tgi|tasa municipal|abl)( |$)/], ['gas', /(^| )(gas|metrogas|naturgy|camuzzi)( |$)/], ['hogar', /(^| )(hogar|ferreteria|muebles?|easy|sodimac|pintureria)( |$)/]],
  transporte: [['uber', /(^| )(uber|cabify|didi|taxis?|remis|remises)( |$)/], ['colectivo', /(^| )(sube|movi|colectivos?|bondi|omnibus)( |$)/]],
};
function separarCategorias_() {
  if (prop_('SEPARADAS')) return;
  const movs = leer_('movimientos'), reglas = leer_('reglas'), personas = leer_('personas'), porCuenta = {};
  // Un nombre que dice dos cosas, como "alquiler y expensas", queda donde estaba.
  const cual = (de, nombre) => {
    if (!SEPARADAS[de]) return de;
    const l = SEPARADAS[de].filter(s => s[1].test(normal_(nombre)));
    // El seguro de alquiler dice las dos palabras.
    return l.length && (l.length === 1 || l[0][0] === 'seguro') ? l[0][0] : de;
  };
  movs.forEach(m => {
    if (SEPARADAS[m.categoria] && m.origen === 'manual') m.categoria = cual(m.categoria, nombre_(m, porCuenta[m.cuenta] = porCuenta[m.cuenta] || reglas_(m.cuenta)));
    (m.partes || []).forEach(x => { x.categoria = cual(x.categoria, x.nombre); });
  });
  reglas.forEach(r => { r.categoria = cual(r.categoria, r.nombre || (/\|n:/.test(r.llave) ? r.llave.split('|n:')[1] : '')); });
  // Si el grupo se compartía siempre, sus partes también. Un límite sigue valiendo para todo el grupo.
  personas.forEach(p => { p.categorias = CATEGORIAS.filter(c => p.categorias.indexOf(c.id) >= 0 || p.categorias.indexOf(c.grupo) >= 0).map(c => c.id); });
  guardar_('limites', leer_('limites').map(l => (SEPARADAS[l.categoria] ? Object.assign(l, { todo: true }) : l)));
  guardar_('movimientos', movs);
  guardar_('reglas', reglas);
  guardar_('personas', personas);
  ponerProp_('SEPARADAS', 'si');
  recalcular_();
}

/** Cuánto se pagó por mes en cada categoría, con el monto entero aunque se divida: sirve para ver si algo aumentó. */
function historia_(movs) {
  const r = {};
  movs.forEach(m => {
    if (clase_(m) !== 'gasto' || !m.categoria) return;
    const c = r[m.categoria] = r[m.categoria] || {}, mes = dia_(m.fecha).slice(0, 7);
    c[mes] = redondear_((c[mes] || 0) + m.monto);
  });
  Object.keys(r).forEach(c => { r[c] = Object.keys(r[c]).sort().map(mes => ({ mes: mes, monto: r[c][mes] })); });
  return r;
}

function apiLimite(d) {
  if (!categoria_(d.categoria)) throw new Error('Esa categoría no existe.');
  const cuenta = cuenta_(), monto = numero_(d.monto);
  const antes = leer_('limites').filter(x => x.cuenta === cuenta && x.categoria === d.categoria)[0];
  const l = leer_('limites').filter(x => !(x.cuenta === cuenta && x.categoria === d.categoria));
  if (monto > 0) l.push({ cuenta: cuenta, categoria: d.categoria, monto: monto, todo: !!(antes && antes.todo) });
  guardar_('limites', l);
  return apiEstado(d.mes);
}

/** Comprueba la clave antes de guardarla. El móvil la guarda cifrada y no la devuelve. */
async function apiGuardarClave(clave) {
  clave = String(clave || '').trim().replace(/^Bearer\s+/i, '');
  if (/^(APP_USR|TEST)-[0-9a-f]{8}-[0-9a-f]{4}-/i.test(clave)) throw new Error('Esa es la Public Key. Copia la otra: Access Token.');
  if (!/^(APP_USR|TEST)-[\w-]{40,}$/.test(clave)) throw new Error('Eso no parece un Access Token. Empieza con APP_USR- y es largo.');
  const r = await pedir_('/users/me', null, clave);
  if (r.codigo === 0) throw new Error('No hay conexión. Prueba otra vez.');
  if (r.codigo !== 200) throw new Error('Mercado Pago no aceptó esa clave. Cópiala de nuevo completa.');
  const yo = JSON.parse(r.texto);
  if (!await Movil.guardarClave(clave)) throw new Error('El móvil no pudo guardar la clave de forma segura.');
  if (prop_('CUENTA') !== String(yo.id)) LECTURA.forEach(k => ponerProp_(k, null));
  adoptar_(String(yo.id));
  ponerProp_('CUENTA', yo.id);
  ponerProp_('CUENTA_PRUEBA', (yo.tags || []).indexOf('test_user') >= 0 ? 'si' : 'no');
  ponerProp_('VER_EJEMPLO', null);
  ponerProp_('ERROR', null);
  return apiEstado();
}

/**
 * Suma un reporte "Todas las transacciones" que la persona bajó de Mercado Pago. No sale del móvil.
 * Usa las mismas claves que la lectura automática: lo que ya estaba no se repite.
 */
function apiImportar(d) {
  const filas = csv_(String(d.texto || ''));
  if (filas.length && 'amount_ars' in filas[0] && ('paid_by' in filas[0] || 'from_user' in filas[0])) return apiAnterior_(filas, d);
  if (!filas.length || !('SOURCE_ID' in filas[0]) || !('TRANSACTION_AMOUNT' in filas[0])) throw new Error('Ese archivo no sirve. Elige el reporte "Todas las transacciones" en formato CSV.');
  const deNombre = /settlement-report-(\d+)-/.exec(d.nombre || '');
  const cuenta = String(filas[0].USER_ID || (deNombre && deNombre[1]) || prop_('CUENTA') || '');
  if (!cuenta) throw new Error('No pude saber de qué cuenta es ese reporte.');
  const conClave = Movil.hayClave();
  if (conClave && cuenta !== prop_('CUENTA')) throw new Error('Ese reporte es de otra cuenta de Mercado Pago.');
  let nuevos = [];
  filas.forEach(f => { nuevos = nuevos.concat(deReporte_(f)); });
  if (!conClave) nuevos.forEach(n => { n.detalle = 'si'; });
  adoptar_(cuenta);
  const movs = leer_('movimientos'), antes = movs.length;
  unir_(movs, nuevos, cuenta);
  categorizarTodo_(movs, cuenta);
  guardar_('movimientos', movs);
  if (!conClave) { ponerProp_('CUENTA', cuenta); ponerProp_('IMPORTADO', 'si'); }
  ponerProp_('VER_EJEMPLO', null);
  const ultimo = nuevos.map(n => dia_(n.fecha)).sort().pop();
  return Object.assign(apiEstado(ultimo && ultimo.slice(0, 7)), { importados: movs.length - antes });
}
const LECTURA = ['PAGOS_HASTA', 'PAGOS_ANIO', 'REPORTE_ATRAS', 'REPORTE_HASTA', 'REPORTE_PEDIDO', 'REPORTE_CUANDO', 'ULTIMA'];

function apiAjustes(d) {
  if ('ejemplo' in d) ponerProp_('VER_EJEMPLO', d.ejemplo ? 'si' : null);
  if ('avisos' in d) ponerProp_('AVISOS', d.avisos ? null : 'no');
  if (/^(auto|light|dark)$/.test(d.tema || '')) ponerProp_('TEMA', d.tema);
  if (d.sinMp) { ponerProp_('SIN_MP', 'si'); ponerProp_('VER_EJEMPLO', null); }
  if (d.borrarClave) {
    Movil.borrarClave();
    LECTURA.concat('CUENTA', 'IMPORTADO', 'CUENTA_PRUEBA', 'ERROR', 'VER_EJEMPLO').forEach(k => ponerProp_(k, null));
  }
  if (esEjemplo_()) cargarEjemplo_();
  return apiEstado(d.mes);
}

async function apiSincronizar(mes) {
  await sincronizar();
  return apiEstado(mes);
}

// ---------------------------------------------------------------- Avisos en el móvil

/** Se llama después de cada lectura en segundo plano. Cada cosa se avisa una sola vez y nunca de noche. */
function avisar() {
  if (esEjemplo_() || prop_('AVISOS') === 'no') return;
  const local = new Date(ahora_().getTime() - 3 * 3600e3), hora = local.getUTCHours();
  if (hora < 9 || hora >= 22) return;
  const e = apiEstado();
  const unaVez = (k, valor, hacer) => { if (valor && prop_(k) !== valor) { hacer(); ponerProp_(k, valor); } };

  const yaVistas = (prop_('YA_PREGUNTADO') || '').split(' ');
  const pendientes = e.preguntas.map(p => p.clave);
  if (pendientes.some(c => yaVistas.indexOf(c) < 0)) {
    const p = e.preguntas.filter(x => yaVistas.indexOf(x.clave) < 0)[0];
    Movil.avisar('preguntas', e.preguntas.length === 1 ? '¿Qué fue este gasto?' : 'Tienes ' + e.preguntas.length + ' gastos por responder', p.nombre + ': ' + pesos_(p.total));
  }
  ponerProp_('YA_PREGUNTADO', pendientes.join(' '));

  const urgente = e.consejos.filter(c => c.peso >= 90)[0];
  unaVez('CONSEJO_AVISADO', urgente && e.mes + urgente.titulo, () => Movil.avisar('resumen', urgente.titulo, urgente.texto));
  unaVez('ERROR_AVISADO', e.ajustes.error !== SIN_CONEXION && e.ajustes.error, () => Movil.avisar('ajustes', 'No pude leer Mercado Pago', e.ajustes.error));
  if (!e.ajustes.error) ponerProp_('ERROR_AVISADO', null);
  if (local.getUTCDay() === 1) unaVez('RESUMEN_AVISADO', e.hoy, () => Movil.avisar('resumen', 'Tu resumen del mes', 'Entró ' + pesos_(e.entra) + ' y salió ' + pesos_(e.sale) + '.'));
}

/** Punto de entrada de la lectura en segundo plano. */
async function enSegundoPlano() {
  await sincronizar();
  avisar();
}

// ---------------------------------------------------------------- Movimientos de ejemplo (inventados)

/** Tienen la misma forma que los datos de Mercado Pago, así que recorren el mismo camino que los reales. */
function ejemplo_(hoy) {
  const yo = 'ejemplo', pagos = [];
  const [a, m] = hoy.split('-').map(Number);
  let n = 1000;
  const pago = (atras, dia, monto, desc, otro) => {
    const f = new Date(Date.UTC(a, m - 1 - atras, dia, 15, (n * 7) % 60));
    if (dia_(f) > hoy) return;
    const x = Object.assign({ op: 'regular_payment', con: 'tienda-' + normal_(desc) }, otro);
    pagos.push({
      id: n++, status: x.status || 'approved', date_approved: (x.fecha || f).toISOString(), transaction_amount: monto, currency_id: 'ARS',
      description: desc, operation_type: x.op, collector_id: x.entra ? yo : x.con, payer: { id: x.entra ? x.con : yo },
      transaction_amount_refunded: x.devuelto || 0, point_of_interaction: { business_info: { branch: x.rubro || '' } },
    });
  };
  [2, 1, 0].forEach(k => {
    const sube = [1, 1.04, 1.09][2 - k];
    const p = (dia, monto, desc, otro) => pago(k, dia, Math.round(monto * sube), desc, otro);
    p(3, 1450000, 'Transferencia', { op: 'account_fund', entra: true, con: '501' });
    p(2, 385000, 'Transferencia', { op: 'money_transfer', con: '601' });
    [3, 10, 17, 24].forEach((d, i) => p(d, 48200 + i * 3900, 'Carrefour Express'));
    [4, 9, 13, 18, 23, 26].forEach((d, i) => p(d, 7600 + i * 450, 'Cafetería La Esquina', { rubro: 'Food and beverage' }));
    [5, 12, 19].forEach(d => p(d, 9800, 'Transferencia', { op: 'money_transfer', con: '602' }));
    p(6, k ? 7990 : 10490, 'Netflix', { op: 'recurring_payment' });
    p(7, 4299, 'Spotify', { op: 'recurring_payment' });
    p(8, 36500, 'Edesur');
    p(8, 28900, 'Personal Flow');
    [6, 14, 21].forEach(d => p(d, 5200, 'Uber'));
    [11, 25].forEach(d => p(d, k ? 14800 : 23900, 'PedidosYa'));
    p(15, 23400, 'Farmacity');
    p(16, 18700, 'Producto', { con: '603' });
    p(20, 52000, 'Mercado Libre', { devuelto: k === 1 ? 52000 : 0 });
    p(22, 95000, 'Money out', { op: 'payouts', con: '' });
    p(12, 120000, 'Transferencia', { op: 'money_transfer', entra: true, con: '502' });
  });
  return pagos;
}

function cargarEjemplo_() {
  const hoy = dia_(ahora_());
  if (!ingresos_('ejemplo').sueldo && !prop_('EJEMPLO_SUELDO')) {
    ponerProp_('EJEMPLO_SUELDO', 'si');
    const mes = hoy.slice(0, 7), meses = {};
    [[mesAnterior_(mesAnterior_(mes)), 1440], [mesAnterior_(mes), 1470], [mes, 1500]].forEach(x => { meses[x[0]] = { monto: 1000, reembolso: 30, recibido: 1024.85, valor: x[1], fecha: x[0] + '-01', fija: true }; });
    guardarIngresos_('ejemplo', { sueldo: { monto: 1000, reembolso: 30, recibido: 1024.85, dia: 1, desde: mesAnterior_(mesAnterior_(mes)), aPesos: true }, meses: meses, meta: { nombre: 'Viaje al mar', monto: 1500, moneda: 'USD', inicial: 200, desde: mesAnterior_(mesAnterior_(mes)) } });
  }
  if (prop_('EJEMPLO_DIA') === hoy && leer_('movimientos').some(m => m.cuenta === 'ejemplo')) return;
  const movs = leer_('movimientos').filter(m => m.cuenta !== 'ejemplo');
  unir_(movs, ejemplo_(hoy).map(p => deApi_(p, 'ejemplo')), 'ejemplo');
  categorizarTodo_(movs, 'ejemplo');
  guardar_('movimientos', movs);
  ponerProp_('EJEMPLO_DIA', hoy);
}
