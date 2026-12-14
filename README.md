<p align="center"><img src="public/icon.svg" width="88" alt="" /></p>

<h1 align="center">Mis Lucas</h1>

<p align="center">
  <b>Finanzas personales para Chile: gastos, cuotas, cuentas y boletas en tu bolsillo.</b><br />
  Funciona sin conexión, se instala como app y sincroniza entre tus dispositivos.
</p>

<p align="center">
  <a href="https://defcarlosasnp.github.io/mis-lucas/"><b>▶ Probar la web</b></a> ·
  <a href="https://github.com/defcarlosasnp/mis-lucas/releases/latest"><b>📱 Descargar APK</b></a> ·
  <a href="https://defcarlosasnp.github.io/portafolio/">Portafolio</a>
</p>

<p align="center">
  <img src="docs/capturas/movil-inicio.png" width="200" alt="Resumen del mes" />
  <img src="docs/capturas/movil-boleta.png" width="200" alt="Boleta escaneada" />
  <img src="docs/capturas/movil-cuotas.png" width="200" alt="Compras en cuotas" />
  <img src="docs/capturas/movil-presupuesto.png" width="200" alt="Presupuesto" />
</p>

<p align="center"><img src="docs/capturas/escritorio.png" width="820" alt="Vista de escritorio" /></p>

> Para probarla rápido: abre la web y toca **"Probar con datos de ejemplo"** (6 meses de movimientos,
> cuentas y cuotas ficticias).

## Funciones

**Día a día**
- **Registrar en segundos**: teclado numérico, montos rápidos, categoría, fecha, nota y medio de pago.
- **Escanear boletas**: foto o galería → se lee **en el dispositivo** (Tesseract.js, la imagen no sale del
  teléfono) y completa monto, fecha, comercio, RUT y medio de pago. Reconoce comercios chilenos (Lider,
  Jumbo, Copec, Cruz Verde…) y la **categoría se aprende** de lo que elegiste antes para cada comercio.
- **Movimientos** agrupados por día, búsqueda sin tildes, filtros, edición y borrado con "Deshacer".

**Planificación**
- **Presupuesto** total y por categoría (amarillo al 80 %, rojo al pasarse), cuánto puedes gastar por día
  y límites sugeridos con el promedio de tus últimos 3 meses.
- **Proyección realista** del mes: gasto variable a tu ritmo + cuotas y cuentas fijas.
- **Compras en cuotas** (con o sin interés): cada cuota aparece en su mes; deuda total, lo comprometido a
  12 meses y cuándo terminas de pagar.
- **Cuentas del hogar** mensuales, semestrales y anuales (luz, arriendo, permiso de circulación, SOAP…),
  con **recordatorios** como notificación del sistema en Android.
- **UF, dólar, euro y UTM** del día (mindicador.cl) con conversor, disponibles sin conexión.

**Tus datos**
- **Sin conexión** (PWA + IndexedDB) y **sincronización** opcional con Supabase entre web y celular.
- **Respaldo** en un archivo y restauración (combinar o reemplazar).
- **Exportar a Excel** con formato: movimientos, resumen mensual, categorías, cuotas y cuentas.
- Modo claro/oscuro, vista de escritorio con menú lateral y atajo **N** para un movimiento nuevo.

## Cómo correrla

