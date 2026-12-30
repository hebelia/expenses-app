/**
 * Une este móvil con el de otra persona a través de una base en Supabase (ver supabase/base.sql).
 *
 * Qué sale del móvil: los gastos marcados como compartidos con esa persona y el perfil (nombre, ingreso y cómo dividen).
 * Sale cifrado con una clave que solo está en los dos móviles: viaja dentro de la invitación y nunca llega a la base.
 *
 * Archivo "union": { ref, llave, ficha, clave, persona, miNombre, creador, vence, unido, desde, perfil, subidos, ultima, falla, error }
 * Archivo "ajenos": lo que compartió la otra persona: { id, dia, nombre, categoria, monto, suya, pagueYo } o, si es un pago entre los dos, { id, dia, monto, devuelve, efectivo, deuda, nombre }
 */
const INVITACION = 'MG1.';
const ERRORES_UNION = {
  acceso: 'Los móviles ya no están unidos.',
  codigo: 'Esa invitación ya se usó o venció. Pide otra.',
  completo: 'Ya hay dos móviles unidos.',
  lleno: 'La base ya no acepta más uniones.',
  datos: 'La base no aceptó los datos. Actualiza la app en los dos móviles.',
};

function union_() { return JSON.parse(Movil.leer('union') || 'null'); }
function guardarUnion_(u) { guardar_('union', u); }
function unidaCon_(persona) { const u = union_(); return !!u && u.unido && u.persona === persona; }

// ---------------------------------------------------------------- Cifrado

function aB64_(bytes) { return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function deB64_(t) { return Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); }
function azar_(n) { return aB64_(crypto.getRandomValues(new Uint8Array(n))); }
async function hex_(t) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return Array.from(new Uint8Array(h), b => ('0' + b.toString(16)).slice(-2)).join('').slice(0, 32);
}
function llaveAes_(clave) { return crypto.subtle.importKey('raw', deB64_(clave), 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function cifrar_(dato, clave) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await llaveAes_(clave), new TextEncoder().encode(JSON.stringify(dato)));
  return aB64_(iv) + '.' + aB64_(c);
}
async function descifrar_(texto, clave) {
  const [iv, c] = texto.split('.');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64_(iv) }, await llaveAes_(clave), deB64_(c))));
}

// ---------------------------------------------------------------- La base

/** Acepta la dirección del proyecto como la copie la persona. */
function ref_(t) {
  const m = /^(?:https:\/\/)?([a-z0-9]{20})(?:\.supabase\.co\/?.*)?$/.exec(String(t || '').trim()) || /supabase\.com\/dashboard\/project\/([a-z0-9]{20})/.exec(t || '');
  if (!m) throw new Error('Esa dirección no sirve. Es parecida a https://abcd….supabase.co');
  return m[1];
}
/** Solo la clave pública. La secreta da acceso a toda la base y no puede entrar en la app. */
function llavePublica_(t) {
  t = String(t || '').trim();
  let rol = '';
  try { rol = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role; } catch (e) { /* no es del formato viejo */ }
  if (/^sb_secret_/.test(t) || rol === 'service_role') throw new Error('Esa es la clave secreta: no la uses en ninguna app. Copia la otra, Publishable key.');
  if (!/^sb_publishable_[\w-]{10,200}$/.test(t) && !(rol === 'anon' && /^[\w.-]{40,1000}$/.test(t))) throw new Error('Esa clave no sirve. Empieza con sb_publishable_');
  return t;
}
async function base_(u, funcion, datos) {
  const r = await new Promise(listo => Movil.nube((codigo, texto) => listo({ codigo: codigo, texto: texto }), u.ref, u.llave, funcion, JSON.stringify(datos)));
  if (r.codigo === 404) throw new Error('Falta preparar la base: pega el archivo base.sql en Supabase y toca Run.');
  if (r.codigo === 401 || r.codigo === 403) throw new Error('La base no aceptó la clave pública. Cópiala de nuevo.');
  let d = null;
  try { d = r.codigo === 200 && JSON.parse(r.texto); } catch (e) { /* no respondió la base */ }
  if (!d) throw Object.assign(new Error('No pude llegar a la base compartida.'), { sinBase: true });
  if (d.error) throw Object.assign(new Error(ERRORES_UNION[d.error] || 'La base respondió con un error.'), { causa: d.error });
  return d;
}

