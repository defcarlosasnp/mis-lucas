// Lectura de boletas con Tesseract.js, 100% en el dispositivo (la imagen no sale del teléfono).
// El motor y el idioma español se sirven desde /ocr (copiados por scripts/copy-ocr.mjs).
import type { Worker } from 'tesseract.js';

let workerPromise: Promise<Worker> | null = null;
let progressFn: ((p: number, stage: string) => void) | null = null;

const STAGES: Record<string, string> = {
  'loading tesseract core': 'Preparando el lector',
  'initializing tesseract': 'Preparando el lector',
  'loading language traineddata': 'Cargando español',
  'initializing api': 'Preparando el lector',
  'recognizing text': 'Leyendo la boleta',
};

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, OEM, PSM } = await import('tesseract.js');
      const base = new URL('ocr/', document.baseURI).href;
      const w = await createWorker('spa', OEM.LSTM_ONLY, {
        workerPath: `${base}worker.min.js`,
        corePath: base,
        langPath: base,
        gzip: true,
        logger: (m) => progressFn?.(m.progress ?? 0, STAGES[m.status] ?? 'Leyendo la boleta'),
      });
      // Bloques de texto en una columna (como una boleta) y respetar espacios entre columnas
      await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN, preserve_interword_spaces: '1' });
      return w;
    })().catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

/**
 * Prepara la foto: tamaño adecuado para el OCR, escala de grises y contraste estirado
 * (las boletas térmicas suelen verse grises y desteñidas).
 */
export async function preprocess(file: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const target = 1600;
  const scale = Math.min(2, target / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  // Escala de grises + histograma para recortar el 1 % más oscuro y el más claro
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = g;
    hist[g | 0]++;
  }
  const total = w * h;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.01; hi--);
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export interface OcrResult {
  text: string;
  confidence: number; // 0..100 según Tesseract
}

export async function readReceipt(file: Blob, onProgress?: (p: number, stage: string) => void): Promise<OcrResult> {
  progressFn = onProgress ?? null;
  try {
    onProgress?.(0, 'Mejorando la imagen');
    const canvas = await preprocess(file);
    const worker = await getWorker();
    const { data } = await worker.recognize(canvas);
    return { text: data.text, confidence: data.confidence };
  } finally {
    progressFn = null;
  }
}