Requisitos: [Node.js](https://nodejs.org) 20 o superior.

```bash
npm install
npm run dev        # http://localhost:5180
npm test           # pruebas de cálculos y base de datos
npm run build      # versión final en dist/ (con service worker)
npm run preview    # sirve dist/ para probar la PWA
```

Para probarla en tu teléfono en la misma red wifi, usa la dirección "Network" que muestra `npm run dev`.

## App de Android (Capacitor)

Cada push a `main` compila la APK en GitHub Actions y la publica en
[Releases](https://github.com/defcarlosasnp/mis-lucas/releases/latest): descárgala desde el teléfono
e instálala. Las versiones nuevas se instalan encima y conservan los datos (están firmadas con la clave
de prueba `android/app/mislucas-prueba.keystore`, que **no** sirve para publicar en Google Play).

Para compilarla tú mismo necesitas Android Studio (JDK 21 incluido):

```bash
npm run build
npx cap sync android
npx cap open android   # luego Run ▶ con tu teléfono conectado por USB
```

## Sincronización con Supabase (opcional)

Sin configurar nada, la app funciona solo en el dispositivo. Para activar las cuentas:

1. Crea un proyecto gratis en [supabase.com](https://supabase.com).
2. **SQL Editor** → pega [`supabase/migrations/20261214000000_mis_lucas_sync.sql`](supabase/migrations/20261214000000_mis_lucas_sync.sql) → **Run**.
3. **Authentication → URL Configuration**: *Site URL* = `https://defcarlosasnp.github.io/mis-lucas/`
   (y agrega `http://localhost:5180` en *Redirect URLs* para desarrollo).
4. **Project Settings → API**: copia la *Project URL* y la clave *anon / publishable*.
5. Pon la URL y la clave pública en `.env.production` (ya está configurado para el proyecto de
   Mis Lucas). Para desarrollo local, copia `.env.example` como `.env.local`.

La clave *anon* es pública por diseño: cada usuario solo puede leer y escribir sus propias filas gracias
a las políticas RLS de la migración.

**Cómo funciona** (`src/sync/engine.ts`): los cambios locales se marcan con `_ts` mediante hooks de Dexie,
los borrados se anotan en una cola, y cada sincronización sube lo cambiado (función `push_records`,
que solo acepta cambios más recientes) y baja lo nuevo del servidor (`server_at`). Se sincroniza al abrir
la app, al hacer cambios, cada minuto y al recuperar la conexión.

## Publicación automática

| Flujo | Qué hace |
|---|---|
| `.github/workflows/web.yml` | Pruebas + build + GitHub Pages (Settings → Pages → Source: GitHub Actions) |
| `.github/workflows/android.yml` | Pruebas + APK firmada + Release descargable |

## Stack

| Parte | Tecnología |
|---|---|
| Lenguaje | TypeScript |
| Interfaz | React 19 + Vite |
| Estilos | Tailwind CSS 4 + componentes al estilo shadcn/ui (`src/components/ui`) |
| Base de datos local | IndexedDB con Dexie.js (`useLiveQuery` actualiza la pantalla sola) |
| Gráficos | Recharts |
| Formularios | React Hook Form + Zod |
| Fechas | date-fns (en español) |
| PWA | vite-plugin-pwa (Workbox) |
| App nativa | Capacitor 8 (Android) + notificaciones locales |
| Nube (opcional) | Supabase: Auth + Postgres con RLS |
| OCR | Tesseract.js 7 + modelo español (servidos desde `public/ocr`, sin CDN) |
| Excel | ExcelJS (se carga solo al exportar) |
| Pruebas | Vitest + fake-indexeddb; Playwright para revisar la interfaz |

## Estructura

```
src/
  db/                esquema de Dexie, operaciones y categorías por defecto
  lib/stats.ts       totales, categorías, meses, presupuestos y ritmo de gasto
  lib/commitments.ts cuotas, cuentas del hogar y proyección del mes
  lib/receipt.ts     interpretación de boletas chilenas (total, fecha, RUT, comercio)
  lib/learn.ts       categoría sugerida según tu historial
  lib/ocr.ts         lectura de imágenes con Tesseract.js
  lib/backup.ts      respaldo y restauración
  lib/excel.ts       exportación a Excel
  lib/notify.ts      recordatorios nativos
  sync/              sincronización con Supabase (motor primero-local)
  components/        formulario, escáner, UI base, sincronización, datos
  pages/             Inicio, Movimientos, Cuentas, Presupuesto, Ajustes
supabase/migrations/ esquema y seguridad (RLS) de la nube
android/             proyecto nativo (Capacitor)
```

## Hoja de ruta

- [x] **Etapa 1** — Base: movimientos, categorías, presupuestos, panel, sin conexión
- [x] **Etapa 2** — Cuotas, cuentas del hogar con recordatorios, UF/UTM/dólar, app de Android
- [x] **Etapa 3** — Escanear boletas (Tesseract.js en el teléfono) y categorización que aprende
- [x] **Etapa 4** — Respaldo/restauración, exportar a Excel, carga por partes, vista previa al compartir

Pruebas: `npm test` ejecuta 65 pruebas (cálculos, base de datos, sincronización entre dos equipos,
lectura de boletas, respaldo y Excel).

---

Hecha por [Carlos Calderón](https://defcarlosasnp.github.io/portafolio/) con apoyo de Claude.