// ---------------------------------------------------------------- Perfil: nombre, ingreso y cómo dividen

function miPerfil_(u) {
  const p = leer_('personas').filter(x => x.id === u.persona)[0];
  return { nombre: u.miNombre, ingreso: p.miIngreso, moneda: monedas_(p)[0], regla: p.regla, porcentaje: p.miPorcentaje, cambio: p.cambio || 0, cero: saldosCero_()[p.id] };
}
/** El ingreso de la otra persona llega siempre de su móvil. Cómo dividen es de los dos: vale el último cambio.
 * Qué categorías se comparten siempre lo elige cada uno en su móvil y no se copia: nadie comparte gastos ajenos. */
function aplicarPerfil_(personaId, suyo) {
  const ceros = saldosCero_(), z = suyo.cero;
  if (z && z.cambio > ((ceros[personaId] || {}).cambio || 0)) {
    ceros[personaId] = { corte: iso_(z.corte), cambio: numero_(z.cambio) };
    ponerProp_('SALDO_CERO', JSON.stringify(ceros));
  }
  const personas = leer_('personas'), p = personas.filter(x => x.id === personaId)[0], antes = JSON.stringify(p);
  p.nombre = texto_(suyo.nombre).slice(0, 40) || p.nombre;
  p.suIngreso = Math.max(0, numero_(suyo.ingreso));
  p.suMoneda = moneda_(suyo.moneda);
  if (suyo.cambio > (p.cambio || 0) && ['ingresos', 'mitades', 'fijo'].indexOf(suyo.regla) >= 0) {
    p.regla = suyo.regla;
    p.miPorcentaje = 100 - Math.min(100, Math.max(0, numero_(suyo.porcentaje)));
    p.cambio = suyo.cambio;
  }
  if (JSON.stringify(p) === antes) return;
  guardar_('personas', personas);
  recalcular_();
}
function recalcular_() {
  const movs = leer_('movimientos');
  movs.map(m => m.cuenta).filter((c, i, l) => l.indexOf(c) === i).forEach(c => categorizarTodo_(movs, c));
  guardar_('movimientos', movs);
}

// ---------------------------------------------------------------- Unir y separar

function empezar_(u) {
  guardar_('ajenos', []);
  ponerProp_('PERSONA_UNIDA', u.persona);
  ponerProp_('SEPARADA', null);
  guardarUnion_(u);
}
function exigirCuenta_() { if (esEjemplo_()) throw new Error('Primero sal de los datos inventados, en Ajustes.'); }

/** Crea la base común si hace falta y devuelve una invitación nueva, que sirve una vez y vence en 24 horas. */
async function apiInvitar(d) {
  exigirCuenta_();
  let u = union_();
  const personas = leer_('personas'), p = personas.filter(x => x.id === d.persona && !x.oculta)[0];
  if (!p) throw new Error('No encontré a esa persona.');
  if (u && u.unido) throw new Error(ERRORES_UNION.completo);
  if (!p.cambio) { p.cambio = ahora_().getTime(); guardar_('personas', personas); }
  if (!u || u.persona !== p.id || d.ref) {
    const nombre = texto_(d.miNombre).slice(0, 40);
    if (!nombre) throw new Error('Escribe tu nombre.');
    const nueva = { ref: ref_(d.ref), llave: llavePublica_(d.llave), ficha: azar_(32), clave: azar_(32), persona: p.id, miNombre: nombre, creador: true, unido: false, desde: 0, subidos: {} };
    const perfil = miPerfil_(nueva);
    await base_(nueva, 'mg_crear', { p_ficha: nueva.ficha, p_dato: await cifrar_(perfil, nueva.clave) });
    if (u) base_(u, 'mg_salir', { p_ficha: u.ficha }).catch(() => {});
    u = Object.assign(nueva, { perfil: JSON.stringify(perfil) });
    empezar_(u);
  }
  const codigo = azar_(24);
  try {
    u.vence = (await base_(u, 'mg_invitar', { p_ficha: u.ficha, p_codigo: codigo })).vence;
  } catch (e) {
    if (e.causa === 'acceso') Movil.guardar('union', 'null');
    // Se unió mientras tanto.
    if (e.causa === 'completo') await sincronizarUnion_();
    throw e;
  }
  guardarUnion_(u);
  const invitacion = INVITACION + aB64_(new TextEncoder().encode(JSON.stringify({ r: u.ref, k: u.llave, c: codigo, g: u.clave, n: u.miNombre, i: p.regla === 'ingresos', m: monedas_(p)[0] })));
  return Object.assign(apiEstado(d.mes), { invitacion: invitacion });
}

