<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/portada-dark.png">
  <img src="docs/portada-light.png" alt="Mis gastos: tus gastos de Mercado Pago, ordenados solos">
</picture>

<h3 align="center"><a href="https://github.com/hebelia/expenses-app/raw/main/instalador/mis-gastos-1.0-beta4.apk">⬇️ Descargar para Android</a></h3>
<p align="center">Gratis · Android 8 o más nuevo · Versión beta</p>

**Mis gastos** lee tu cuenta de Mercado Pago (Argentina) y ordena tus gastos e ingresos. No tienes que anotar ni exportar nada.

## Qué hace

- 🔄 **Lee sola** tus movimientos, más o menos cada hora.
- 🏷️ **Los ordena por categoría.** Si no reconoce uno, lo resuelves como un juego de cartas.
- 🏅 **Te da medallas** cuando ordenas todo, cuidas tus límites o gastas menos.
- 📄 **También importa** el reporte de Mercado Pago en CSV.
- 📊 **Te muestra cómo vienes** en el mes, el año o las fechas que elijas.
- 💡 **Te da consejos** y avisa si te acercas a un límite.
- 💵 **Pasa tu sueldo en dólares a pesos** una vez por mes, con el dólar cripto. Es una estimación.
- 🐷 **Sigue tu ahorro** y tu avance hacia una meta.
- 👥 **Divide gastos** a medias, según los ingresos o como prefieras.
- 🌗 **Modo claro y oscuro.**

| Inicio | Ingresos | Compartido | Preguntas |
|:---:|:---:|:---:|:---:|
| <img src="docs/resumen-light.png" width="200" alt="Resumen del mes con gráfico"> | <img src="docs/ingresos-light.png" width="200" alt="Sueldo en dólares pasado a pesos"> | <img src="docs/compartido-dark.png" width="200" alt="Gastos divididos con otra persona, en modo oscuro"> | <img src="docs/preguntas-dark.png" width="200" alt="Pregunta para ordenar un gasto, en modo oscuro"> |

<p align="center"><sub>Los datos de las imágenes son inventados.</sub></p>

## Cómo instalarla

1. En tu Android, toca **[Descargar](https://github.com/hebelia/expenses-app/raw/main/instalador/mis-gastos-1.0-beta4.apk)**.
2. Abre el archivo y toca **Instalar**. Android avisa que no conoce la app porque no viene de Google Play.
3. Toca **Probar con datos inventados** para conocerla sin conectar nada.

Después **se actualiza desde la app**. La primera vez, Android te pide permiso.

> La versión para iPhone está en preparación.

## Cómo conectar tu cuenta

1. Entra en [tus aplicaciones de Mercado Pago](https://www.mercadopago.com.ar/developers/panel/app) y crea una.
2. Abre **Credenciales → Producción** y copia el **Access Token**.
3. Pégalo en la app y toca **Conectar**.

> [!WARNING]
> El Access Token da acceso a tu cuenta. No lo compartas ni lo publiques. Pégalo solo en la app, descargada desde aquí.

## Tu privacidad

- **Tus datos quedan en tu móvil.** No hay servidor propio, publicidad ni seguimiento.
- **Tu clave se guarda cifrada** con el sistema de seguridad de Android.
- **La app solo consulta.** No puede pagar ni transferir: el [código](app/android/app/src/main/java/ar/misgastos/app/MercadoPago.java) lo bloquea.
- Se conecta únicamente a **Mercado Pago**, para leer; a **GitHub**, para buscar versiones nuevas; y a [DolarApi](https://dolarapi.com) y [ArgentinaDatos](https://argentinadatos.com), para saber el valor del dólar. A estos dos no les manda ningún dato tuyo.
- Solo instala versiones con **la misma firma** que la original.

<details>
<summary><b>Para quien programa</b></summary>

<br>

| Carpeta | Qué hay |
|---|---|
| `app/web` | Pantallas y cálculos, en HTML y JavaScript sin dependencias |
| `app/android` | La app de Android, en Java |
| `app/iphone` | La versión web para iPhone. `node app/iphone/armar.js docs` la arma en `docs` |
| `app/pruebas` | Pruebas y demo con datos inventados |
| `instalador` | Instaladores y `version.json`, que la app consulta para actualizarse |

```bash
node --test app/pruebas/nucleo.test.js         # pruebas
node app/pruebas/armar-demo.js demo.html       # demo para el navegador
cd app/android && gradle assembleDebug         # app de pruebas (JDK 17, SDK de Android 36, Gradle 8.14)
```

Las letras y los iconos son [Google Sans Flex](app/web/fuentes/LICENCIA-GoogleSansFlex.txt) (OFL 1.1) y [Material Symbols](app/web/fuentes/LICENCIA-MaterialSymbols.txt) (Apache 2.0).

</details>

---

<sub>Proyecto personal e independiente. No tiene relación con Mercado Pago ni con Google.</sub>
