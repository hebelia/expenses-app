// Imita al móvil en memoria: archivos, clave, red y avisos.
function crearMovilFalso(red) {
  const archivos = {}, avisos = [], pedidos = [];
  let clave = '';
  return {
    archivos, avisos, pedidos,
    leer: n => archivos[n] || null,
    guardar(n, t) { archivos[n] = t; return true; },
    hayClave: () => !!clave, guardarClave(c) { clave = c; return true; }, borrarClave() { clave = ''; },
    pedir(listo, ruta, cuerpo, nueva) {
      pedidos.push({ ruta, cuerpo });
      Promise.resolve(red({ ruta, cuerpo, clave: nueva || clave })).then(([c, t]) => listo(c, typeof t === 'string' ? t : JSON.stringify(t)));
    },
    cotizar(listo, dia) { Promise.resolve(red({ ruta: '/dolar/' + dia, cuerpo: '', clave: '' })).then(([c, t]) => listo(c, typeof t === 'string' ? t : JSON.stringify(t))); },
    nube(listo, ref, llave, funcion, cuerpo) { Promise.resolve(red({ ruta: '/nube/' + funcion, ref, clave: llave, cuerpo })).then(([c, t]) => listo(c, typeof t === 'string' ? t : JSON.stringify(t))); },
    compartir() {},
    avisar: (...a) => avisos.push(a),
    permisoAvisos: () => true, pedirPermisoAvisos() {}, programar() {}, version: () => '{"activo":false,"nombre":"demo","estado":"","nueva":null}', buscarVersion() {}, actualizar() {}, elegirArchivo() {}, terminar() {}, abrir() {}, tema() {},
  };
}
if (typeof module !== 'undefined') module.exports = { crearMovilFalso };