/** Lee la invitación, aunque venga pegada con el mensaje entero. */
function leerInvitacion_(t) {
  const m = /MG1\.([\w-]{100,2000})/.exec(String(t || '').replace(/\s+/g, ' '));
  try {
    const i = JSON.parse(new TextDecoder().decode(deB64_(m[1])));
    if (deB64_(i.g).length !== 32 || !i.c) throw 0;
    return { ref: ref_(i.r), llave: llavePublica_(i.k), codigo: i.c, clave: i.g, nombre: texto_(i.n).slice(0, 40), pideIngreso: !!i.i, moneda: moneda_(i.m) };
  } catch (e) {
    throw new Error('Esa invitación no está completa. Cópiala entera.');
  }
}

async function apiUnirse(d) {
  exigirCuenta_();
  if (union_() && union_().unido) throw new Error(ERRORES_UNION.completo);
  const i = leerInvitacion_(d.invitacion), nombre = texto_(d.miNombre).slice(0, 40), sueldo = miSueldo_(), ingreso = sueldo || numero_(d.miIngreso);
  if (!nombre) throw new Error('Escribe tu nombre.');
  if (i.pideIngreso && !(ingreso > 0)) throw new Error('Escribe cuánto ganas por mes. Dividen según los ingresos.');
  const personas = leer_('personas');
  // Si ya la tenía cargada a mano, se une con esa.
  let p = personas.filter(x => !x.oculta && normal_(x.nombre) === normal_(i.nombre))[0];
  const nueva = !p;
  if (nueva) p = { id: 'p' + azar_(9).replace(/[^\w]/g, ''), nombre: i.nombre, regla: 'mitades', suIngreso: 0, miPorcentaje: 50, categorias: [], desde: dia_(ahora_()).slice(0, 7) + '-01' };
  if (ingreso) { p.miIngreso = ingreso; p.miMoneda = sueldo ? 'USD' : moneda_(d.miMoneda); }
  p.miIngreso = p.miIngreso || 0;
  p.cambio = 0; // manda lo que ya eligió quien invita
  if (nueva) personas.push(p);
  const u = { ref: i.ref, llave: i.llave, ficha: azar_(32), clave: i.clave, persona: p.id, miNombre: nombre, creador: false, unido: true, desde: 0, subidos: {} };
  const perfil = { nombre: nombre, ingreso: p.miIngreso, moneda: monedas_(p)[0], regla: p.regla, porcentaje: p.miPorcentaje, cambio: 0 };
  await base_(u, 'mg_unirse', { p_codigo: i.codigo, p_ficha: u.ficha, p_dato: await cifrar_(perfil, u.clave) });
  guardar_('personas', personas);
  empezar_(Object.assign(u, { perfil: JSON.stringify(perfil) }));
  await sincronizarUnion_();
  return apiEstado(d.mes);
}

/** Borra de la base lo de los dos. Lo que ya se dividió queda en cada móvil. */
async function apiSeparar(d) {
  const u = union_();
  if (u) await base_(u, 'mg_salir', { p_ficha: u.ficha });
  Movil.guardar('union', 'null');
  return apiEstado(d.mes);
}

// ---------------------------------------------------------------- Subir y traer

