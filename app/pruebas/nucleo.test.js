// Ejecutar: node --test pruebas/nucleo.test.js
// Prueba con la cuenta de prueba de Mercado Pago (opcional): MP_TOKEN_PRUEBA=... node --test pruebas/nucleo.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { crearMovilFalso } = require('./movil-falso.js');

const codigo = ['nucleo.js', 'union.js'].map(f => fs.readFileSync(path.join(__dirname, '../web', f), 'utf8')).join('\n');
const TOKEN = 'APP_USR-' + '0'.repeat(50);
const resp = (codigo, cuerpo) => [codigo, cuerpo];

function app(red = () => { throw new Error('sin red'); }, ahora = '2026-12-27T15:00:00Z') {
  const g = crearMovilFalso(red);
  const reloj = { t: ahora };
  const f = new Function('Movil', 'reloj', codigo + `;ahora_ = () => reloj.t ? new Date(reloj.t) : new Date();
    return { sincronizar, enSegundoPlano, avisar, apiEstado, apiCategorizar, apiLimite, apiGuardarClave, apiAjustes, apiSincronizar, apiPersona, apiImportar, apiSueldo, apiSueldoMes, apiMeta, apiMano, apiManoBorrar, apiDistintos, apiPago, apiPartir, apiEmpezar, apiRevisar, apiCategoria, separarCategorias_, guardar_, ponerProp_, aplicarSueldo_, leer_, props_, csv_, numero_, clasificar_ };`);
  return Object.assign(f(g, reloj), { g, reloj });
}
const pago = (id, x = {}) => ({ id, status: 'approved', date_approved: '2026-12-20T15:00:00.000-04:00', transaction_amount: 1000, transaction_amount_refunded: 0, currency_id: 'ARS', description: 'Carrefour', operation_type: 'regular_payment', collector_id: 55, payer: { id: '777' }, ...x });

// Un Mercado Pago de mentira con las respuestas que se vieron en la cuenta de prueba.
function mpFalso(s) {
  s.pedidos = [];
  return p => {
    s.pedidos.push(p);
    const u = new URL('https://mp' + p.ruta), r = u.pathname;
    if (s.rechaza) return resp(401, {});
    if (s.sinRed) return resp(0, '');
    if (r.startsWith('/dolar/')) { (s.dolares = s.dolares || []).push(r.slice(7)); return s.sinDolar ? resp(0, '') : resp(200, { compra: r === '/dolar/' ? 1700 : 1600, venta: 1800 }); }
    if (r === '/users/me') return resp(200, { id: 777, tags: s.prueba ? ['test_user'] : ['normal'] });
    if (r === '/v1/payments/search') {
      if (s.caidaPagos) return resp(500, {});
      const l = s.busqueda || [], o = Number(u.searchParams.get('offset'));
      return resp(200, { results: l.slice(o, o + 50), paging: { total: l.length } });
    }
    if (r.startsWith('/v1/payments/')) { const d = (s.detalles || {})[r.split('/').pop()]; return d ? resp(200, d) : resp(404, {}); }
    if (r === '/v1/account/settlement_report') return resp(202, { begin_date: '2026-09-28T03:00:00Z', end_date: '2026-12-27T02:59:59Z', id: 1 });
    if (r.endsWith('/search')) return resp(200, { paging: { total: 1 }, results: [{ id: 2, begin_date: '2026-09-28T03:00:00Z', end_date: '2026-12-27T02:59:59Z', status: s.csv ? 'enabled' : 'pending', file_name: s.csv ? 'r.csv' : null, date_created: '2026-12-27T15:30:00.000-04:00' }] });
    if (r.endsWith('/r.csv')) return resp(200, s.csv);
    throw new Error('ruta inesperada ' + r);
  };
}
const CAB = 'SOURCE_ID;PAYMENT_METHOD_TYPE;TRANSACTION_TYPE;TRANSACTION_AMOUNT;TRANSACTION_DATE;FEE_AMOUNT;SETTLEMENT_DATE;REAL_AMOUNT;TAXES_AMOUNT;BUSINESS_UNIT;SUB_UNIT;MONEY_RELEASE_DATE';
const fila = (id, tipo, monto, imp = 0) => `${id};account_money;${tipo};${monto};2026-12-21T10:00:00.000-03:00;0;2026-12-21T10:00:00.000-03:00;${monto + imp};${imp};;;`;

test('la primera vez pide la clave; con el ejemplo todo cuadra', async () => {
  const a = app();
  assert.ok(a.apiEstado().ajustes.inicio);
  const e = a.apiAjustes({ ejemplo: true });
  assert.ok(!e.ajustes.inicio && e.sale > 0 && e.entra > 0 && e.preguntas.length && e.consejos.length);
  const total = Object.values(e.porCategoria).reduce((x, y) => x + y, 0);
  assert.equal(Math.round(total), Math.round(e.sale));
});

