# Mis Lucas

Finanzas personales para el día a día, pensada para Chile. Se instala en el teléfono como una
app (PWA), funciona **sin conexión** y los datos se quedan solo en tu dispositivo.

> Estado: **Etapa 2+** — cuotas, cuentas (mensuales, semestrales y anuales) con recordatorios, UF/UTM/dólar,
> app de Android y sincronización entre dispositivos con Supabase.
>
> - Web: https://defcarlosasnp.github.io/mis-lucas/
> - APK de Android: https://github.com/defcarlosasnp/mis-lucas/releases/latest

## Funciones

- **Registrar gastos e ingresos** en segundos: teclado numérico, montos rápidos (+1.000, +5.000…),
  categoría, fecha, nota y medio de pago (débito, crédito, efectivo, transferencia).
- **Panel del mes**: saldo, ingresos y gastos, gasto por categoría (dona), últimos 6 meses (barras)
  y últimos movimientos.
- **Presupuesto**: límite mensual total y por categoría, con barra que cambia a amarillo al 80 % y a
  rojo al pasarse, cuánto puedes gastar por día y proyección a fin de mes. Sugiere límites con el
  promedio de tus últimos 3 meses.
- **Movimientos**: agrupados por día, búsqueda sin tildes, filtros por tipo y categoría, edición y
  borrado con "Deshacer".
- **Categorías** personalizables (nombre, ícono y color) y archivables sin perder el historial.
- Modo claro, oscuro o según el sistema.
- **Compras en cuotas**: registras la compra una vez (con o sin interés) y cada cuota aparece en su mes.
  Muestra la deuda total, lo comprometido de los próximos 12 meses y cuándo terminas de pagar.
- **Cuentas del hogar** (luz, agua, internet, arriendo…): vencimientos del mes, "Pagar" con un toque y
  **recordatorios** como notificación del sistema en la app de Android.
- **Indicadores** UF, dólar, euro y UTM del día (mindicador.cl) con conversor; funcionan sin conexión
  con los últimos valores descargados.
- **Proyección realista**: separa el gasto variable (a tu ritmo actual) de cuotas y cuentas fijas.
- **Escanear boletas**: foto o galería → se lee **en el dispositivo** (Tesseract.js, sin enviar la imagen)
  y completa monto, fecha, comercio y medio de pago. Reconoce comercios chilenos frecuentes (Lider, Jumbo,
  Copec, Cruz Verde…) y la **categoría se aprende** de lo que elegiste antes para ese comercio.
- **Pagos anuales y semestrales**: permiso de circulación, SOAP, revisión técnica, contribuciones…
- **Cuenta y sincronización** (Supabase): tus datos en la web y en el celular. "Primero local": la app
  funciona sin conexión y sincroniza al volver; si un dato cambió en dos equipos, gana el más reciente.
- **Datos de ejemplo** de 6 meses para probarla o mostrarla en el portafolio.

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
| Pruebas | Vitest + fake-indexeddb; Playwright para revisar la interfaz |

## Estructura

```
src/
  db/db.ts           esquema de Dexie (movimientos, categorías, presupuestos, ajustes)
  db/repo.ts         operaciones: guardar, editar, borrar, datos de ejemplo
  db/seed.ts         categorías por defecto
  lib/stats.ts       cálculos puros: totales, por categoría, por mes, presupuestos, ritmo
  lib/money.ts       formato y lectura de pesos chilenos
  lib/dates.ts       meses y días en español
  components/        formulario, íconos de categoría, filas, selector de mes, UI base
  pages/             Inicio, Movimientos, Presupuesto, Ajustes
```

## Hoja de ruta

- [x] **Etapa 1** — Base: movimientos, categorías, presupuestos, panel, sin conexión
- [x] **Etapa 2** — Cuotas, cuentas del hogar con recordatorios, UF/UTM/dólar, app de Android
- [x] **Etapa 3** — Escanear boletas (Tesseract.js en el teléfono) y categorización que aprende
- [ ] **Etapa 4** — Respaldo/restauración, exportar a Excel (ExcelJS), pulido para el portafolio