/** Lo que comparte este móvil: id en la base → contenido. El id no deja ver el número de operación. */
async function misCompartidos_(u) {
  const cuenta = cuenta_(), reglas = reglas_(cuenta), salen = {}, movs = expandir_(leer_('movimientos').filter(m => m.cuenta === cuenta)), ocultos = anotados_(movs), corte = saldoCero_(u.persona);
  for (const m of movs) {
    if (m.cuenta !== cuenta || ocultos[m.clave] || m.estado !== 'ok' || m.moneda !== 'ARS' || !m.reparto || m.reparto.persona !== u.persona) continue;
    const dato = { d: dia_(m.fecha), m: m.monto };
    if (corte && dato.d === dia_(corte)) dato.t = momento_(m); // el día del corte importa la hora
    if (m.pago === 'otro') dato.o = 1; // lo pagó quien lo recibe
    if (m.medio === 'efectivo') dato.e = 1;
    if (m.reparto.devuelve) { // un pago: "sale" lo hizo este móvil, "entra" lo recibió
      dato.v = m.tipo;
      if (m.reparto.deuda) Object.assign(dato, { p: 1, n: nombre_(m, reglas).slice(0, 80) });
    }
    else if (m.tipo === 'sale' && clase_(m) === 'gasto') Object.assign(dato, { n: nombre_(m, reglas).slice(0, 80), c: m.categoria, s: miMonto_(sinResta_(m)) }, deQue_(m.categoria));
    else continue;
    salen[await hex_(u.ficha + m.clave)] = JSON.stringify(dato);
  }
  return salen;
}

let union = null;
/** Nunca hay dos a la vez. Si algo falla se guarda y se intenta en la próxima lectura. */
function sincronizarUnion_() {
  if (!union) union = hacerUnion_().finally(() => { union = null; });
  return union;
}
async function hacerUnion_() {
  let u = union_();
  if (!u || esEjemplo_()) return;
  const ficha = u.ficha;
  // Lo que cambió en "u" mientras se esperaba a la base no se pisa.
  const anotar = cambios => {
    const v = union_();
    if (!v || v.ficha !== ficha) return false;
    guardarUnion_(u = Object.assign(v, cambios));
    return true;
  };
  try {
    aplicarSueldo_();
    // Las versiones anteriores no entendían todo lo que llega: se trae de nuevo una vez.
    if (u.formato !== 3) { guardar_('ajenos', []); if (!anotar({ desde: 0, formato: 3 })) return; }
    for (let seguir = true; seguir;) {
      const d = await base_(u, 'mg_traer', { p_ficha: ficha, p_desde: u.desde });
      if (!d.otro) { anotar({ ultima: ahora_().toISOString(), falla: null, error: null }); return; }
      const suyo = await descifrar_(d.otro.dato, u.clave), llegan = {};
      for (const g of d.gastos) llegan[g.id] = g.dato && await descifrar_(g.dato, u.clave);
      if (!anotar({ unido: true, vence: null })) return;
      aplicarPerfil_(u.persona, suyo);
      if (d.gastos.length) {
        const ajenos = leer_('ajenos').filter(a => !(a.id in llegan));
        Object.keys(llegan).forEach(id => { const x = llegan[id]; if (x) ajenos.push(ajeno_(id, x)); });
        guardar_('ajenos', ajenos);
        recalcular_();
        anotar({ desde: d.gastos[d.gastos.length - 1].version });
      }
      seguir = d.gastos.length === 500;
    }
    await actualizarCambio_();
    if (mezclan_() && !cambio_()) throw new Error('Falta el valor del dólar para comparar sus ingresos. Lo intento de nuevo solo.');
    const perfil = JSON.stringify(miPerfil_(u));
    if (perfil !== u.perfil) {
      await base_(u, 'mg_perfil', { p_ficha: ficha, p_dato: await cifrar_(JSON.parse(perfil), u.clave) });
      if (!anotar({ perfil: perfil })) return;
    }
    const salen = await misCompartidos_(u), subidos = u.subidos;
    const cambian = Object.keys(salen).filter(id => subidos[id] !== salen[id]).concat(Object.keys(subidos).filter(id => !(id in salen)));
    for (let i = 0; i < cambian.length; i += 200) {
      const tanda = [];
      for (const id of cambian.slice(i, i + 200)) tanda.push({ id: id, dato: id in salen ? await cifrar_(JSON.parse(salen[id]), u.clave) : null });
      await base_(u, 'mg_subir', { p_ficha: ficha, p_gastos: tanda });
      tanda.forEach(x => { if (x.dato) subidos[x.id] = salen[x.id]; else delete subidos[x.id]; });
      if (!anotar({ subidos: subidos })) return;
    }
    anotar({ ultima: ahora_().toISOString(), falla: null, error: null });
  } catch (e) {
    // La otra persona separó los móviles.
    if (e.causa === 'acceso') { const v = union_(); if (v && v.ficha === ficha) Movil.guardar('union', 'null'); ponerProp_('SEPARADA', 'si'); return; }
    anotar({ falla: u.falla || ahora_().toISOString(), error: e.sinBase ? 'base' : e.message });
  }
}

