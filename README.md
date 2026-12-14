# Mis Lucas

Finanzas personales para el día a día, pensada para Chile. Se instala en el teléfono como una
app (PWA), funciona **sin conexión** y los datos se quedan solo en tu dispositivo.

> Estado: **Etapa 1** — movimientos, categorías, presupuestos, panel con gráficos y modo sin conexión.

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
- [ ] **Etapa 2** — Compras en cuotas (calendario de lo comprometido), cuentas del hogar con
      recordatorios, UF/UTM/dólar del día (mindicador.cl)
- [ ] **Etapa 3** — Escanear boletas (Tesseract.js en el teléfono) y categorización que aprende
- [ ] **Etapa 4** — Respaldo/restauración, exportar a Excel (ExcelJS), pulido para el portafolio
