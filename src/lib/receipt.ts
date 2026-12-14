// Interpreta el texto que el OCR leyó de una boleta chilena.
// Funciones puras: se prueban con textos reales (con los errores típicos del OCR).
import type { PayMethod } from '@/db/db';
import { normalize } from './stats';

export interface ReceiptData {
  merchant?: string;
  total?: number;
  date?: string; // 'YYYY-MM-DD'
  rut?: string;
  method?: PayMethod;
  /** Categoría sugerida por el diccionario de comercios conocidos (la del historial tiene prioridad). */
  categoryHint?: string;
  /** Qué tan seguro está del total (0..1). */
  confidence: number;
}

// ── Montos ──
// "$12.990", "12.990", "12 990", "$ 1.234.567", "12,990" (el OCR confunde punto y coma)
const AMOUNT = /\$?\s*(\d{1,3}(?:[.,\s]\d{3})+|\d{3,7})(?![\d.,]*\d)/g;

export function parseAmounts(line: string): number[] {
  const fixed = fixOcrDigits(line);
  const out: number[] = [];
  for (const m of fixed.matchAll(AMOUNT)) {
    const n = Number(m[1].replace(/[.,\s]/g, ''));
    if (Number.isFinite(n) && n > 0 && n < 100_000_000) out.push(n);
  }
  return out;
}

/** Corrige letras que el OCR lee en lugar de dígitos, solo dentro de grupos numéricos. */
function fixOcrDigits(s: string) {
  return s.replace(/[\dOoSlI|B]{1,3}(?:[.,][\dOoSlI|B]{3})+/g, (g) =>
    g.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/S/g, '5').replace(/B/g, '8'),
  );
}

// ── Total ──
const TOTAL_GOOD = /\b(total\s*a\s*pagar|monto\s*total|total\s*boleta|total\s*venta|total|tota1|t0tal|a\s*pagar)\b/;
const TOTAL_BAD = /(sub\s*-?\s*total|neto|iva|descuento|dcto|ahorro|propina|exento|vuelto|cambio|items|art[ií]culos|unidades|puntos)/;

export function findTotal(lines: string[]): { total?: number; confidence: number } {
  const norm = lines.map((l) => normalize(l));
  // 1) Línea que dice TOTAL (y no subtotal, neto, IVA…), mirando de abajo hacia arriba
  const candidates: { n: number; score: number }[] = [];
  norm.forEach((l, i) => {
    if (!TOTAL_GOOD.test(l) || TOTAL_BAD.test(l)) return;
    let amounts = parseAmounts(lines[i]);
    // a veces el monto queda en la línea siguiente
    if (!amounts.length && lines[i + 1]) amounts = parseAmounts(lines[i + 1]);
    if (!amounts.length) return;
    const n = Math.max(...amounts);
    const strong = /total\s*a\s*pagar|monto\s*total|total\s*boleta|total\s*venta/.test(l);
    candidates.push({ n, score: (strong ? 2 : 1) + i / lines.length });
  });
  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return { total: candidates[0].n, confidence: candidates[0].score >= 2 ? 0.95 : 0.85 };
  }
  // 2) Respaldo: el monto más grande de la mitad inferior (sin RUT ni fechas)
  const bottom = lines.slice(Math.floor(lines.length / 3)).filter((l) => !/rut|r\.u\.t|fono|tel|folio|n[°º]|caja|\d{2}[/-]\d{2}[/-]\d{2,4}/i.test(l));
  const all = bottom.flatMap(parseAmounts).filter((n) => n >= 100);
  if (all.length) return { total: Math.max(...all), confidence: 0.4 };
  return { confidence: 0 };
}

// ── Fecha ──
const MESES: Record<string, number> = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };

