/**
 * Une la app con el navegador, para usarla en iPhone como app web. Ofrece lo mismo que web/puente.js en Android.
 * La clave se guarda cifrada con otra clave que el navegador no deja leer ni copiar.
 */
const Movil = (function () {
  const PREFIJO = 'mg.', CLAVE = 'mg.clave';
  const puesta = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const esIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const enBytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  const enTexto = b => btoa(String.fromCharCode(...new Uint8Array(b)));

  function base(modo, hacer) {
    return new Promise((listo, mal) => {
      const abrir = indexedDB.open('mis-gastos', 1);
      abrir.onupgradeneeded = () => abrir.result.createObjectStore('llaves');
      abrir.onerror = () => mal(abrir.error);
      abrir.onsuccess = () => {
        const t = abrir.result.transaction('llaves', modo), r = hacer(t.objectStore('llaves'));
        t.oncomplete = () => { abrir.result.close(); listo(r.result); };
        t.onerror = t.onabort = () => { abrir.result.close(); mal(t.error); };
      };
    });
  }
  async function leerClave() {
    const guardada = JSON.parse(localStorage.getItem(CLAVE) || 'null');
    if (!guardada) return '';
    const llave = await base('readonly', s => s.get('llave'));
    if (!llave) return '';
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: enBytes(guardada.iv) }, llave, enBytes(guardada.texto)));
  }

  // Las mismas consultas que permite MercadoPago.java: la app no puede pagar ni transferir.
  function permitida(ruta, conCuerpo) {
    if (conCuerpo) return ruta === '/v1/account/settlement_report';
    return ruta === '/users/me'
      || ruta.startsWith('/v1/payments/search?')
      || /^\/v1\/payments\/[0-9]+$/.test(ruta)
      || ruta.startsWith('/v1/account/settlement_report/search?')
      || /^\/v1\/account\/settlement_report\/[A-Za-z0-9_.%-]+\.csv$/.test(ruta);
  }
  // Código 0 = sin conexión.
  async function traer(listo, direccion, opciones, espera) {
    let codigo = 0, texto = '';
    try {
      const r = await fetch(direccion, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(espera), ...opciones });
      texto = await r.text();
      codigo = r.status;
    } catch (e) { codigo = 0; texto = ''; }
    listo(codigo, texto);
  }

  return {
    web: true,
    // En el iPhone los datos de Safari y los de la app agregada a inicio son distintos: primero hay que agregarla.
    faltaAgregar: esIphone && !puesta,
    leer: n => localStorage.getItem(PREFIJO + n),
    guardar(n, t) {
      try { localStorage.setItem(PREFIJO + n, t); return true; } catch (e) { return false; }
    },
    hayClave: () => !!localStorage.getItem(CLAVE),
    async guardarClave(clave) {
      try {
        const llave = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const texto = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llave, new TextEncoder().encode(clave));
        await base('readwrite', s => s.put(llave, 'llave'));
        localStorage.setItem(CLAVE, JSON.stringify({ iv: enTexto(iv), texto: enTexto(texto) }));
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        return true;
      } catch (e) { return false; }
    },
    borrarClave() {
      localStorage.removeItem(CLAVE);
      base('readwrite', s => s.delete('llave')).catch(() => {});
    },
    async pedir(listo, ruta, cuerpo, claveNueva) {
      if (!permitida(ruta, !!cuerpo)) return listo(403, '');
      const clave = claveNueva || await leerClave().catch(() => '');
      if (!/^[\w-]+$/.test(clave)) return listo(401, '');
      const headers = { Authorization: 'Bearer ' + clave };
      if (cuerpo) headers['Content-Type'] = 'application/json';
      traer(listo, 'https://api.mercadopago.com' + ruta, { method: cuerpo ? 'POST' : 'GET', headers, body: cuerpo || undefined, redirect: 'error' }, 60e3);
    },
    // Consulta pública: solo sale la fecha.
    cotizar(listo, dia) {
      if (dia && !/^20\d\d-\d\d-\d\d$/.test(dia)) return listo(403, '');
      traer(listo, dia ? 'https://api.argentinadatos.com/v1/cotizaciones/dolares/cripto/' + dia.replace(/-/g, '/') : 'https://dolarapi.com/v1/dolares/cripto', {}, 20e3);
    },
    // La base compartida de Supabase. Todo lo personal ya va cifrado.
    nube(listo, ref, llave, funcion, cuerpo) {
      if (!/^[a-z0-9]{20}$/.test(ref) || !/^mg_[a-z]{4,10}$/.test(funcion) || !/^[\w.-]+$/.test(llave)) return listo(403, '');
      traer(listo, `https://${ref}.supabase.co/rest/v1/rpc/${funcion}`, { method: 'POST', headers: { apikey: llave, 'Content-Type': 'application/json' }, body: cuerpo, redirect: 'error' }, 30e3);
    },
    compartir(texto) {
      if (navigator.share) navigator.share({ text: texto }).catch(() => {});
      else navigator.clipboard.writeText(texto).catch(() => {});
    },
    elegirArchivo() {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = '.csv,text/csv,text/plain';
      i.onchange = async () => {
        const f = i.files[0];
        if (f) window.app.archivo(f.name, f.size > 30e6 ? '' : await f.text().catch(() => ''));
      };
      i.click();
    },
    abrir(u) { window.open(u, '_blank', 'noopener'); },
    tema(oscuro) { document.querySelector('meta[name=theme-color]').content = oscuro ? '#131314' : '#f8fafd'; },
    // El iPhone no deja que una app web lea en segundo plano. Se actualiza sola al abrirla.
    avisar() {}, permisoAvisos: () => true, pedirPermisoAvisos() {}, programar() {}, terminar() {},
    version: () => '{"activo":false,"nombre":"","estado":"","nueva":null}', buscarVersion() {}, actualizar() {},
  };
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && window.app) window.app.alVolver(); });
