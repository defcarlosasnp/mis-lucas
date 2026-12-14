# Mis Lucas — contexto para Claude

App de finanzas personales para Chile (PWA sin conexión), proyecto de portafolio del autor
(otros proyectos: Bibli, AnatoMed 3D, SoloTCG, Ecos de Hierro). Responde siempre en español.

## Comandos
- `npm run dev` (puerto 5180) · `npm test` · `npx tsc --noEmit -p .` · `npm run build` · `npm run preview`

## Reglas
- Montos en CLP como **enteros**. Formatear siempre con `formatCLP` / `formatNumber` (`src/lib/money.ts`).
- Fechas guardadas como texto local `YYYY-MM-DD`; meses como `YYYY-MM` (`src/lib/dates.ts`). No usar `toISOString()` para fechas locales (cambia el día por la zona horaria).
- La lógica de cálculo va en funciones puras en `src/lib/stats.ts`, con pruebas en `stats.test.ts`.
- Acceso a datos en `src/db/repo.ts`; los componentes leen con `useLiveQuery` (hooks en `src/hooks/data.ts`).
- Si cambias el esquema de Dexie, agrega una nueva `version()` en `src/db/db.ts`; nunca edites la versión 1.
- Componentes base en `src/components/ui` (estilo shadcn, código propio). Colores por tokens CSS en `src/index.css` (claro y oscuro).
- Los datos nunca salen del dispositivo, salvo APIs públicas sin datos personales (p. ej. mindicador.cl).
- Revisar la interfaz en un viewport de teléfono (iPhone 13) en modo claro y oscuro.

- Android con Capacitor 8 (`android/`). Tras cambiar la web: `npm run build && npx cap sync android`. Las APK de prueba se firman con `android/app/mislucas-prueba.keystore` para poder actualizar sin perder datos.
- Commits a nombre del autor: `Carlos Calderón <87336607+defcarlosasnp@users.noreply.github.com>`.
- CI: `.github/workflows/web.yml` (GitHub Pages) y `android.yml` (APK en Releases).

- Sincronización: `src/sync/engine.ts` (lógica, probada con un servidor falso), `src/sync/supabase.ts` (cliente), `src/sync/store.ts` (sesión y estado). Cada tabla sincronizada usa `_ts` (último cambio) y `_r` (vino de la nube). Tabla nueva que deba sincronizarse → agregarla a `SYNC_TABLES` y al `check` de la migración SQL. `settings` NO se sincroniza.
- Supabase se configura con `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (`.env.production` versionado con la clave pública; `.env.local` para desarrollo); sin ellas la app funciona solo en local.

- Boletas: `src/lib/receipt.ts` (interpreta el texto, funciones puras con pruebas), `src/lib/ocr.ts` (preprocesado + Tesseract), `src/lib/learn.ts` (sugerencia de categoría desde el historial). Los archivos del OCR se copian a `public/ocr` con `scripts/copy-ocr.mjs` (predev/prebuild; carpeta ignorada en git).

## Estado
- Etapa 1 lista: movimientos, categorías, presupuestos (total y por categoría), panel con gráficos, búsqueda, tema, datos de ejemplo, PWA sin conexión.
- Etapa 2 lista: cuotas (`plans`, transacciones con `planId`), cuentas del hogar (`bills`, pagos con `billId`), recordatorios nativos (`src/lib/notify.ts`), indicadores de mindicador.cl, proyección fijo/variable, Capacitor + CI.
- Extra: cuentas semestrales/anuales (`frequency`, `dueMonth`), vista de escritorio con menú lateral, sincronización con Supabase.
- Etapa 3 lista: escaneo de boletas con OCR local y categorización que aprende.
- Etapa 4 lista: respaldo (`src/lib/backup.ts`), Excel (`src/lib/excel.ts`, ExcelJS con import dinámico), guardar archivos (`src/lib/files.ts`: descarga en web, Compartir en Android), páginas con React.lazy, capturas en `docs/capturas` y `public/og-image.jpg`.
