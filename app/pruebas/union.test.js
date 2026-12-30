// Dos móviles unidos por la base real de supabase/base.sql, en un Postgres local vacío.
// Ejecutar: PG_PRUEBA='-h /ruta/del/socket -p 5499 -U postgres' node --test pruebas/union.test.js
// Antes, en esa base: create role anon; create role authenticated; y luego supabase/base.sql.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { crearMovilFalso } = require('./movil-falso.js');

const PG = (process.env.PG_PRUEBA || '').split(' ').filter(Boolean), salta = !PG.length && 'falta PG_PRUEBA';
const codigo = ['nucleo.js', 'union.js'].map(f => fs.readFileSync(path.join(__dirname, '../web', f), 'utf8')).join('\n');
const sql = (q, rol) => execFileSync('psql', [...PG, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', (rol ? `set role ${rol};` : '') + q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const dolar = t => '$mg$' + t + '$mg$';
const estado = { caida: false, vistos: [] };
function rpc({ ruta, cuerpo }) {
  if (estado.caida) return [540, ''];
  estado.vistos.push(cuerpo);
  const d = JSON.parse(cuerpo), f = ruta.split('/').pop();
  const args = Object.keys(d).map(k => `${k} => ` + (k === 'p_gastos' ? dolar(JSON.stringify(d[k])) + '::jsonb' : typeof d[k] === 'number' ? d[k] : dolar(d[k]))).join(', ');
  return [200, sql(`select public.${f}(${args})`, 'anon')];
}
const pago = (id, monto, desc, x = {}) => ({ id, status: 'approved', date_approved: '2026-12-20T15:00:00.000-04:00', transaction_amount: monto, transaction_amount_refunded: 0, currency_id: 'ARS', description: desc, operation_type: 'regular_payment', collector_id: 55, payer: { id: String(x.yo) }, ...x });
async function movil(yo, pagos, sinMp) {
  const g = crearMovilFalso(p => {
    if (p.ruta.startsWith('/nube/')) return rpc(p);
    if (p.ruta.startsWith('/dolar/')) return [200, { compra: 1500 }];
    if (p.ruta === '/users/me') return [200, { id: yo, tags: [] }];
    if (p.ruta.startsWith('/v1/payments/search')) return [200, { paging: { total: pagos.length }, results: pagos }];
    if (p.ruta.includes('/search')) return [200, { results: [], paging: { total: 0 } }];
    return [p.cuerpo ? 201 : 404, '{}'];
  });
  const reloj = { t: '2026-12-27T15:00:00Z' };
  const a = new Function('Movil', 'reloj', codigo + ';ahora_ = () => new Date(reloj.t); return { sincronizar, sincronizarUnion_, apiEstado, apiCategorizar, apiGuardarClave, apiPersona, apiInvitar, apiUnirse, apiSeparar, apiAjustes, apiMano, apiManoBorrar, apiPago, apiPartir, apiEmpezar, apiCategoria, apiLimite, separarCategorias_, categoria_, guardar_, ponerProp_, apiDistintos, apiSueldo, apiSueldoMes, leerInvitacion_, llavePublica_, ref_, union_, leer_ };')(g, reloj);
  a.conectar = async () => { await a.apiGuardarClave('APP_USR-' + String(yo).repeat(20)); await a.sincronizar(); };
  if (sinMp) a.apiAjustes({ sinMp: true }); else await a.conectar();
  return Object.assign(a, { g, reloj, pagos });
}
const PROYECTO = { ref: 'https://abcdefghijklmnopqrst.supabase.co', llave: 'sb_publishable_' + 'a'.repeat(30) };
async function unidos() {
  sql('truncate mis_gastos.grupos cascade');
  estado.vistos = [];
  const a = await movil(777, [pago(1, 10000, 'Carrefour', { yo: 777 }), pago(2, 5000, 'Regalo sorpresa', { yo: 777 })]);
  const b = await movil(888, [pago(3, 4000, 'Farmacity', { yo: 888 }), pago(4, 900, 'Kiosco secreto', { yo: 888 })]);
  await a.apiPersona({ nombre: 'Beto', regla: 'ingresos', miIngreso: 3000, suIngreso: 1, categorias: ['super'] });
  const persona = a.apiEstado().personas[0].id;
  const { invitacion } = await a.apiInvitar({ persona, miNombre: 'Ana', ...PROYECTO });
  await b.apiUnirse({ invitacion: 'Toma: ' + invitacion + '\n¡Entra!', miNombre: 'Beto', miIngreso: 1000 });
  await a.sincronizarUnion_();
  return { a, b, persona, invitacion };
}

test('se unen con un código y cada uno ve lo compartido, con el ingreso que puso cada uno', { skip: salta }, async () => {
  const { a, b } = await unidos();
  await b.sincronizarUnion_();
  const ea = a.apiEstado(), eb = b.apiEstado();
  assert.equal(ea.union.estado, 'unido');
  assert.equal(ea.personas[0].suIngreso, 1000);
  assert.equal(ea.personas[0].parte, 0.75);
  assert.equal(eb.personas[0].parte, 0.25);
  assert.equal(eb.personas[0].nombre, 'Ana');
  assert.deepEqual(eb.movimientos.filter(m => m.ajeno).map(m => [m.nombre, m.monto, m.miMonto]), [['Carrefour', 10000, 2500]]);
  assert.equal(ea.compartido[0].saldo, 2500);
  assert.equal(eb.compartido[0].saldo, -2500);
  assert.equal(eb.sale, 4000 + 900 + 2500);
  assert.equal(eb.saleCuenta, 4900);
});

test('a la base no llega nada legible, y los gastos individuales no salen', { skip: salta }, async () => {
  const { a, invitacion } = await unidos();
  const todo = estado.vistos.join() + sql("select string_agg(m::text, ',') from mis_gastos.miembros m") + sql("select string_agg(g::text, ',') from mis_gastos.gastos g");
  for (const x of ['Ana', 'Beto', 'Carrefour', 'Regalo', 'Kiosco', '10000', '3000', a.union_().clave]) assert.ok(!todo.includes(x), x);
  assert.equal(sql('select count(*) from mis_gastos.gastos'), '1');
  assert.ok(!sql("select string_agg(m::text, ',') from mis_gastos.miembros m").includes(a.union_().ficha));
  assert.equal(a.leerInvitacion_(invitacion).nombre, 'Ana');
});

test('la invitación sirve una vez, vence, y una nueva anula la anterior', { skip: salta }, async () => {
  const { invitacion } = await unidos();
  const c = await movil(999, []);
  await assert.rejects(c.apiUnirse({ invitacion, miNombre: 'Caro', miIngreso: 5 }), /ya se usó o venció/);
  sql('truncate mis_gastos.grupos cascade');
  const a = await movil(777, []);
  await a.apiPersona({ nombre: 'Beto', regla: 'mitades', categorias: [] });
  const persona = a.apiEstado().personas[0].id;
  const una = (await a.apiInvitar({ persona, miNombre: 'Ana', ...PROYECTO })).invitacion, dos = (await a.apiInvitar({ persona })).invitacion;
  await assert.rejects(c.apiUnirse({ invitacion: una, miNombre: 'Caro' }), /ya se usó/);
  sql("update mis_gastos.invitaciones set vence = now() - interval '1 second'");
  await assert.rejects(c.apiUnirse({ invitacion: dos, miNombre: 'Caro' }), /venció/);
  assert.equal(c.union_(), null);
  assert.equal(c.apiEstado().personas.length, 0);
});

test('los cambios viajan: ingreso, gasto corregido, gasto que deja de compartirse y devolución', { skip: salta }, async () => {
  const { a, b, persona } = await unidos();
  const suya = b.apiEstado().personas[0].id;
  await b.apiPersona({ id: suya, nombre: 'Ana', regla: 'ingresos', miIngreso: 3000, suIngreso: 99, categorias: ['salud'] });
  assert.equal(b.apiEstado().personas[0].suIngreso, 3000, 'no puede cambiar el ingreso ajeno');
  await b.sincronizarUnion_(); await a.sincronizarUnion_(); await b.sincronizarUnion_();
  assert.equal(a.apiEstado().personas[0].parte, 0.5);
  assert.deepEqual(a.apiEstado().personas[0].categorias, ['super'], 'cada uno elige qué comparte');
  assert.equal(a.apiEstado().compartido[0].saldo, 5000 - 2000);
  assert.equal(b.apiEstado().compartido[0].saldo, -3000);
  // Beto paga lo que debe y los dos lo marcan: cuenta una vez.
  const pagoDeBeto = { operation_type: 'money_transfer', description: 'Transferencia', transaction_amount: 3000 };
  b.pagos.push(pago(9, 3000, 'Transferencia', { ...pagoDeBeto, yo: 888, collector_id: 777 }));
  a.pagos.push(pago(9, 3000, 'Transferencia', { ...pagoDeBeto, yo: 888, collector_id: 777 }));
  await a.sincronizar(); await b.sincronizar();
  const clave = m => m.apiEstado().movimientos.find(x => x.monto === 3000 && !x.ajeno).clave;
  await b.apiCategorizar({ clave: clave(b), categoria: 'personas', reparto: 'devuelve:' + suya });
  await b.sincronizarUnion_(); await a.sincronizarUnion_();
  assert.equal(a.apiEstado().compartido[0].saldo, 0);
  await a.apiCategorizar({ clave: clave(a), categoria: a.apiEstado().categorias.find(c => c.clase === 'ingreso').id, reparto: 'devuelve:' + persona });
  await a.sincronizarUnion_(); await b.sincronizarUnion_();
  assert.equal(a.apiEstado().compartido[0].saldo, 0);
  assert.equal(b.apiEstado().compartido[0].saldo, 0);
  // Ana deja de compartir el supermercado.
  await a.apiCategorizar({ clave: a.apiEstado().movimientos.find(x => x.nombre === 'Carrefour').clave, categoria: 'super', reparto: 'todo' });
  await a.sincronizarUnion_(); await b.sincronizarUnion_();
  assert.equal(b.apiEstado().movimientos.filter(m => m.ajeno).length, 0);
});

test('cómo dividen cambia en los dos', { skip: salta }, async () => {
  const { a, b, persona } = await unidos();
  await a.apiPersona({ id: persona, nombre: 'Beto', regla: 'fijo', miPorcentaje: 60, miIngreso: 3000, categorias: ['super'] });
  await a.sincronizarUnion_(); await b.sincronizarUnion_();
  assert.equal(b.apiEstado().personas[0].parte, 0.4);
  assert.equal(b.apiEstado().compartido[0].miParte, 4000);
});

test('con la base en pausa no se pierde nada', { skip: salta }, async () => {
  const { a, b } = await unidos();
  estado.caida = true;
  await a.apiCategorizar({ clave: a.apiEstado().movimientos.find(x => x.nombre.startsWith('Regalo')).clave, categoria: 'super', reparto: '' });
  await a.sincronizarUnion_();
  assert.match(a.apiEstado().union.error, /Lo intento de nuevo/);
  a.reloj.t = '2026-12-28T15:00:00Z';
  assert.match(a.apiEstado().union.error, /Resume project/);
  estado.caida = false;
  await a.sincronizarUnion_(); await b.sincronizarUnion_();
  assert.equal(a.apiEstado().union.error, '');
  assert.equal(b.apiEstado().compartido[0].total, 15000);
});

test('separar borra lo de los dos en la base y deja lo ya dividido en cada móvil', { skip: salta }, async () => {
  const { a, b } = await unidos();
  await b.sincronizarUnion_();
  await a.apiSeparar({});
  assert.equal(sql('select (select count(*) from mis_gastos.miembros) + (select count(*) from mis_gastos.gastos) + (select count(*) from mis_gastos.grupos)'), '0');
  await b.sincronizarUnion_();
  assert.deepEqual([b.apiEstado().union.estado, b.apiEstado().union.separada, b.apiEstado().compartido[0].miParte], ['no', true, 2500]);
});

test('nadie entra a las tablas ni a las funciones internas, y una ficha ajena no sirve', { skip: salta }, async () => {
  const { a } = await unidos();
  for (const rol of ['anon', 'authenticated']) {
    for (const q of ['select * from mis_gastos.gastos', 'select * from mis_gastos.miembros', 'delete from mis_gastos.grupos', "select mis_gastos.quien('x')", "select nextval('mis_gastos.version')"]) {
      assert.throws(() => sql(q, rol), /permission denied/, rol + ': ' + q);
    }
  }
  assert.throws(() => sql("select public.mg_traer('x', 0)", 'authenticated'), /permission denied/);
  const falsa = 'x'.repeat(43);
  for (const q of [`mg_traer('${falsa}', 0)`, `mg_subir('${falsa}', '[]')`, `mg_perfil('${falsa}', 'x')`, `mg_invitar('${falsa}', '${falsa}')`]) assert.match(sql('select public.' + q, 'anon'), /acceso/);
  sql(`select public.mg_salir('${falsa}')`, 'anon');
  assert.equal(sql('select count(*) from mis_gastos.miembros'), '2');
  // Un tercero no puede entrar ni con una invitación nueva: ya hay dos.
  assert.match(sql(`select public.mg_invitar('${a.union_().ficha}', '${falsa}')`, 'anon'), /completo/);
});

test('la app rechaza la clave secreta de Supabase', async () => {
  const a = await movil(777, []);
  const jwt = rol => 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ role: rol })).toString('base64url') + '.' + 'f'.repeat(30);
  assert.throws(() => a.llavePublica_('sb_secret_' + 'a'.repeat(30)), /secreta/);
  assert.throws(() => a.llavePublica_(jwt('service_role')), /secreta/);
  assert.equal(a.llavePublica_(jwt('anon')), jwt('anon'));
  assert.equal(a.ref_('https://supabase.com/dashboard/project/abcdefghijklmnopqrst/settings'), 'abcdefghijklmnopqrst');
  assert.throws(() => a.ref_('https://malo.com'), /no sirve/);
});