/** Una categoría creada por la persona viaja con su nombre, así el otro móvil la conoce. */
function deQue_(id) { const c = categoria_(id); return c && c.propia ? { k: [c.nombre, c.icono, c.color] } : {}; }
/** La categoría de aquí para un gasto que llega: por su id, por su nombre o creándola. */
function categoriaAjena_(x) {
  const c = categoria_(x.c), nombre = Array.isArray(x.k) ? texto_(x.k[0]).slice(0, 30) : '';
  if (c && c.clase === 'gasto') return c.id;
  if (!nombre || !/^c[a-z0-9]{6,20}$/.test(x.c || '')) return 'otros';
  const igual = categorias_().filter(o => o.clase === 'gasto' && normal_(o.nombre) === normal_(nombre))[0];
  if (igual) return igual.id;
  guardarPropias_(categorias_().filter(o => o.propia).concat({ id: x.c, nombre: nombre, icono: icono_(x.k[1]), color: color_(x.k[2]) }));
  return x.c;
}
/** Lo que llega de afuera se revisa antes de guardarlo. */
function ajeno_(id, x) {
  const monto = Math.max(0, numero_(x.m)), a = { id: id, dia: /^\d{4}-\d\d-\d\d$/.test(x.d) ? x.d : dia_(ahora_()), monto: monto, momento: x.t ? iso_(x.t) : '' };
  if (x.v) return Object.assign(a, { devuelve: x.v === 'sale' ? 'entra' : 'sale', efectivo: !!x.e, deuda: !!x.p, nombre: x.p ? texto_(x.n).slice(0, 80) : '' });
  return Object.assign(a, { nombre: texto_(x.n).slice(0, 80) || 'Gasto', categoria: categoriaAjena_(x), suya: Math.min(monto, Math.max(0, numero_(x.s))), pagueYo: !!x.o });
}

// ---------------------------------------------------------------- Para la pantalla

const cerca_ = (a, b, dias) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5 <= dias;

/**
 * La otra persona puede anotar un gasto que pagué yo. Si también está entre los míos, vale lo que anotó y el mío no se cuenta.
 * Devuelve { clave mía: id de lo anotado }.
 */