export function findDate(text: string, today = new Date()): string | undefined {
  const t = normalize(text);
  const found: Date[] = [];
  for (const m of t.matchAll(/\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2,4})\b/g)) found.push(mk(+m[3], +m[2], +m[1]));
  for (const m of t.matchAll(/\b(\d{4})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\b/g)) found.push(mk(+m[1], +m[2], +m[3]));
  for (const m of t.matchAll(/\b(\d{1,2})\s*(?:de\s*)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?\s*(?:de\s*)?(\d{2,4})\b/g)) found.push(mk(+m[3], MESES[m[2]], +m[1]));
  // Válida: existe, no es futura (con 1 día de margen) y tiene menos de 2 años
  const max = today.getTime() + 86_400_000;
  const min = today.getTime() - 2 * 365 * 86_400_000;
  const ok = found.find((d) => !Number.isNaN(d.getTime()) && d.getTime() <= max && d.getTime() >= min);
  if (!ok) return undefined;
  return `${ok.getFullYear()}-${String(ok.getMonth() + 1).padStart(2, '0')}-${String(ok.getDate()).padStart(2, '0')}`;
}
function mk(y: number, m: number, d: number) {
  const year = y < 100 ? 2000 + y : y;
  const date = new Date(year, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? date : new Date(NaN);
}

// ── RUT ──
export function findRut(text: string): string | undefined {
  const m = text.match(/\b(\d{1,2})[.,]?(\d{3})[.,]?(\d{3})\s*-\s*([\dkK])\b/);
  return m ? `${m[1]}.${m[2]}.${m[3]}-${m[4].toUpperCase()}` : undefined;
}

// ── Medio de pago ──
export function findMethod(text: string): PayMethod | undefined {
  const t = normalize(text);
  if (/\b(debito|redcompra|red compra|tarjeta de debito)\b/.test(t)) return 'debito';
  if (/\b(credito|cuotas|visa|mastercard|amex|tarjeta de credito)\b/.test(t)) return 'credito';
  if (/\b(efectivo|vuelto)\b/.test(t)) return 'efectivo';
  if (/\b(transferencia)\b/.test(t)) return 'transferencia';
  return undefined;
}

// ── Comercio ──
/** Comercios chilenos frecuentes → nombre limpio y categoría por defecto. */
export const KNOWN_MERCHANTS: [RegExp, string, string][] = [
  [/\blider\b|walmart/, 'Lider', 'supermercado'],
  [/\bjumbo\b/, 'Jumbo', 'supermercado'],
  [/\bunimarc\b/, 'Unimarc', 'supermercado'],
  [/santa\s*isabel/, 'Santa Isabel', 'supermercado'],
  [/\btottus\b/, 'Tottus', 'supermercado'],
  [/\bacuenta\b|a\s*cuenta/, 'aCuenta', 'supermercado'],
  [/\bmayorista\s*10\b|\balvi\b/, 'Mayorista', 'supermercado'],
  [/\boxxo\b/, 'OXXO', 'supermercado'],
  [/ok\s*market/, 'OK Market', 'supermercado'],
  [/\bcopec\b/, 'Copec', 'transporte'],
  [/\bshell\b|enex/, 'Shell', 'transporte'],
  [/\baramco\b|petrobras/, 'Aramco', 'transporte'],
  [/cruz\s*verde/, 'Cruz Verde', 'salud'],
  [/salcobrand/, 'Salcobrand', 'salud'],
  [/\bahumada\b/, 'Farmacias Ahumada', 'salud'],
  [/dr\.?\s*simi|similares/, 'Dr. Simi', 'salud'],
  [/falabella/, 'Falabella', 'ropa'],
  [/\bripley\b/, 'Ripley', 'ropa'],
  [/\bparis\b/, 'Paris', 'ropa'],
  [/\bh\s*&\s*m\b|\bh&m\b/, 'H&M', 'ropa'],
  [/\bsodimac\b|homecenter/, 'Sodimac', 'hogar'],
  [/\beasy\b/, 'Easy', 'hogar'],
  [/mc\s*donald|mcdonald/, "McDonald's", 'comida'],
  [/burger\s*king/, 'Burger King', 'comida'],
  [/starbucks/, 'Starbucks', 'comida'],
  [/\bjuan\s*maestro\b/, 'Juan Maestro', 'comida'],
  [/dominos|domino'?s/, "Domino's", 'comida'],
  [/\bpedidos\s*ya\b|\brappi\b|uber\s*eats/, 'Delivery', 'comida'],
  [/\bpcfactory\b|pc\s*factory/, 'PC Factory', 'tecnologia'],
  [/\bentel\b|movistar|\bwom\b|\bclaro\b/, 'Telefonía', 'cuentas'],
  [/\benel\b|cge\b/, 'Luz', 'cuentas'],
  [/aguas\s*andinas|esval|essbio/, 'Agua', 'cuentas'],
  [/metrogas|abastible|lipigas|gasco/, 'Gas', 'cuentas'],
  [/cinemark|cineplanet|cinepolis/, 'Cine', 'entretencion'],
  [/\bsuper\s*zoo\b|superzoo|club\s*de\s*perros/, 'Tienda de mascotas', 'mascotas'],
];

const NOT_MERCHANT = /(boleta|factura|electronica|electr[oó]nica|r\.?u\.?t|\brut\b|s\.?i\.?i\b|giro|direcci|av\.?\s|avenida|calle|comuna|santiago|fono|tel[eé]fono|www\.|\.cl\b|fecha|hora|caja|cajero|folio|n[°º]|local|sucursal|casa matriz|timbre|resoluci|verifique|documento|ticket|bienvenid|gracias)/;

export function findMerchant(lines: string[]): { name?: string; category?: string } {
  const whole = normalize(lines.join(' '));
  for (const [re, name, category] of KNOWN_MERCHANTS) if (re.test(whole)) return { name, category };
  // Primera línea con letras de verdad en las 6 primeras (los comercios van arriba)
  for (const raw of lines.slice(0, 6)) {
    const l = raw.trim();
    const n = normalize(l);
    if (l.length < 3 || NOT_MERCHANT.test(n)) continue;
    const letters = (l.match(/[a-záéíóúñ]/gi) ?? []).length;
    if (letters < 3 || letters / l.length < 0.5) continue;
    return { name: titleCase(l.replace(/[^\p{L}\d&' .-]/gu, '').replace(/\s+/g, ' ').replace(/\b(s\.?a\.?|spa|ltda\.?|limitada)$/i, '').trim()) };
  }
  return {};
}

function titleCase(s: string) {
  return s
    .toLowerCase()
    .split(' ')
    .map((w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
    .replace(/^./, (c) => c.toUpperCase());
}

/** Interpreta todo el texto de la boleta. */
export function parseReceipt(text: string, today = new Date()): ReceiptData {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const { total, confidence } = findTotal(lines);
  const merchant = findMerchant(lines);
  return {
    merchant: merchant.name,
    categoryHint: merchant.category,
    total,
    date: findDate(text, today),
    rut: findRut(text),
    method: findMethod(text),
    confidence,
  };
}