test('se puede unir sin Mercado Pago, cargar a mano y vincularlo después sin repetir', { skip: salta }, async () => {
  sql('truncate mis_gastos.grupos cascade');
  const a = await movil(777, []);
  await a.apiPersona({ nombre: 'Beto', regla: 'ingresos', miIngreso: 3000, suIngreso: 1, categorias: [] });
  const { invitacion } = await a.apiInvitar({ persona: a.apiEstado().personas[0].id, miNombre: 'Ana', ...PROYECTO });
  const b = await movil(888, [pago(3, 8000, 'Transferencia', { yo: 888, operation_type: 'money_transfer' })], true);
  await b.apiUnirse({ invitacion, miNombre: 'Beto', miIngreso: 1000 });
  const con = 'persona:' + b.apiEstado().personas[0].id;
  b.apiMano({ tipo: 'sale', medio: 'otro', monto: '8000', dia: '2026-12-19', nombre: 'Cena', categoria: 'comida', reparto: con });
  b.apiMano({ tipo: 'sale', medio: 'efectivo', monto: '1000', dia: '2026-12-20', nombre: 'Verdura', categoria: 'super', reparto: con });
  await b.sincronizarUnion_(); await a.sincronizarUnion_();
  assert.equal(a.apiEstado().compartido[0].saldo, -(9000 * 0.75));
  await b.conectar();
  await b.sincronizarUnion_(); await a.sincronizarUnion_();
  assert.equal(b.apiEstado().union.estado, 'unido');
  assert.equal(b.apiEstado().sale, 9000 * 0.25);
  assert.equal(a.apiEstado().compartido[0].saldo, -(9000 * 0.75));
  assert.deepEqual(a.apiEstado().movimientos.map(m => m.nombre).sort(), ['Cena', 'Verdura']);
});