test('responder una pregunta categoriza los pagos pasados y futuros a la misma cuenta', async () => {
  const s = { busqueda: [pago(1, { operation_type: 'money_transfer', description: 'Transferencia', collector_id: 90 }), pago(2, { operation_type: 'money_transfer', description: 'Transferencia', collector_id: 90 })] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  let e = await a.apiSincronizar();
  assert.equal(e.preguntas.length, 1);
  assert.equal(e.preguntas[0].veces, 2);
  e = a.apiCategorizar({ clave: e.preguntas[0].clave, categoria: 'super', nombre: 'Verdulería', recordar: true });
  assert.equal(e.preguntas.length, 0);
  s.busqueda.push(pago(3, { operation_type: 'money_transfer', description: 'Transferencia', collector_id: 90 }));
  e = await a.apiSincronizar();
  assert.equal(e.porCategoria.super, 3000);
  assert.ok(e.movimientos.every(m => m.nombre === 'Verdulería'));
});

test('una respuesta suelta no afecta a otros pagos y no se pierde en la lectura siguiente', async () => {
  const a = app(mpFalso({ busqueda: [1, 2].map(i => pago(i, { operation_type: 'payouts', description: '', collector_id: null })) }));
  await a.apiGuardarClave(TOKEN);
  let e = await a.apiSincronizar();
  assert.equal(e.preguntas.length, 2);
  a.apiCategorizar({ clave: 'p:1', categoria: 'casa', nombre: 'Alquiler' });
  e = await a.apiSincronizar();
  assert.equal(e.preguntas.length, 1);
  assert.equal(e.movimientos.find(m => m.clave === 'p:1').nombre, 'Alquiler');
});

test('el reporte suma lo que falta, separa impuestos y no repite pagos', async () => {
  const s = { busqueda: [pago(1)], detalles: { 10: pago(10, { description: 'Farmacity', transaction_amount: 500 }) } };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  s.csv = [CAB, fila(1, 'SETTLEMENT', -1000), fila(10, 'SETTLEMENT', -500, -5), fila(20, 'PAYOUTS', -700), fila(30, 'WITHDRAWAL', -99), fila(30, 'WITHDRAWAL_CANCEL', 99)].join('\n');
  a.reloj.t = '2026-12-27T16:00:00Z';
  await a.sincronizar();
  await a.sincronizar();
  const e = a.apiEstado();
  assert.equal(e.sale, 2205);
  assert.equal(e.porCategoria.salud, 500);
  assert.equal(e.porCategoria.impuestos, 5);
  assert.equal(e.preguntas.length, 1);
  // El de los últimos tres meses y, cuando terminó, el anterior para completar el año.
  const pedidos = s.pedidos.filter(p => p.cuerpo).map(p => JSON.parse(p.cuerpo));
  assert.equal(pedidos.length, 2);
  assert.equal(pedidos[1].end_date, '2026-09-28T03:00:00Z');
});

test('las devoluciones no cuentan dos veces', async () => {
  const s = { busqueda: [], detalles: { 10: pago(10, { status: 'refunded', transaction_amount_refunded: 1000 }) } };
  s.csv = [CAB, fila(10, 'SETTLEMENT', -1000), fila(10, 'REFUND', 1000)].join('\n');
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  await a.sincronizar();
  const e = a.apiEstado();
  assert.equal(e.sale, 0);
  assert.equal(e.entra, 0);
});

test('un pago devuelto en parte solo cuenta la diferencia', async () => {
  const a = app(mpFalso({ busqueda: [pago(1, { transaction_amount_refunded: 400 })] }));
  await a.apiGuardarClave(TOKEN);
  assert.equal((await a.apiSincronizar()).sale, 600);
});

test('lee más de una página de pagos', async () => {
  const a = app(mpFalso({ busqueda: Array.from({ length: 120 }, (_, i) => pago(i + 1)) }));
  await a.apiGuardarClave(TOKEN);
  assert.equal((await a.apiSincronizar()).movimientos.length, 120);
});

test('si una vía falla, la otra sigue y no se saltan días', async () => {
  const s = { caidaPagos: true, csv: [CAB, fila(20, 'PAYOUTS', -700)].join('\n') };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar(); await a.sincronizar();
  const e = a.apiEstado();
  assert.equal(e.sale, 700);
  assert.match(e.ajustes.error, /500/);
  assert.equal(a.props_().PAGOS_HASTA, undefined);
});

test('clave: explica la Public Key, no la muestra y avisa cuando deja de servir', async () => {
  const s = {};
  const a = app(mpFalso(s));
  await assert.rejects(a.apiGuardarClave('APP_USR-0a1b2c3d-1111-2222-3333-444455556666'), /Public Key/);
  const e = await a.apiGuardarClave(TOKEN);
  assert.ok(!(JSON.stringify(e) + JSON.stringify(a.g.archivos)).includes(TOKEN));
  assert.ok(!e.ajustes.cuentaPrueba);
  s.rechaza = true;
  assert.match((await a.apiSincronizar()).ajustes.error, /rechazó la clave/);
  a.avisar();
  a.avisar();
  assert.equal(a.g.avisos.length, 1);
});

test('pasar del ejemplo a la cuenta real no mezcla datos', async () => {
  const a = app(mpFalso({ busqueda: [pago(1)] }));
  a.apiAjustes({ ejemplo: true });
  assert.ok(a.apiEstado().movimientos.length > 5);
  await a.apiGuardarClave(TOKEN);
  assert.equal((await a.apiSincronizar()).movimientos.length, 1);
  assert.ok(a.apiAjustes({ ejemplo: true }).movimientos.length > 5);
  assert.equal(a.apiAjustes({ ejemplo: false }).movimientos.length, 1);
});

test('avisa una sola vez por las mismas dudas', async () => {
  const a = app(mpFalso({ busqueda: [pago(1, { operation_type: 'money_transfer', description: '' })] }));
  await a.apiGuardarClave(TOKEN); await a.sincronizar();
  a.avisar(); a.avisar();
  assert.equal(a.g.avisos.length, 1);
  assert.equal(a.g.avisos[0][0], 'preguntas');
});

test('categorías por nombre', async () => {
  const a = app();
  const c = (descripcion, x = {}) => a.clasificar_({ descripcion, rubro: '', operacion: 'regular_payment', tipo: 'sale', contraparte: '1', ...x }, {})[0];
  assert.equal(c('SUBE recarga'), 'colectivo');
  assert.equal(c('Panadería Los Ángeles'), 'comida');
  assert.equal(c('Barbara Gomez'), '');
  assert.equal(c('Juan Pérez', { operacion: 'money_transfer' }), '');
  assert.equal(c('Algo raro', { operacion: 'recurring_payment' }), 'suscripciones');
});

test('límites, números y CSV', async () => {
  const a = app();
  a.apiAjustes({ ejemplo: true });
  const e = a.apiLimite({ categoria: 'super', monto: '1000' });
  assert.match(e.consejos[0].titulo, /límite/);
  assert.equal(a.apiLimite({ categoria: 'super', monto: '' }).limites.length, 0);
  assert.equal(a.numero_('-1.234,50'), -1234.5);
  assert.equal(a.numero_('1234.50'), 1234.5);
  assert.deepEqual(a.csv_('A;B\n"x;""y""";2\n'), [{ A: 'x;"y"', B: '2' }]);
});

const PERSONA = { nombre: 'Alex', regla: 'ingresos', miIngreso: '1000', suIngreso: '3000', miPorcentaje: '', categorias: [] };

test('reparto según ingresos: cuenta mi parte sin perder lo que salió', async () => {
  const a = app(mpFalso({ busqueda: [pago(1), pago(2, { description: 'Farmacity' })] }));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  let e = a.apiPersona(PERSONA);
  assert.equal(e.sale, 2000);
  e = a.apiCategorizar({ clave: 'p:1', categoria: 'super', reparto: 'persona:' + e.personas[0].id });
  assert.equal(e.movimientos.find(m => m.clave === 'p:1').miMonto, 250);
  assert.equal(e.sale, 1250);
  assert.equal(e.saleCuenta, 2000);
  assert.deepEqual([e.compartido[0].miParte, e.compartido[0].suParte], [250, 750]);
  e = a.apiCategorizar({ clave: 'p:1', categoria: 'super', reparto: 'monto:200' });
  assert.equal(e.porCategoria.super, 200);
  await a.sincronizar();
  assert.equal(a.apiEstado().porCategoria.super, 200);
  assert.equal(a.apiCategorizar({ clave: 'p:1', categoria: 'super', reparto: 'todo' }).sale, 2000);
});

test('compartir siempre una categoría o un comercio funciona solo', async () => {
  const s = { busqueda: [pago(1)] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  let e = a.apiPersona({ ...PERSONA, regla: 'mitades', categorias: ['super'] });
  assert.equal(e.sale, 500);
  s.busqueda.push(pago(2), pago(3, { description: 'Farmacity' }));
  e = await a.apiSincronizar();
  assert.equal(e.sale, 2000);
  e = a.apiCategorizar({ clave: 'p:3', categoria: 'salud', recordar: true, reparto: 'persona:' + e.personas[0].id });
  s.busqueda.push(pago(4, { description: 'Farmacity' }));
  assert.equal((await a.apiSincronizar()).sale, 2000);
});

test('cambiar ingresos o quitar a la persona no toca los meses anteriores', async () => {
  const s = { busqueda: [pago(1)] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  const id = a.apiPersona({ ...PERSONA, regla: 'mitades', categorias: ['super'] }).personas[0].id;
  a.reloj.t = '2027-01-15T15:00:00Z';
  s.busqueda.push(pago(2, { date_approved: '2027-01-10T12:00:00Z' }));
  await a.sincronizar();
  a.apiPersona({ ...PERSONA, id, regla: 'fijo', miPorcentaje: '10', categorias: ['super'] });
  assert.equal(a.apiEstado('2026-12').sale, 500);
  assert.equal(a.apiEstado('2027-01').sale, 100);
  a.apiPersona({ id, quitar: true });
  assert.equal(a.apiEstado('2026-12').sale, 500);
});

test('lo que devuelve la otra persona no cuenta como ingreso', async () => {
  const a = app(mpFalso({ busqueda: [pago(1, { operation_type: 'money_transfer', description: '', collector_id: 777, payer: { id: 5 } })] }));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  let e = a.apiPersona(PERSONA);
  assert.equal(e.entra, 1000);
  e = a.apiCategorizar({ clave: 'p:1', categoria: 'otros_ingresos', recordar: true, reparto: 'devuelve:' + e.personas[0].id });
  assert.equal(e.entra, 0);
  assert.equal(e.compartido[0].devolvio, 1000);
});

test('una persona necesita datos válidos', () => {
  const a = app();
  assert.throws(() => a.apiPersona({ ...PERSONA, nombre: ' ' }), /nombre/);
  assert.throws(() => a.apiPersona({ ...PERSONA, suIngreso: '' }), /ingresos/);
  assert.throws(() => a.apiPersona({ ...PERSONA, regla: 'fijo', miPorcentaje: '120' }), /0 a 100/);
});

test('períodos: mes, año y fechas, con comparación solo si hay datos', async () => {
  const dia = (id, d, monto) => pago(id, { date_approved: d + 'T15:00:00Z', transaction_amount: monto });
  const a = app(mpFalso({ busqueda: [dia(1, '2026-11-01', 100), dia(2, '2026-11-20', 200), dia(3, '2026-11-29', 900), dia(4, '2026-12-05', 450)] }));
  await a.apiGuardarClave(TOKEN);
  let e = await a.apiSincronizar();
  assert.equal(e.sale, 450);
  assert.equal(e.conclusiones[0].titulo, 'Gastaste 50% más'); // contra los 300 que iban al 27 de noviembre
  assert.deepEqual([e.acumulado.actual.length, e.acumulado.actual[26], e.acumulado.previo.length], [27, 450, 30]);
  e = a.apiEstado('2026');
  assert.equal(e.sale, 1650);
  assert.deepEqual(e.porMes.map(m => m.sale), [1200, 450]);
  assert.ok(!e.conclusiones.some(c => /año anterior/.test(c.texto)));
  e = a.apiEstado('2026-11-20..2026-12-05');
  assert.equal(e.sale, 1550);
  assert.equal(a.apiEstado('2026-12-05..2026-11-20').mes, '2026-12');
  assert.equal(a.apiEstado('2026-11').conclusiones.some(c => /anterior/.test(c.texto)), false);
});

test('el modo claro u oscuro se recuerda', async () => {
  const a = app();
  a.apiAjustes({ ejemplo: true });
  assert.equal(a.apiEstado().ajustes.tema, 'auto');
  a.apiAjustes({ tema: 'dark' });
  a.apiAjustes({ tema: 'cualquiera' });
  assert.equal(a.apiEstado().ajustes.tema, 'dark');
});

test('sin conexión no molesta con avisos y se recupera sola', async () => {
  const s = { busqueda: [pago(1)] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  s.sinRed = true;
  await a.enSegundoPlano();
  assert.match(a.apiEstado().ajustes.error, /Sin conexión/);
  assert.equal(a.g.avisos.length, 0);
  s.sinRed = false;
  await a.enSegundoPlano();
  assert.equal(a.apiEstado().ajustes.error, '');
  assert.equal(a.apiEstado().sale, 1000);
});

test('no avisa de noche', async () => {
  const a = app(mpFalso({ busqueda: [pago(1, { operation_type: 'payouts' })] }), '2026-12-27T05:00:00Z');
  await a.apiGuardarClave(TOKEN);
  await a.enSegundoPlano();
  assert.equal(a.g.avisos.length, 0);
});

test('cambiar de cuenta durante una lectura no mezcla movimientos', async () => {
  const s = { busqueda: [pago(1)] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  const vieja = a.sincronizar();
  a.apiAjustes({ borrarClave: true });
  a.apiAjustes({ ejemplo: true });
  await vieja;
  assert.ok(a.leer_('movimientos').every(m => m.cuenta === 'ejemplo'));
});

test('cuenta de prueba real de Mercado Pago', { skip: !process.env.MP_TOKEN_PRUEBA }, async () => {
  const red = p => {
    const args = ['-s', '-w', '\n%{http_code}', '-H', '@-', 'https://api.mercadopago.com' + p.ruta];
    if (p.cuerpo) args.push('-H', 'Content-Type: application/json', '-d', p.cuerpo);
    const t = execFileSync('curl', args, { input: 'Authorization: Bearer ' + p.clave }).toString(), i = t.lastIndexOf('\n');
    return resp(Number(t.slice(i + 1)), t.slice(0, i));
  };
  const a = app(red, null);
  assert.ok((await a.apiGuardarClave(process.env.MP_TOKEN_PRUEBA)).ajustes.cuentaPrueba, 'solo se permite una cuenta de prueba');
  await a.sincronizar();
  assert.equal(a.apiEstado().ajustes.error, '');
  assert.ok(a.props_().REPORTE_PEDIDO);
  if (process.env.ESPERAR) {
    execFileSync('sleep', [process.env.ESPERAR]);
    await a.sincronizar();
    assert.equal(a.apiEstado().ajustes.error, '');
    assert.ok(a.props_().REPORTE_HASTA, 'el reporte todavía no estaba listo');
  }
});

// Reporte bajado de la web de Mercado Pago, con más columnas que el que pide la app. Datos inventados.
const CABW = 'SOURCE_ID;USER_ID;PAYMENT_METHOD_TYPE;TRANSACTION_TYPE;TRANSACTION_AMOUNT;TRANSACTION_DATE;FEE_AMOUNT;REAL_AMOUNT;TAXES_AMOUNT;METADATA;POS_ID;PAYER_NAME;BUSINESS_UNIT;SUB_UNIT;SALE_DETAIL';
const web = (id, monto, x = {}) => [id, x.cuenta || 777, 'medio' in x ? x.medio : 'available_money', x.tipo || 'SETTLEMENT', monto, `2026-12-${x.dia || 21}T10:00:00.000-04:00`, x.fee || 0, monto + (x.imp || 0) + (x.fee || 0), x.imp || 0, '"[{}]"', x.pos || '', x.quien || '', x.unidad || '', x.sub || '', x.venta ? `"""${x.venta}"""` : ''].join(';');
const REPORTE = [CABW,
  web(1, -7000, { venta: 'Varios' }), web(2, -8000, { venta: 'Varios' }), web(3, -5000, { venta: 'default item', sub: 'QR', pos: 9 }), web(4, -5500, { venta: 'default item', sub: 'QR', pos: 9 }),
  web(5, -9000, { venta: 'Producto de Carnicería Sur', sub: 'QR', pos: 8 }), web(6, -4000, { venta: 'Discord* nitro', imp: -900, fee: -100 }), web(7, -30000, { venta: 'Mouse', unidad: 'Mercado Libre' }),
  web(8, -16500, { tipo: 'PAYOUTS', medio: '' }), web(9, -20000, { tipo: 'PAYOUTS', medio: '' }), web(10, 300.5, { medio: '' }), web(11, 100000, { medio: 'bank_transfer', venta: 'Bank Transfer' }), web(12, 5000, { quien: 'Ana Prueba', venta: 'Varios' }),
].join('\n');

test('importar un reporte funciona sin clave y no se repite', () => {
  const a = app();
  let e = a.apiImportar({ nombre: 'settlement-report-777-x.csv', texto: REPORTE });
  assert.equal(e.importados, 14);
  assert.deepEqual([e.ajustes.ejemplo, e.ajustes.inicio], [false, false]);
  assert.equal(e.sale, 106000);
  assert.equal(e.entra, 105300.5);
  const m = Object.fromEntries(e.movimientos.map(x => [x.clave, x]));
  assert.deepEqual([m['p:5'].nombre, m['p:5'].categoria], ['Carnicería Sur', 'super']);
  assert.deepEqual([m['p:6'].categoria, m['p:7'].categoria, m['p:10'].categoria], ['suscripciones', 'compras', 'rendimientos']);
  assert.deepEqual([m['p:3'].nombre, m['p:11'].nombre, m['p:12'].nombre], ['Pago con QR', 'Transferencia recibida', 'Ana Prueba']);
  assert.equal(m['p:6:impuesto'].monto, 900);
  assert.equal(a.apiImportar({ nombre: '', texto: REPORTE }).importados, 0);
  assert.throws(() => a.apiImportar({ nombre: 'x.csv', texto: 'a;b\n1;2' }), /no sirve/);
});

test('lo que no se distingue se puede responder junto, y un mismo local se recuerda', () => {
  const a = app();
  let e = a.apiImportar({ nombre: '', texto: REPORTE });
  assert.equal(e.preguntas.filter(p => p.veces === 2).length, 1);
  const banco = e.preguntas.find(p => p.nombre === 'Transferencia a otro banco');
  assert.equal(banco.parecidos, 2);
  e = a.apiCategorizar({ clave: banco.clave, categoria: 'casa' });
  assert.equal(e.preguntas.filter(p => p.nombre === 'Transferencia a otro banco').length, 1);
  e = a.apiCategorizar({ clave: e.preguntas.find(p => p.parecidos && p.nombre === 'Pago sin nombre').clave, categoria: 'transporte', todas: true });
  assert.equal(e.porCategoria.transporte, 15000);
  assert.equal(e.preguntas.length, 2);
});

test('conectar después de importar completa sin duplicar, y no acepta otra cuenta', async () => {
  const a = app(mpFalso({ busqueda: [pago(1, { transaction_amount: 7000, description: 'Kiosco Luna' })] }));
  a.apiImportar({ nombre: '', texto: REPORTE });
  await a.apiGuardarClave(TOKEN);
  const e = await a.apiSincronizar('2026-12');
  assert.equal(e.movimientos.filter(m => m.clave === 'p:1').length, 1);
  assert.equal(e.movimientos.find(m => m.clave === 'p:1').nombre, 'Kiosco Luna');
  assert.equal(e.sale, 106000);
  assert.throws(() => a.apiImportar({ nombre: '', texto: REPORTE.replace(/;777;/g, ';888;') }), /otra cuenta/);
});

test('al actualizar, el reporte nuevo completa lo ya guardado', async () => {
  const s = { csv: [CAB, fila(5, 'SETTLEMENT', -9000)].join('\n') };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar(); await a.sincronizar();
  assert.equal(a.apiEstado().movimientos[0].nombre, 'Pago sin nombre');
  a.apiCategorizar({ clave: 'p:5', categoria: 'casa' });
  const g = JSON.parse(a.g.archivos.ajustes); delete g.FORMATO; a.g.archivos.ajustes = JSON.stringify(g);
  s.csv = REPORTE;
  await a.sincronizar(); await a.sincronizar();
  const m = a.apiEstado().movimientos.find(x => x.clave === 'p:5');
  assert.deepEqual([m.nombre, m.categoria], ['Carnicería Sur', 'casa']);
});

test('las medallas salen de los datos', () => {
  const a = app();
  const l = Object.fromEntries(a.apiImportar({ nombre: '', texto: REPORTE }).logros.map(x => [x.id, x]));
  assert.equal(l.libres.avance, 1);
  assert.ok(l.orden.avance < 1);
  assert.equal(l.menos, undefined);
  a.apiLimite({ categoria: 'super', monto: '10000' });
  assert.equal(a.apiEstado().logros.find(x => x.id === 'limites').avance, 1);
});

// Sueldo inventado: 2000 + 100 de reintegro, llegan 2090.
const SUELDO = { monto: '2000', reembolso: '100', recibido: '2090', dia: '5', aPesos: true, anteriores: false };

test('sueldo en dólares: fija el valor el día de cobro y no suma dos veces lo que se cambió', async () => {
  const s = {}, a = app(mpFalso(s));
  a.apiImportar({ nombre: '', texto: REPORTE });
  let e = await a.apiSueldo(SUELDO);
  assert.deepEqual(s.dolares, ['2026-12-05']);
  assert.equal(e.ingresos.deSueldo, 1990 * 1600);
  assert.equal(e.ingresos.cambiado, 100000);
  assert.equal(e.ingresos.deOtros, 5300.5);
  assert.equal(e.entra, 1990 * 1600 + 5300.5);
  assert.deepEqual([e.ingresos.meses[0].comision, e.ingresos.meses[0].neto, e.ingresos.meses[0].previsto], [10, 1990, false]);
  await a.apiSincronizar();
  assert.equal(s.dolares.length, 1);
  // Un aumento cambia el mes que viene, no los ya cobrados.
  a.reloj.t = '2027-01-10T15:00:00Z';
  e = await a.apiSueldo({ ...SUELDO, monto: '3000', recibido: '3090', anteriores: true });
  assert.deepEqual(e.ingresos.meses.map(m => m.neto), [1990, 2990]);
  e = a.apiSueldoMes({ cual: '2026-12', recibido: '2080', valor: '1650', mes: '2026-12' });
  assert.equal(e.ingresos.deSueldo, 1980 * 1650);
  e = await a.apiSueldo({ quitar: true, mes: '2026-12' });
  assert.equal(e.entra, 105300.5);
});

test('antes del día de cobro es una previsión, que después queda fija', async () => {
  const s = {}, a = app(mpFalso(s));
  a.apiImportar({ nombre: '', texto: REPORTE });
  let e = await a.apiSueldo({ ...SUELDO, dia: '31' });
  assert.deepEqual([e.ingresos.meses[0].previsto, e.ingresos.meses[0].valor], [true, 1700]);
  a.reloj.t = '2027-01-02T15:00:00Z';
  e = await a.apiSincronizar('2026-12');
  assert.deepEqual([e.ingresos.meses[0].previsto, e.ingresos.meses[0].valor, e.ingresos.meses[0].fecha], [false, 1600, '2026-12-31']);
  assert.equal(e.ingresos.meses[1].previsto, true);
});

test('sin internet el sueldo espera, y los datos raros se rechazan', async () => {
  const s = { sinDolar: true }, a = app(mpFalso(s));
  a.apiImportar({ nombre: '', texto: REPORTE });
  assert.equal((await a.apiSueldo(SUELDO)).ingresos.meses.length, 0);
  s.sinDolar = false;
  assert.equal((await a.apiSincronizar()).ingresos.meses.length, 1);
  await assert.rejects(a.apiSueldo({ ...SUELDO, recibido: '5000' }), /más que tu sueldo/);
  await assert.rejects(a.apiSueldo({ ...SUELDO, dia: '40' }), /1 a 31/);
});

test('meta de ahorro: suma lo que quedó en los meses cerrados', async () => {
  const dia = (id, d, monto, x) => pago(id, { date_approved: d + 'T15:00:00Z', transaction_amount: monto, ...x });
  const entra = { collector_id: 777, payer: { id: 5 }, operation_type: 'money_transfer', description: '' };
  const a = app(mpFalso({ busqueda: [dia(1, '2026-12-01', 1000, entra), dia(2, '2026-12-10', 400), dia(3, '2027-01-02', 900, entra), dia(4, '2027-01-03', 100)] }));
  await a.apiGuardarClave(TOKEN); await a.sincronizar();
  a.apiMeta({ nombre: 'Viaje', monto: '3000', moneda: 'ARS', inicial: '200' });
  a.reloj.t = '2027-01-10T15:00:00Z';
  const m = a.apiEstado().ingresos.meta;
  assert.deepEqual([m.llevas, m.camino, m.falta, m.faltanMeses], [800, 800, 2200, 4]);
  assert.equal(a.apiMeta({ quitar: true }).ingresos.meta, null);
});

test('una transferencia desde un banco se reconoce igual por la consulta que por el reporte', async () => {
  const a = app(mpFalso({ busqueda: [pago(11, { transaction_amount: 100000, collector_id: 777, payer: { id: 5 }, operation_type: 'money_transfer', payment_type_id: 'bank_transfer', description: 'Bank Transfer' })] }));
  await a.apiGuardarClave(TOKEN); await a.sincronizar();
  assert.equal((await a.apiSueldo({ ...SUELDO, mes: '2026-12' })).ingresos.cambiado, 100000);
});

test('sin Mercado Pago se carga a mano, se corrige y se borra', () => {
  const a = app();
  assert.throws(() => a.apiMano({ monto: 5, dia: '2026-12-20', categoria: 'super' }), /inventados/);
  a.apiAjustes({ sinMp: true });
  assert.equal(a.apiEstado().ajustes.inicio, false);
  assert.throws(() => a.apiMano({ monto: '', dia: '2026-12-20', categoria: 'super' }), /monto/);
  assert.throws(() => a.apiMano({ monto: 5, dia: '2026-12-28', categoria: 'super' }), /fecha/);
  assert.throws(() => a.apiMano({ monto: 5, dia: '2026-12-20', categoria: '' }), /categor/);
  let e = a.apiMano({ monto: '1500,50', dia: '2026-12-20', nombre: 'Feria', categoria: 'super', medio: 'efectivo' });
  e = a.apiMano({ tipo: 'entra', monto: 9000, dia: '2026-12-01', categoria: 'sueldo' });
  assert.deepEqual([e.sale, e.entra, e.preguntas.length], [1500.5, 9000, 0]);
  const clave = e.movimientos.find(m => m.nombre === 'Feria').clave;
  e = a.apiMano({ clave, monto: 2000, dia: '2026-12-21', nombre: 'Feria', categoria: 'super', medio: 'efectivo' });
  assert.equal(e.sale, 2000);
  assert.equal(a.apiManoBorrar({ clave }).sale, 0);
});

test('al vincular Mercado Pago no se pierde ni se repite nada', async () => {
  const a = app(mpFalso({ busqueda: [pago(1, { transaction_amount: 5000 }), pago(2, { transaction_amount: 700 }), pago(3, { transaction_amount: 700 })] }));
  a.apiAjustes({ sinMp: true });
  a.apiMano({ monto: 5000, dia: '2026-12-18', nombre: 'Compra grande', categoria: 'casa', medio: 'otro' });
  a.apiMano({ monto: 700, dia: '2026-12-20', nombre: 'Pan', categoria: 'super', medio: 'efectivo' });
  a.apiMano({ monto: 700, dia: '2026-12-20', nombre: 'Leche', categoria: 'super', medio: 'otro' });
  a.apiMano({ monto: 5000, dia: '2026-12-10', nombre: 'Otra vez', categoria: 'casa', medio: 'otro' });
  a.apiLimite({ categoria: 'casa', monto: 50000 });
  await a.apiGuardarClave(TOKEN); await a.sincronizar(); await a.sincronizar();
  let e = a.apiEstado();
  assert.equal(e.sale, 5000 + 700 + 700 + 700 + 5000); // MP: 5000, 700, 700. A mano quedan Pan (efectivo) y Otra vez (lejos en fecha).
  assert.equal(e.limites.length, 1);
  const unido = e.movimientos.find(m => m.nombre === 'Compra grande');
  assert.deepEqual([unido.unido, unido.aMano, unido.categoria], [true, false, 'casa']);
  e = a.apiDistintos({ clave: unido.clave });
  await a.sincronizar();
  assert.equal(a.apiEstado().sale, e.sale);
  assert.equal(e.sale, 12100 + 5000);
});

test('el sueldo de Ingresos reemplaza al que había escrito en Compartido', async () => {
  const a = app(mpFalso({ busqueda: [pago(1, { transaction_amount: 9000 })] }));
  await a.apiGuardarClave(TOKEN); await a.sincronizar();
  a.apiPersona({ nombre: 'Alex', regla: 'ingresos', miIngreso: '4500000', suIngreso: '1000', categorias: ['super'] });
  // Así quedaban los datos en las versiones anteriores: dos valores distintos y sin moneda.
  a.g.archivos.ingresos = JSON.stringify({ 777: { sueldo: { monto: 2000, reembolso: 30, recibido: 2020, dia: 1, aPesos: true, desde: '2026-12' }, meses: {}, meta: null } });
  a.aplicarSueldo_();
  let e = a.apiEstado();
  assert.deepEqual([e.personas[0].miIngreso, e.personas[0].miMoneda, e.compartido[0].miParte], [2000, 'USD', 6000]);
  // Si cambia el sueldo, cambia la división. No se puede pisar desde Compartido.
  e = await a.apiSueldo({ monto: '3000', reembolso: '30', recibido: '3020', dia: '1', aPesos: true });
  assert.equal(e.personas[0].parte, 0.75);
  e = a.apiPersona({ id: e.personas[0].id, nombre: 'Alex', regla: 'ingresos', miIngreso: '5', suIngreso: '1000', suMoneda: 'USD', categorias: ['super'] });
  assert.equal(e.personas[0].miIngreso, 3000);
});

const TRANSF = { operation_type: 'money_transfer', description: 'Transferencia' };
test('un pago entre los dos o una deuda mueve el saldo, no los gastos', () => {
  const a = app();
  a.apiAjustes({ sinMp: true });
  const p = a.apiPersona({ nombre: 'Beto', regla: 'mitades' }).personas[0].id;
  let e = a.apiMano({ monto: 1000, dia: '2026-11-10', categoria: 'super', reparto: 'persona:' + p });
  assert.equal(e.saldos[p], 500, 'cuenta también lo de otros meses');
  e = a.apiMano({ monto: 3000, dia: '2026-12-10', categoria: 'comida', reparto: 'persona:' + p, quien: p });
  assert.equal(e.saldos[p], -1000);
  assert.deepEqual([e.sale, e.saleCuenta, e.compartido[0].pago, e.juntos.sale], [1500, 0, 3000, 3000]);
  e = a.apiPago({ persona: p, monto: 400, dia: '2026-12-11' });
  assert.equal(e.saldos[p], -600, 'pagar menos deja el resto');
  e = a.apiPago({ persona: p, monto: 1000, dia: '2026-12-12' });
  assert.equal(e.saldos[p], 400, 'pagar de más queda a favor');
  e = a.apiPago({ persona: p, monto: 20000, dia: '2026-12-13', quien: 'otro', deuda: true, nombre: 'Préstamo' });
  assert.equal(e.saldos[p], 20400);
  assert.deepEqual([e.sale, e.entra, e.movimientos[0].nombre, e.compartido[0].meDebe], [1500, 0, 'Préstamo', 20000]);
  e = a.apiPago({ persona: p, monto: 400, dia: '2026-12-14', quien: 'otro' });
  assert.deepEqual([e.saldos[p], e.entra], [20000, 0]);
  // Todo mío, pero lo pagó la otra persona: le debo todo.
  e = a.apiMano({ monto: 700, dia: '2026-12-15', categoria: 'salud', quien: p, reparto: 'todo' });
  assert.deepEqual([e.saldos[p], e.sale], [19300, 2200]);
  e = a.apiManoBorrar({ clave: e.movimientos.find(m => m.nombre === 'Préstamo').clave });
  assert.equal(e.saldos[p], -700);
});

test('un pago anotado a mano se une a la transferencia, no a una compra del mismo monto', async () => {
  const s = { busqueda: [pago(1, { transaction_amount: 800 }), pago(2, { ...TRANSF, transaction_amount: 800, collector_id: 90 })] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  const p = a.apiPersona({ nombre: 'Beto', regla: 'mitades' }).personas[0].id;
  const e = a.apiPago({ persona: p, monto: 800, dia: '2026-12-20' });
  assert.deepEqual([e.yaEstaba, e.sale, e.saldos[p], e.movimientos.length], [true, 800, 800, 2]);
});

test('pasar plata a otra cuenta propia no tapa el gasto que se paga desde ahí', async () => {
  const s = { busqueda: [pago(1, { ...TRANSF, transaction_amount: 9000, collector_id: 90 }), pago(2, { ...TRANSF, transaction_amount: 5000, collector_id: 90, date_approved: '2026-12-10T15:00:00.000-04:00' })] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  let e = a.apiCategorizar({ clave: 'p:1', categoria: 'propio', recordar: true });
  assert.equal(e.sale, 0);
  e = a.apiMano({ monto: 9000, dia: '2026-12-20', categoria: 'casa', nombre: 'Luz' });
  assert.deepEqual([e.sale, e.yaEstaba], [9000, false]);
  // Al revés: primero se unieron y después avisa que era a una cuenta suya.
  const b = app(mpFalso(s));
  await b.apiGuardarClave(TOKEN);
  await b.sincronizar();
  e = b.apiMano({ monto: 9000, dia: '2026-12-20', categoria: 'casa', nombre: 'Luz' });
  assert.deepEqual([e.sale, e.yaEstaba], [14000, true]);
  e = b.apiCategorizar({ clave: 'p:1', categoria: 'propio' });
  assert.equal(e.sale, 14000);
  assert.equal(e.porCategoria.casa, 9000);
});

test('un pago por varias cosas se divide, y al mes siguiente propone lo mismo', async () => {
  const s = { busqueda: [pago(1, { operation_type: 'payouts', collector_id: '', description: 'Money out', transaction_amount: 100000, date_approved: '2026-11-05T15:00:00.000-04:00' })] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  const p = a.apiPersona({ nombre: 'Beto', regla: 'mitades' }).personas[0].id;
  const partes = [{ nombre: 'Alquiler', categoria: 'casa', monto: 80000, reparto: 'persona:' + p }, { nombre: 'Expensas', categoria: 'casa', monto: 20000, reparto: 'todo' }];
  assert.throws(() => a.apiPartir({ clave: 'p:1', partes: [partes[0], { ...partes[1], monto: 5000 }] }), /Faltan \$15\.000/);
  assert.throws(() => a.apiPartir({ clave: 'p:1', partes: [partes[0]] }), /dos partes|Faltan/);
  let e = a.apiPartir({ clave: 'p:1', partes, mes: '2026-11' });
  assert.deepEqual(e.movimientos.map(m => [m.nombre, m.monto, m.miMonto, m.entero]), [['Alquiler', 80000, 40000, 100000], ['Expensas', 20000, 20000, 100000]]);
  assert.deepEqual([e.sale, e.preguntas.length, e.saldos[p]], [60000, 0, 40000]);
  // Aunque las transferencias a otro banco sean siempre a una cuenta propia, esta se pregunta.
  s.busqueda.push(pago(2, { operation_type: 'payouts', collector_id: '', description: 'Money out', transaction_amount: 104000, date_approved: '2026-12-05T15:00:00.000-04:00' }), pago(3, { operation_type: 'payouts', collector_id: '', description: 'Money out', transaction_amount: 3000 }));
  await a.sincronizar();
  e = a.apiCategorizar({ clave: 'p:3', categoria: 'propio', todas: true });
  assert.deepEqual(e.preguntas.map(q => [q.clave, q.partes.map(x => [x.nombre, x.monto])]), [['p:2', [['Alquiler', 80000], ['Expensas', 24000]]]]);
  e = a.apiPartir({ clave: 'p:2', partes: e.preguntas[0].partes });
  assert.deepEqual([e.sale, e.preguntas.length, e.saldos[p]], [64000, 0, 80000]);
  await a.sincronizar();
  assert.equal(a.apiEstado().sale, 64000, 'otra lectura no lo cambia');
  e = a.apiPartir({ clave: 'p:2', partes: [] });
  assert.deepEqual([e.movimientos.length, e.preguntas.length], [2, 0]);
});

test('trimestres y semestres: sus fechas, con qué se comparan y qué se concluye', () => {
  const a = app();
  a.apiAjustes({ sinMp: true });
  [['2026-05-10', 1000, 'super'], ['2026-08-10', 1000, 'super'], ['2026-10-10', 3000, 'casa'], ['2026-12-10', 1000, 'super']].forEach(([dia, monto, categoria]) => a.apiMano({ dia, monto, categoria }));
  const t = a.apiEstado('2026-T4'), s = a.apiEstado('2026-S2');
  assert.deepEqual([t.periodo.desde, t.periodo.hasta, t.periodo.previo.desde, t.periodo.previo.hasta], ['2026-10-01', '2026-12-31', '2026-07-01', '2026-09-30']);
  assert.deepEqual([s.periodo.desde, s.periodo.previo.desde, s.periodo.previo.hasta], ['2026-07-01', '2026-01-01', '2026-06-30']);
  assert.deepEqual([t.sale, s.sale], [4000, 5000]);
  assert.equal(a.apiEstado('2026-T1').periodo.previo.desde, '2025-10-01');
  assert.equal(a.apiEstado('2026-S3').periodo.tipo, 'mes');
  const c = t.conclusiones.map(x => x.titulo).join('|');
  assert.match(c, /300% más/);
  assert.match(c, /Servicios subió \$3\.000/);
  assert.match(c, /El mayor gasto: \$3\.000/);
});

test('empezar de cero deja el saldo en 0 y no pregunta por lo viejo, pero lo sigue mostrando', async () => {
  const s = { busqueda: [pago(1, { ...TRANSF, collector_id: 90 }), pago(2, { date_approved: '2026-12-27T10:00:00.000-03:00' })] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  await a.sincronizar();
  const p = a.apiPersona({ nombre: 'Beto', regla: 'mitades' }).personas[0].id;
  a.apiPago({ persona: p, monto: 5000, dia: '2026-12-20', deuda: true, quien: 'otro' });
  a.apiMano({ monto: 300, dia: '2026-12-27', categoria: 'super', nombre: 'Antes' });
  assert.throws(() => a.apiEmpezar({ desde: '2026-12-27T23:00', preguntas: true }), /ya pasó/);
  a.reloj.t = '2026-12-27T16:00:00Z';
  let e = a.apiEmpezar({ desde: '2026-12-27T12:30', preguntas: true, saldo: true });
  assert.deepEqual([e.sale, e.movimientos.length, e.preguntas.length, e.saldos[p] || 0], [2300, 4, 0, 0]);
  assert.equal(e.logros[0].avance, 1, 'lo que no se pregunta no falta');
  // Lo nuevo sí cuenta, aunque sea del mismo día o de monto igual a algo viejo.
  s.busqueda.push(pago(3, { ...TRANSF, collector_id: 91, transaction_amount: 700, date_approved: '2026-12-27T12:40:00.000-03:00' }));
  await a.sincronizar();
  e = a.apiMano({ monto: 1000, dia: '2026-12-27', categoria: 'super', reparto: 'persona:' + p });
  assert.deepEqual([e.sale, e.movimientos.length, e.preguntas.length, e.saldos[p]], [3500, 6, 1, 500]);
  assert.throws(() => a.apiPago({ persona: p, monto: 10, dia: '2026-12-26' }), /de cero el 27\/12/);
  a.apiManoBorrar({ clave: a.apiMano({ monto: 10, dia: '2026-12-26', categoria: 'super', nombre: 'Viejo' }).movimientos.find(m => m.nombre === 'Viejo').clave });
  e = a.apiEmpezar({ deshacer: true, preguntas: true });
  assert.deepEqual([e.preguntas.length, e.saldos[p]], [2, 500], 'cada cosa se deshace por separado');
  e = a.apiEmpezar({ deshacer: true, saldo: true });
  assert.deepEqual([e.saldos[p], e.cero, e.saldoCero], [5500, '', '']);
});

test('las categorías separadas toman lo que ya estaba, y el límite viejo sigue para todo el grupo', () => {
  const a = app();
  a.apiAjustes({ sinMp: true });
  const p = a.apiPersona({ nombre: 'Beto', regla: 'mitades', categorias: ['casa'] }).personas[0].id;
  [['Luz de casa', 'casa'], ['Alquiler y expensas', 'casa'], ['Seguro alquiler', 'casa'], ['Ferretería', 'casa'], ['Bondi', 'transporte'], ['Luz', 'otros']].forEach(([nombre, categoria], i) => a.apiMano({ dia: '2026-12-10', monto: 100 + i, nombre, categoria }));
  a.apiLimite({ categoria: 'casa', monto: 300 });
  a.guardar_('personas', a.leer_('personas').map(x => ({ ...x, categorias: ['casa'] })));
  a.separarCategorias_();
  const e = a.apiEstado(), de = Object.fromEntries(e.movimientos.map(m => [m.nombre, m.categoria]));
  assert.deepEqual(de, { 'Luz de casa': 'luz', 'Alquiler y expensas': 'casa', 'Seguro alquiler': 'seguro', Ferretería: 'hogar', Bondi: 'colectivo', Luz: 'otros' });
  assert.ok(e.personas[0].categorias.includes('luz') && !e.personas[0].categorias.includes('uber'));
  assert.deepEqual([e.limites[0].va, e.limites[0].todo], [406, true]);
  assert.match(e.consejos.map(c => c.titulo).join(), /La casa: pasaste tu límite/);
  a.apiMano({ dia: '2026-11-10', monto: 80, nombre: 'Luz', categoria: 'luz', reparto: 'persona:' + p });
  assert.deepEqual(a.apiEstado().historia.luz, [{ mes: '2026-11', monto: 80 }, { mes: '2026-12', monto: 100 }]);
});

test('una categoría propia se crea, se usa, se cambia y se borra', () => {
  const a = app();
  a.apiAjustes({ sinMp: true });
  assert.throws(() => a.apiCategoria({ nombre: 'luz' }), /Ya existe/);
  assert.throws(() => a.apiCategoria({ nombre: ' ' }), /nombre/);
  const id = a.apiCategoria({ nombre: 'Tenis', icono: 'fitness_center', color: 'lima' }).creada;
  let e = a.apiMano({ dia: '2026-12-10', monto: 500, categoria: id });
  assert.deepEqual([e.porCategoria[id], e.movimientos[0].nombre], [500, 'Tenis']);
  e = a.apiCategoria({ id, nombre: 'Pádel', icono: '<b>', color: 'x' });
  const c = e.categorias.find(x => x.id === id);
  assert.deepEqual([c.nombre, c.icono, c.color], ['Pádel', 'category', 'azul']);
  e = a.apiCategoria({ id, quitar: true });
  assert.ok(e.porCategoria.otros === 500 && !e.categorias.some(x => x.id === id));
});

// ---------------------------------------------------------------- Datos de la app anterior (todo inventado)

const VIEJOS = 'id,amount_ars,paid_by,category,description,date,split_snapshot,receipt_image_path,created_at,updated_at\n' + [
  ['a1', 1200, 'Ana', 'Groceries', 'verduras', '2026-12-22', .25],          // está en Mercado Pago dos días antes
  ['a2', 900, 'Ana', 'Rent', 'alquiler', '2026-12-21', .25],                // con las expensas, una sola transferencia
  ['a3', 100, 'Ana', 'BuildingFees', 'expensas', '2026-12-21', .25],
  ['a4', 80, 'Ana', 'Water', 'agua', '2026-12-21', .25],                    // pagado desde el otro banco
  ['a5', 400, 'Ana', 'Other', 'queso', '2026-12-21', .25],                  // no aparece con ese monto
  ['a6', 1000, 'Beto', 'Transport', 'uber', '2026-12-22', .25],
  ['a7', 800, 'Ana', 'Groceries', 'compra', '2026-05-10', .25],             // antes de los datos de Mercado Pago
  ['a8', 505, 'Ana', 'Home', 'lámpara', '2026-12-20', 0],                   // parecido a un pago de 500
  ['a9', 60000, 'Beto', 'Other', 'la moto', '2026-12-20', 1],               // Beto le pasó la plata a Ana
].map(([id, m, q, c, t, d, p]) => `${id},${m}.00,${q},${c},${t},${d},"{""Ana"":${p},""Beto"":${1 - p}}",,${d} 15:00:00.5+00,${d} 15:00:00+00`).join('\n');
const PAGOS_VIEJOS = 'id,from_user,to_user,amount_ars,currency,date,note,created_at\nb1,Beto,Ana,750.00,ARS,2026-12-21,"Pago parcial ($ 750 / $ 750)",2026-12-21 16:00:00.1+00';
async function conViejos() {
  const s = { busqueda: [pago(1, { transaction_amount: 1200, description: 'Varios' }), pago(2, { transaction_amount: 1000, operation_type: 'payouts', description: 'Money out' }), pago(3, { transaction_amount: 300, operation_type: 'payouts', description: 'Money out' }),
    pago(4, { transaction_amount: 500, description: 'Varios' }), pago(5, { transaction_amount: 7000, description: 'Varios' }), pago(6, { transaction_amount: 750.4, operation_type: 'money_transfer', collector_id: 777, payer: { id: 9 }, description: 'Transferencia' }),
    pago(7, { transaction_amount: 60010, operation_type: 'money_transfer', collector_id: 777, payer: { id: 9 }, description: 'Transferencia' })] };
  const a = app(mpFalso(s));
  await a.apiGuardarClave(TOKEN);
  a.apiPersona({ nombre: 'Beto', regla: 'mitades', categorias: [] });
  await a.apiSincronizar();
  return a;
}
const traer = a => { a.apiImportar({ texto: VIEJOS, yo: 'Ana' }); return a.apiImportar({ texto: PAGOS_VIEJOS }); };

test('app anterior: pregunta quién es, une lo repetido y no suma nada dos veces', async () => {
  const a = await conViejos(), antes = a.apiEstado('2026-12');
  assert.equal(antes.sale, 10000);
  assert.deepEqual(a.apiImportar({ texto: VIEJOS }).quienEres, ['Ana', 'Beto']);
  const e = traer(a), d = a.apiEstado('2026-12');
  assert.equal(e.importados, 1);
  // 300 (compra) + 250 (alquiler y expensas) + 20 (agua) - 300 (parte de Beto en el queso) + 250 (uber de Beto) - 505 (lámpara) + 300, 500 y 7000 de Mercado Pago
  assert.equal(d.sale, 300 + 250 + 20 - 300 + 250 - 505 + 300 + 500 + 7000);
  assert.equal(d.entra, 0, 'el pago de Beto y la plata que pasó no son ingresos');
  assert.equal(a.apiEstado('2026-05').sale, 200, 'sin datos de Mercado Pago, suma');
  assert.ok(Object.values(d.porCategoria).every(v => v >= 0));
  assert.equal(Math.round(Object.values(d.porCategoria).reduce((x, y) => x + y, 0)), Math.round(d.sale));
  const comp = d.compartido[0];
  assert.equal(comp.total, 1200 + 1000 + 80 + 400 + 1000 + 505);
  assert.equal(comp.miParte, 300 + 250 + 20 + 100 + 250);
  assert.equal(traer(a).sale, d.sale, 'importar de nuevo no cambia nada');
  assert.equal(a.apiImportar({ texto: VIEJOS }).importados, 0);
});

test('app anterior: la revisión une lo parecido, saca la transferencia al otro banco y se puede deshacer', async () => {
  const a = await conViejos(), antes = a.apiEstado('2026-12'), r = traer(a).anterior;
  assert.deepEqual(r.bancos.map(b => b.monto), [300]);
  assert.deepEqual(r.dudas.map(x => [x.fila.monto, x.pago.monto, x.parece]), [[505, 500, true]]);
  assert.deepEqual(r.sueltos.map(x => x.monto), [400]);
  let d = a.apiRevisar({ iguales: r.dudas.map(x => [x.fila.clave, x.pago.clave]), bancos: [r.bancos[0].clave], sumar: [r.sueltos[0].clave], mes: '2026-12' });
  assert.equal(d.sale, 300 + 250 + 20 + 100 + 250 + 0 + 7000);
  assert.ok(d.anterior.revisado && !d.anterior.dudas.length);
  // Avisar que no era el mismo devuelve el pago a como estaba.
  const m = d.movimientos.find(x => x.unidoViejo && x.monto === 1200);
  d = a.apiDistintos({ clave: m.clave, mes: '2026-12' });
  assert.equal(d.sale, 1200 - 900 + 250 + 20 + 100 + 250 + 7000);
  d = a.apiRevisar({ deshacer: true, mes: '2026-12' });
  assert.equal(d.sale, antes.sale);
  assert.equal(d.entra, antes.entra);
  assert.equal(d.anterior, null);
  assert.deepEqual(d.movimientos, antes.movimientos);
});

test('app anterior: respeta el saldo en cero y lo que se marca como cuenta propia', async () => {
  const a = await conViejos();
  a.apiEmpezar({ desde: '2026-12-27T10:00', preguntas: true, saldo: true });
  const d = traer(a);
  assert.ok(Object.values(d.saldos).every(x => !x));
  const alquiler = a.apiEstado('2026-12').movimientos.find(x => x.divide && x.categoria === 'alquiler');
  assert.equal(alquiler.miMonto, 225);
  const m = a.apiEstado('2026-12').movimientos.find(x => x.unidoViejo && x.monto === 1200), antes = a.apiEstado('2026-12').sale;
  assert.equal(a.apiCategorizar({ clave: m.clave, categoria: 'propio', mes: '2026-12' }).sale, antes, 'la fila pasa a sumar y la transferencia deja de hacerlo');
});
