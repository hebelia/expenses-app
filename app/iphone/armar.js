// Arma la versión para iPhone: las mismas pantallas y cálculos, con el puente del navegador.
// Uso: node iphone/armar.js <carpeta de salida>
const fs = require('fs'), path = require('path');
const aqui = f => path.join(__dirname, f), salida = process.argv[2];
const cambiar = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('No encontré una sola vez: ' + a); return s.replace(a, () => b); };
fs.mkdirSync(path.join(salida, 'fuentes'), { recursive: true });
let h = fs.readFileSync(aqui('../web/index.html'), 'utf8');
h = cambiar(h, 'width=device-width, initial-scale=1', 'width=device-width, initial-scale=1, viewport-fit=cover');
h = cambiar(h, "font-src 'self' data:", "font-src 'self' data:; img-src 'self'; manifest-src 'self'; worker-src 'self'; connect-src 'self' https://api.mercadopago.com https://dolarapi.com https://api.argentinadatos.com https://*.supabase.co; base-uri 'none'; form-action 'none'");
h = cambiar(h, '<title>Mis gastos</title>', `<title>Mis gastos</title>
<meta name="theme-color" content="#f8fafd">
<meta name="robots" content="noindex">
<meta name="apple-mobile-web-app-title" content="Mis gastos">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icono-180.png">
<link rel="icon" href="icono-192.png">`);
// Deja libre el borde de la cámara y la barra de abajo del iPhone.
h = cambiar(h, '</style>', `body{padding:env(safe-area-inset-top) env(safe-area-inset-right) calc(104px + env(safe-area-inset-bottom)) env(safe-area-inset-left)}
nav{padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
dialog{padding-bottom:calc(24px + env(safe-area-inset-bottom))!important}
#mas{bottom:calc(96px + env(safe-area-inset-bottom))}
main .fijo{bottom:calc(80px + env(safe-area-inset-bottom))!important}
button{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
</style>`);
fs.writeFileSync(path.join(salida, 'index.html'), h);
const partes = ['nucleo.js', 'union.js', 'iconos.js', 'dibujos.js'].map(f => ['../web/' + f, f])
  .concat(fs.readdirSync(aqui('../web/fuentes')).map(f => ['../web/fuentes/' + f, 'fuentes/' + f]))
  .concat(['puente.js', 'manifest.webmanifest', 'icono-180.png', 'icono-192.png', 'icono-512.png'].map(f => [f, f]));
partes.forEach(([de, a]) => fs.copyFileSync(aqui(de), path.join(salida, a)));
fs.writeFileSync(path.join(salida, 'sw.js'), cambiar(fs.readFileSync(aqui('sw.js'), 'utf8'), '/*ARCHIVOS*/[]', JSON.stringify(['./'].concat(partes.map(p => p[1])))));