test('los dos cobran en dólares: el sueldo se escribe una vez y se corrige por mes', { skip: salta }, async () => {
  sql('truncate mis_gastos.grupos cascade');
  const a = await movil(777, []);
  await a.apiSueldo({ monto: '3000', reembolso: '40', recibido: '3030', dia: '1', aPesos: true });
  await a.apiPersona({ nombre: 'Beto', regla: 'ingresos', suIngreso: '1', suMoneda: 'USD', categorias: [] });
  const { invitacion } = await a.apiInvitar({ persona: a.apiEstado().personas[0].id, miNombre: 'Ana', ...PROYECTO });
  assert.equal(a.leerInvitacion_(invitacion).moneda, 'USD');
  const b = await movil(888, [], true);
  // Carga su sueldo en Ingresos sin Mercado Pago y no lo repite al unirse.
  assert.equal((await b.apiSueldo({ monto: '1000', reembolso: '', recibido: '', dia: '5', aPesos: true })).entra, 1500000);
  await b.apiUnirse({ invitacion, miNombre: 'Beto', miIngreso: '' });
  await a.sincronizarUnion_();
  assert.deepEqual([a.apiEstado().personas[0].suIngreso, a.apiEstado().personas[0].suMoneda, a.apiEstado().personas[0].parte], [1000, 'USD', 0.75]);
  // Este mes el cambio le dejó más dólares.
  const e = b.apiSueldoMes({ cual: '2026-12', recibido: '3000', valor: '1500' });
  assert.deepEqual([e.entra, e.personas[0].parte, e.ingresos.meses[0].comision, !!e.ingresos.meses[0].manual], [4500000, 0.5, 0, false]);
  await b.sincronizarUnion_(); await a.sincronizarUnion_();
  assert.equal(a.apiEstado().personas[0].parte, 0.5);
  // Al mes siguiente vuelve a su sueldo de siempre.
  a.reloj.t = b.reloj.t = '2027-01-10T15:00:00Z';
  await b.sincronizar(); await a.sincronizar();
  assert.equal(a.apiEstado().personas[0].parte, 0.75);
  // Con comisión, corregir lo que llegó no cambia el sueldo oficial.
  a.apiSueldoMes({ cual: '2027-01', recibido: '3020', valor: '' });
  assert.equal(a.apiEstado().miSueldo, 3000);
});

