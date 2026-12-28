// Arma la demo web: las mismas pantallas y cálculos de la app, con el móvil imitado en memoria y datos inventados.
// Uso: node pruebas/armar-demo.js <salida.html>
const fs = require('fs');
const path = require('path');
const leer = (f, c = 'utf8') => fs.readFileSync(path.join(__dirname, f), c);
const cambiar = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('No encontré una sola vez: ' + a); return s.replace(a, () => b); };
let h = leer('../web/index.html');
const css = leer('../web/fuentes/fuentes.css').replace(/url\((\w+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${leer('../web/fuentes/' + f, 'base64')})`);
h = h.replace(/<meta http-equiv="Content-Security-Policy".*?>\n/, '');
h = cambiar(h, '<link rel="stylesheet" href="fuentes/fuentes.css">', `<style>${css}</style>`);
h = cambiar(h, '<title>Mis gastos</title>', '<title>Demo de Mis gastos</title>\n<meta name="claude:search" content="Demo de una app móvil de gastos personales con datos inventados, con estética Material Design. Muestra gastos por categoría, consejos, preguntas para categorizar pagos y reparto de gastos con otra persona. Expense tracker demo.">');
h = cambiar(h, '<script src="puente.js"></script>', `<script>\n${leer('movil-falso.js')}\nconst Movil = crearMovilFalso(() => [0, '']);\nMovil.guardar('ajustes', '{"VER_EJEMPLO":"si"}');\n</script>`);
h = cambiar(h, '<script src="nucleo.js"></script>', `<script>\n${leer('../web/nucleo.js')}</script>`);
h = cambiar(h, '<script src="union.js"></script>', `<script>\n${leer('../web/union.js')}</script>`);
h = cambiar(h, '<script src="iconos.js"></script>', `<script>\n${leer('../web/iconos.js')}</script>`);
h = cambiar(h, '<script src="dibujos.js"></script>', `<script>\n${leer('../web/dibujos.js')}</script>`);
// La demo no pide claves.
h = cambiar(h, '<button class="boton" id="salirmuestra" style="margin-top:16px">Conectar mi cuenta</button>', '<p class="nota">Esto es una demo. En la app del móvil, aquí se conecta tu cuenta.</p>');
fs.writeFileSync(process.argv[2], h);
