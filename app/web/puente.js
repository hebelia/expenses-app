/**
 * Une la app con Android, que ofrece el objeto "Nativo" (ver Puente.java).
 * Para iOS se escribe otro archivo como este con las mismas funciones.
 */
const Movil = (function () {
  const esperando = {};
  let ultimo = 0;
  window.puenteResponder = (id, codigo, texto) => {
    const listo = esperando[id];
    delete esperando[id];
    if (listo) listo(codigo, texto);
  };
  const m = {
    cotizar(listo, dia) {
      const id = ++ultimo;
      esperando[id] = listo;
      Nativo.cotizar(id, dia);
    },
    // La base compartida de Supabase. Todo lo personal ya va cifrado.
    nube(listo, ref, llave, funcion, cuerpo) {
      const id = ++ultimo;
      esperando[id] = listo;
      Nativo.nube(id, ref, llave, funcion, cuerpo);
    },
    pedir(listo, ruta, cuerpo, claveNueva) {
      const id = ++ultimo;
      esperando[id] = listo;
      Nativo.pedir(id, ruta, cuerpo, claveNueva);
    },
  };
  ['leer', 'guardar', 'hayClave', 'guardarClave', 'borrarClave', 'avisar', 'permisoAvisos', 'pedirPermisoAvisos', 'programar', 'version', 'buscarVersion', 'actualizar', 'ajustesDelMovil', 'elegirArchivo', 'compartir', 'terminar', 'abrir', 'tema']
    .forEach(f => { m[f] = (...a) => Nativo[f](...a); });
  return m;
})();