test('uno gana en dólares y el otro en pesos: se comparan con el dólar cripto', { skip: salta }, async () => {
  sql('truncate mis_gastos.grupos cascade');
  const a = await movil(777, []), b = await movil(888, [], true);
  await a.apiSueldo({ monto: '1000', reembolso: '', recibido: '', dia: '1' });
  await a.apiPersona({ nombre: 'Beto', regla: 'ingresos', suIngreso: '1', suMoneda: 'USD', categorias: [] });
  const { invitacion } = await a.apiInvitar({ persona: a.apiEstado().personas[0].id, miNombre: 'Ana', ...PROYECTO });
  await b.apiUnirse({ invitacion, miNombre: 'Beto', miIngreso: '500000', miMoneda: 'ARS' });
  await a.sincronizarUnion_();
  assert.deepEqual([a.apiEstado().personas[0].parte, b.apiEstado().personas[0].parte], [0.75, 0.25]);
});

test('quién pagó, los pagos y las deudas cuadran en los dos móviles, los anote quien los anote', { skip: salta }, async () => {
  const { a, b, persona } = await unidos();
  const alDia = async () => { await a.sincronizarUnion_(); await b.sincronizarUnion_(); await a.sincronizarUnion_(); };
  const enB = b.apiEstado().personas[0].id;
  const saldos = () => [a.apiEstado().saldos[persona] || 0, b.apiEstado().saldos[enB] || 0];
  await alDia();
  assert.deepEqual(saldos(), [2500, -2500]);
  // Ana anota algo que pagó Beto con Mercado Pago: en el móvil de Beto no se repite.
  a.apiMano({ monto: 4000, dia: '2026-12-21', nombre: 'Remedios', categoria: 'salud', quien: persona, reparto: 'persona:' + persona });
  await alDia();
  assert.deepEqual(saldos(), [-500, 500]);
  let e = b.apiEstado();
  assert.equal(e.sale, 900 + 2500 + 1000);
  const m = e.movimientos.find(x => x.nombre === 'Remedios');
  assert.ok(m.anotado === 'p:3' && !m.pagoOtro && !e.movimientos.some(x => x.nombre === 'Farmacity'));
  e = b.apiDistintos({ clave: m.clave, anotado: m.anotado });
  assert.ok(e.movimientos.some(x => x.nombre === 'Farmacity'));
  // Un pago por más de lo que se debe, que además marcan los dos: cuenta una vez.
  a.apiPago({ persona, monto: 700, dia: '2026-12-22' });
  await alDia();
  assert.deepEqual(saldos(), [200, -200]);
  b.apiPago({ persona: enB, monto: 700, dia: '2026-12-22', quien: 'otro' });
  await alDia();
  assert.deepEqual(saldos(), [200, -200]);
  // La misma transferencia llega después desde Mercado Pago en el móvil de Beto: no es un ingreso.
  b.pagos.push(pago(9, 1500, 'Transferencia', { yo: 501, operation_type: 'money_transfer', collector_id: 888, date_approved: '2026-12-23T15:00:00.000-04:00' }));
  a.apiPago({ persona, monto: 1500, dia: '2026-12-23' });
  await b.sincronizar();
  await alDia();
  assert.deepEqual([...saldos(), b.apiEstado().entra], [1700, -1700, 0]);
  // Una deuda que no se divide, con su nota.
  a.apiPago({ persona, monto: 20000, dia: '2026-12-01', deuda: true, quien: 'otro', nombre: 'Pasaje' });
  await alDia();
  assert.deepEqual(saldos(), [21700, -21700]);
  e = b.apiEstado();
  assert.deepEqual([e.movimientos.find(x => x.nombre === 'Pasaje').reparto.deuda, e.entra, e.sale], [true, 0, 900 + 2500 + 1000 + 4000]);
  // Un pago dividido en partes viaja como dos gastos.
  a.apiPartir({ clave: 'p:2', partes: [{ nombre: 'Alquiler', categoria: 'casa', monto: 4000, reparto: 'persona:' + persona }, { nombre: 'Expensas', categoria: 'casa', monto: 1000, reparto: 'todo' }] });
  await alDia();
  assert.deepEqual(saldos(), [22700, -22700]);
  assert.ok(b.apiEstado().movimientos.some(x => x.nombre === 'Alquiler') && !b.apiEstado().movimientos.some(x => x.nombre === 'Expensas'));
});