function anotados_(mios) {
  const r = {}, corte = saldoCero_(prop_('PERSONA_UNIDA'));
  if (esEjemplo_()) return r;
  leer_('ajenos').filter(a => a.pagueYo).forEach(a => {
    const m = mios.filter(x => x.tipo === 'sale' && x.estado === 'ok' && x.moneda === 'ARS' && !x.pago && !(x.reparto && x.reparto.devuelve) && x.monto === a.monto && !r[x.clave] && anterior_(x, corte) === antesDe_(corte, a.dia, a.momento || '') &&
      cerca_(dia_(x.fecha), a.dia, x.fuente === 'mano' ? 1 : 3) && (x.distintos || []).indexOf('a:' + a.id) < 0)[0];
    if (m) r[m.clave] = a.id;
  });
  return r;
}
/** Un pago que anotó la otra persona puede ser una transferencia que ya está aquí: se marca como pago, no como ingreso ni gasto. */
function marcarPagos_(movs, cuenta) {
  const persona = prop_('PERSONA_UNIDA');
  if (!persona || esEjemplo_()) return;
  const usados = {}, corte = saldoCero_(persona);
  leer_('ajenos').filter(a => a.devuelve && !a.efectivo).forEach(a => {
    const iguales = movs.filter(m => m.cuenta === cuenta && m.estado === 'ok' && m.tipo === a.devuelve && m.monto === a.monto && m.moneda === 'ARS' && !usados[m.clave] && anterior_(m, corte) === antesDe_(corte, a.dia, a.momento || '') && cerca_(dia_(m.fecha), a.dia, 3));
    const m = iguales.filter(x => x.reparto && x.reparto.devuelve)[0] || iguales.filter(x => x.fuente !== 'mano' && x.origen !== 'manual' && x.origenReparto !== 'manual' && /transfer|fund|payout|withdraw/.test(x.operacion))[0];
    if (!m) return;
    usados[m.clave] = true;
    if (!m.reparto || !m.reparto.devuelve) Object.assign(m, { reparto: a.deuda ? { persona: persona, devuelve: true, deuda: true } : { persona: persona, devuelve: true }, origenReparto: 'manual', categoria: 'propio', origen: 'manual' });
  });
}
/** Lo que anotó la otra persona, visto desde aquí. Un pago que marcaron los dos aparece una sola vez. */
function ajenos_(mios, ocultos) {
  const persona = prop_('PERSONA_UNIDA'), usados = {}, tapa = {}, corte = saldoCero_(persona);
  if (esEjemplo_()) return [];
  Object.keys(ocultos).forEach(k => { tapa[ocultos[k]] = k; });
  const p = leer_('personas').filter(x => x.id === persona)[0], nombre = p ? p.nombre : 'la otra persona';
  return leer_('ajenos').map(a => {
    const base = { clave: 'a:' + a.id, cuenta: cuenta_(), fecha: a.dia + 'T15:00:00.000Z', monto: a.monto, moneda: 'ARS', rubro: '', contraparte: '', operacion: 'ajeno', estado: 'ok', fuente: 'union', detalle: 'si', origen: 'auto', nota: '', ajeno: true, momento: a.momento || '' };
    if (a.devuelve) {
      const m = mios.filter(x => x.estado === 'ok' && x.reparto && x.reparto.devuelve && x.reparto.persona === persona && x.tipo === a.devuelve && x.monto === a.monto && !usados[x.clave] && anterior_(x, corte) === antesDe_(corte, a.dia, a.momento || '') && cerca_(dia_(x.fecha), a.dia, 3))[0];
      if (m) { usados[m.clave] = true; return null; }
      return Object.assign(base, { tipo: a.devuelve, descripcion: a.deuda ? a.nombre || 'Deuda' : (a.devuelve === 'entra' ? 'Pago de ' : 'Pago a ') + nombre, categoria: 'propio', reparto: a.deuda ? { persona: persona, devuelve: true, deuda: true } : { persona: persona, devuelve: true } });
    }
    return Object.assign(base, { tipo: 'sale', descripcion: a.nombre, categoria: a.categoria, pago: a.pagueYo ? 'yo' : 'otro', anotado: tapa[a.id] || '', reparto: { persona: persona, parte: a.monto ? (a.monto - a.suya) / a.monto : 0 } });
  }).filter(Boolean);
}
function estadoUnion_() {
  const u = union_();
  if (!u) return { estado: 'no', separada: prop_('SEPARADA') === 'si' };
  return {
    estado: u.unido ? 'unido' : 'esperando', persona: u.persona, creador: u.creador, vence: u.vence || '', ultima: u.ultima || '',
    error: !u.error ? '' : u.error !== 'base' ? u.error : ahora_() - new Date(u.falla) < 36e5 * 6 ? 'No pude llegar a la base. Lo intento de nuevo solo.'
      : u.creador ? 'La base puede estar en pausa. Entra en supabase.com, abre tu proyecto y toca Resume project. No se perdió nada.'
        : 'La base puede estar en pausa. Avísale a la otra persona. No se perdió nada.',
  };
}
