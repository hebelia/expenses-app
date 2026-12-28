/**
 * Formas y personaje de la app. Todo es SVG hecho aquí: no se descarga nada.
 * "Moni" es la moneda que acompaña y reacciona a lo que pasa.
 */
const Dibujos = (function () {
  /** Forma redondeada de "n" pétalos dentro de un cuadro de 100. */
  function petalos(n, hondo, giro = 0) {
    const p = [];
    for (let i = 0; i < 120; i++) {
      const t = i / 120 * Math.PI * 2, r = 48 * (1 - hondo + hondo * Math.cos(n * t));
      p.push((50 + r * Math.sin(t + giro)).toFixed(1) + ' ' + (50 - r * Math.cos(t + giro)).toFixed(1));
    }
    return 'M' + p.join('L') + 'Z';
  }
  const FORMAS = [petalos(4, .1, Math.PI / 4), petalos(8, .05), petalos(5, .07), petalos(12, .035), petalos(6, .06), petalos(3, .08), petalos(1, 0)];
  const forma = (i, clase = '') => `<svg class="forma ${clase}" viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="${FORMAS[i % FORMAS.length]}"/></svg>`;

  const CARA = {
    feliz: '<path d="M47 62q13 13 26 0" fill="none"/>', saluda: '<path d="M48 60q12 17 24 0z" fill="#8c1d18"/>', fiesta: '<path d="M46 59q14 20 28 0z" fill="#8c1d18"/>',
    piensa: '<path d="M53 64q8 4 15-2" fill="none"/>', uy: '<path d="M52 67q8-8 16 0" fill="none"/>',
  };
  const OJOS = {
    normal: '<g class="ojos" fill="#3c2a00" stroke="none"><ellipse cx="48" cy="50" rx="3.6" ry="5"/><ellipse cx="72" cy="50" rx="3.6" ry="5"/></g>',
    fiesta: '<path d="M43 51q5-7 10 0M67 51q5-7 10 0" fill="none"/>',
    piensa: '<g class="ojos" fill="#3c2a00" stroke="none"><ellipse cx="51" cy="47" rx="3.6" ry="5"/><ellipse cx="75" cy="47" rx="3.6" ry="5"/></g>',
  };
  const BRAZOS = {
    feliz: 'M22 62q-10 6-8 16M98 62q10 6 8 16', saluda: 'M22 62q-10 6-8 16M97 56q12-6 10-22', fiesta: 'M23 54q-12-6-11-20M97 54q12-6 11-20',
    piensa: 'M22 62q-10 6-8 16M98 64q6 14-18 12', uy: 'M22 62q-8 8-4 16M98 62q8 8 4 16',
  };
  const EXTRA = {
    fiesta: '<path d="M46 17 60-6 72 15z" fill="#4285f4" stroke="none"/><circle cx="60" cy="-6" r="5" fill="#ea4335" stroke="none"/><path d="M52 8l15-3" stroke="#fff" stroke-width="4"/>',
    piensa: '<g fill="#4285f4" stroke="none"><circle cx="100" cy="24" r="4"/><circle cx="109" cy="10" r="6"/></g>',
  };
  /** animo: feliz, saluda, fiesta, piensa o uy. */
  const moni = (animo = 'feliz', tamano = 96) => `<svg class="moni" width="${tamano}" height="${tamano}" viewBox="0 -14 120 128" aria-hidden="true"><g stroke="#3c2a00" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M48 90v13M72 90v13" stroke="#b06000" stroke-width="5"/><path d="M41 106h9M70 106h9" stroke="#ea4335" stroke-width="9"/>
    <path d="${BRAZOS[animo]}" fill="none" stroke="#b06000" stroke-width="5"/>
    <g stroke="none"><path fill="#fbbc04" transform="translate(16 10) scale(.88)" d="${petalos(10, .04)}"/><circle cx="60" cy="54" r="32" fill="#fdd663"/><circle cx="40" cy="61" r="5" fill="#fa7b17" opacity=".45"/><circle cx="80" cy="61" r="5" fill="#fa7b17" opacity=".45"/></g>
    ${OJOS[animo] || OJOS.normal}${CARA[animo]}${EXTRA[animo] || ''}</g></svg>`;

  /** Barra con ondas: "lleno" va de 0 a 1. */
  function onda(lleno, ancho = 300) {
    const hasta = Math.max(6, Math.min(1, lleno) * (ancho - 8));
    let d = 'M4 10';
    for (let x = 4; x < hasta; x += 2) d += 'L' + x + ' ' + (10 + Math.sin(x / 7) * 4).toFixed(1);
    return `<svg class="onda" viewBox="0 0 ${ancho} 20" aria-hidden="true"><path d="M${Math.min(ancho - 4, hasta + 12)} 10H${ancho - 4}" stroke="currentColor" opacity=".25"/><path d="${d}" stroke="currentColor" fill="none"/></svg>`;
  }

  /** Medalla con su avance alrededor. */
  function medalla(icono, avance, color) {
    const largo = 2 * Math.PI * 44;
    return `<span class="medalla ${color} ${avance >= 1 ? 'lista' : ''}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="var(--line)" stroke-width="7"/><circle cx="50" cy="50" r="44" fill="none" stroke="var(--c)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(largo * avance).toFixed(1)} 999" transform="rotate(-90 50 50)" ${avance ? '' : 'opacity="0"'}/><path transform="translate(17 17) scale(.66)" fill="${avance >= 1 ? 'var(--c)' : 'var(--alto)'}" d="${FORMAS[3]}"/></svg>${icono}</span>`;
  }

  function confeti() {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const caja = document.createElement('div');
    caja.className = 'confeti';
    caja.setAttribute('aria-hidden', 'true');
    const colores = ['#4285f4', '#ea4335', '#fbbc04', '#34a853', '#a142f4', '#fa7b17'];
    for (let i = 0; i < 36; i++) {
      const p = document.createElement('i'), a = Math.random() * Math.PI * 2, f = 90 + Math.random() * 190;
      p.style.cssText = `background:${colores[i % 6]};border-radius:${i % 3 ? '3px' : '50%'};--x:${(Math.cos(a) * f).toFixed()}px;--y:${(Math.sin(a) * f - 90).toFixed()}px;--g:${(Math.random() * 720).toFixed()}deg;animation-delay:${(Math.random() * 90).toFixed()}ms`;
      caja.appendChild(p);
    }
    document.body.appendChild(caja);
    setTimeout(() => caja.remove(), 1500);
  }
  return { forma, moni, onda, medalla, confeti };
})();
