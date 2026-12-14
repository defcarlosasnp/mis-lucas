// Copia el motor de OCR (Tesseract) y el idioma español a public/ocr para que funcione
// sin internet y sin depender de un CDN. Se ejecuta antes de `dev` y `build`.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'ocr');
mkdirSync(out, { recursive: true });

const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // Variantes del núcleo (WebAssembly) solo con LSTM: la librería elige la que el equipo soporta
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  // Español, modelo "best_int": buena precisión y solo ~2 MB
  ['node_modules/@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz', 'spa.traineddata.gz'],
];

for (const [from, to] of files) {
  const src = join(root, from);
  if (!existsSync(src)) {
    console.error(`Falta ${from}. ¿Ejecutaste npm install?`);
    process.exit(1);
  }
  copyFileSync(src, join(out, to));
}
console.log(`OCR listo en public/ocr (${files.length} archivos)`);