test('empezar de cero deja el saldo en 0 en los dos móviles', { skip: salta }, async () => {
  const { a, b, persona } = await unidos();
  const alDia = async () => { await a.sincronizarUnion_(); await b.sincronizarUnion_(); await a.sincronizarUnion_(); await b.sincronizarUnion_(); };
  const enB = b.apiEstado().personas[0].id;
  const saldos = () => [a.apiEstado().saldos[persona] || 0, b.apiEstado().saldos[enB] || 0];
  // Beto anota hoy un pago de más, antes del corte.
  b.apiPago({ persona: enB, monto: 9000, dia: '2026-12-27' });
  await alDia();
  assert.deepEqual(saldos(), [-6500, 6500]);
  a.reloj.t = b.reloj.t = '2026-12-27T17:00:00Z';
  const ventaB = b.apiEstado().sale;
  a.apiEmpezar({ desde: '2026-12-27T13:00', preguntas: true, saldo: true });
  await alDia();
  assert.deepEqual(saldos(), [0, 0]);
  assert.equal(b.apiEstado().sale, ventaB, 'los gastos no se tocan');
  // El mismo día, después del corte, y con el mismo monto que antes.
  b.apiPago({ persona: enB, monto: 9000, dia: '2026-12-27' });
  a.apiPago({ persona, monto: 20000, dia: '2026-12-27', deuda: true, quien: 'otro' });
  await alDia();
  assert.deepEqual(saldos(), [11000, -11000]);
  a.apiEmpezar({ deshacer: true, saldo: true });
  await alDia();
  assert.deepEqual(saldos(), [4500, -4500]);
});

test('una categoría propia llega con su nombre al otro móvil, y se une con una igual', { skip: salta }, async () => {
  const { a, b, persona } = await unidos();
  const alDia = async () => { await a.sincronizarUnion_(); await b.sincronizarUnion_(); };
  const tenis = a.apiCategoria({ nombre: 'Tenis', icono: 'star', color: 'lima' }).creada, plantas = a.apiCategoria({ nombre: 'Plantas' }).creada;
  const suya = b.apiCategoria({ nombre: 'plantas' }).creada;
  a.apiMano({ monto: 100, dia: '2026-12-21', categoria: tenis, reparto: 'persona:' + persona });
  a.apiMano({ monto: 200, dia: '2026-12-21', categoria: plantas, reparto: 'persona:' + persona });
  a.apiMano({ monto: 300, dia: '2026-12-21', categoria: 'luz', reparto: 'persona:' + persona });
  await alDia();
  const e = b.apiEstado();
  assert.deepEqual([e.porCategoria[tenis], e.porCategoria[suya], e.porCategoria.luz], [25, 50, 75]);
  assert.deepEqual(e.categorias.filter(c => c.propia).map(c => c.nombre), ['plantas', 'Tenis']);
});
