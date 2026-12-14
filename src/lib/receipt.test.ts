import { describe, it, expect } from 'vitest';
import { parseReceipt, parseAmounts, findTotal, findDate, findRut, findMerchant } from './receipt';
import { suggestCategory, merchantKey } from './learn';
import type { Transaction } from '@/db/db';

const HOY = new Date(2026, 11, 14);

// Textos como los entrega el OCR de boletas reales (con sus errores)
const LIDER = `
WALMART CHILE S.A.
R.U.T.: 76.042.014-K
BOLETA ELECTRONICA N° 0004512387
SUPERMERCADO LIDER EXPRESS
AV. IRARRAZAVAL 2401 NUNOA
FECHA: 14/12/2026 HORA: 13:42
LECHE ENTERA 1L         1.090
PAN MARRAQUETA KG       2.390
QUESO GAUDA 250G        3.490
SUBTOTAL               6.970
DESCUENTO               -500
TOTAL                 $ 6.47O
REDCOMPRA DEBITO        6.470
GRACIAS POR SU COMPRA
`;

const COPEC = `
COPEC S.A.
RUT 99.520.000-7
Estacion de Servicio Las Condes
Boleta Electronica 12345
12-12-26 08:15
GASOLINA 95 25,30 L
TOTAL A PAGAR    $32.890
VISA CREDITO
`;

const ALMACEN = `
ALMACEN DONA ROSA
Calle Los Aromos 123
Boleta N° 556
13 dic 2026
Bebida 1.5L     1.800
Galletas          990
Pan              1.200
TOTAL           3.990
EFECTIVO        5.000
VUELTO          1.010
`;

const SIN_TOTAL = `
FARMACIA DEL BARRIO
Paracetamol 500mg   2.490
Vitamina C          5.990
Gracias
`;

describe('montos', () => {
  it('lee los formatos chilenos y corrige errores del OCR', () => {
    expect(parseAmounts('TOTAL $ 12.990')).toEqual([12990]);
    expect(parseAmounts('TOTAL 1.234.567')).toEqual([1234567]);
    expect(parseAmounts('TOTAL $ 6.47O')).toEqual([6470]); // O en vez de 0
    expect(parseAmounts('TOTAL 12,990')).toEqual([12990]);
    expect(parseAmounts('LITROS 25,30')).toEqual([]);
  });
});

describe('total', () => {
  it('prefiere TOTAL y descarta SUBTOTAL, descuentos y vuelto', () => {
    expect(findTotal(LIDER.split('\n')).total).toBe(6470);
    expect(findTotal(ALMACEN.split('\n')).total).toBe(3990);
  });
  it('TOTAL A PAGAR tiene máxima confianza', () => {
    const r = findTotal(COPEC.split('\n'));
    expect(r.total).toBe(32890);
    expect(r.confidence).toBeGreaterThan(0.9);
  });
  it('sin la palabra TOTAL usa el monto mayor, con poca confianza', () => {
    const r = findTotal(SIN_TOTAL.split('\n').filter(Boolean));
    expect(r.total).toBe(5990);
    expect(r.confidence).toBeLessThan(0.5);
  });
});

describe('fecha, RUT y comercio', () => {
  it('fechas en varios formatos, descartando futuras o muy antiguas', () => {
    expect(findDate('FECHA: 14/12/2026', HOY)).toBe('2026-12-14');
    expect(findDate('12-12-26 08:15', HOY)).toBe('2026-12-12');
    expect(findDate('13 dic 2026', HOY)).toBe('2026-12-13');
    expect(findDate('2026-11-30', HOY)).toBe('2026-11-30');
    expect(findDate('vence 01/01/2030', HOY)).toBeUndefined();
    expect(findDate('31/02/2026', HOY)).toBeUndefined();
  });
  it('RUT con o sin puntos', () => {
    expect(findRut('R.U.T.: 76.042.014-K')).toBe('76.042.014-K');
    expect(findRut('RUT 99520000-7')).toBe('99.520.000-7');
  });
  it('reconoce comercios conocidos y si no, la primera línea con nombre', () => {
    expect(findMerchant(LIDER.split('\n'))).toEqual({ name: 'Lider', category: 'supermercado' });
    expect(findMerchant(COPEC.split('\n')).name).toBe('Copec');
    expect(findMerchant(ALMACEN.split('\n').filter(Boolean)).name).toBe('Almacen Dona Rosa');
  });
});

describe('boleta completa', () => {
  it('Lider: todo detectado', () => {
    expect(parseReceipt(LIDER, HOY)).toMatchObject({ merchant: 'Lider', total: 6470, date: '2026-12-14', method: 'debito', categoryHint: 'supermercado' });
  });
  it('Copec: crédito y transporte', () => {
    expect(parseReceipt(COPEC, HOY)).toMatchObject({ merchant: 'Copec', total: 32890, date: '2026-12-12', method: 'credito', categoryHint: 'transporte' });
  });
  it('almacén de barrio: efectivo', () => {
    expect(parseReceipt(ALMACEN, HOY)).toMatchObject({ merchant: 'Almacen Dona Rosa', total: 3990, date: '2026-12-13', method: 'efectivo' });
  });
});

describe('categorización que aprende', () => {
  let n = 0;
  const tx = (note: string, categoryId: string, date = '2026-12-01'): Transaction => ({
    id: String(n++), type: 'expense', amount: 1000, categoryId, date, note, method: 'debito', createdAt: 0, updatedAt: 0,
  });
  it('clave del comercio sin números, tildes ni cuotas', () => {
    expect(merchantKey('Almacén Doña Rosa (2/6)')).toBe('almacen dona rosa');
    expect(merchantKey('LIDER EXPRESS 123')).toBe('lider express');
  });
  it('usa la categoría que elegiste antes para ese comercio', () => {
    const hist = [tx('Almacén Doña Rosa', 'supermercado'), tx('Almacen dona rosa', 'comida'), tx('Almacén Doña Rosa', 'comida')];
    expect(suggestCategory('ALMACEN DONA ROSA', hist, undefined, HOY)).toMatchObject({ categoryId: 'comida', count: 2, source: 'historial' });
  });
  it('lo reciente pesa más que lo antiguo', () => {
    const hist = [tx('Copec', 'transporte', '2025-01-01'), tx('Copec', 'transporte', '2025-02-01'), tx('Copec', 'comida', '2026-12-10')];
    expect(suggestCategory('Copec', hist, 'transporte', HOY)?.categoryId).toBe('comida');
  });
  it('sin historial usa el diccionario', () => {
    expect(suggestCategory('Lider', [], 'supermercado', HOY)).toMatchObject({ categoryId: 'supermercado', source: 'diccionario' });
    expect(suggestCategory('Desconocido', [], undefined, HOY)).toBeUndefined();
  });
});
