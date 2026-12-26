import type { BrandVariant, PriceRecord, ShoppingListItem, Purchase } from '../types';

export const UNIT_GROUPS = [
  ['Count', ['pc', 'dozen']],
  ['Weight', ['g', 'kg', 'oz', 'lb']],
  ['Volume', ['mL', 'L', 'cup', 'tbsp', 'tsp']],
  ['Packaging', ['bag', 'box', 'bottle', 'carton', 'can', 'pack', 'bunch']],
  ['Cooking', ['clove', 'slice', 'stick']],
] as const;
export type Unit = typeof UNIT_GROUPS[number][1][number];
export type Quantity = { value: number; unit: Unit };
export const ONE: Quantity = { value: 1, unit: 'pc' };
const units = new Set<string>(UNIT_GROUPS.flatMap(([, group]) => [...group]));
const plurals: Partial<Record<Unit, string>> = {
  pc: 'pcs', cup: 'cups', bag: 'bags', box: 'boxes', bottle: 'bottles', carton: 'cartons',
  can: 'cans', pack: 'packs', bunch: 'bunches', clove: 'cloves', slice: 'slices', stick: 'sticks',
};

export function quantityUnit(q: Quantity) {
  return q.value === 1 ? q.unit : plurals[q.unit] ?? q.unit;
}

export function quantityLabel(q: Quantity = ONE) {
  return q.value + ' ' + quantityUnit(q);
}

export function validQuantity(input: unknown): input is Quantity {
  const q = input as Quantity | undefined;
  return !!q && units.has(q.unit) && Number.isFinite(q.value) && q.value > 0 &&
    q.value <= 999999 && Math.round(q.value * 1000) / 1000 === q.value;
}

export function parseQuantity(input: string, unit: Unit): Quantity | undefined {
  const text = input.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(text)) return;
  const q = { value: Number(text), unit };
  return validQuantity(q) ? q : undefined;
}

export function stepQuantity(q: Quantity, step: 1 | -1) {
  const next = { ...q, value: (Math.round(q.value * 1000) + step * 1000) / 1000 };
  return validQuantity(next) ? next : q;
}

// Only fixed ratios. Package sizes, pieces vs weight and regional cup sizes are unknown.
const ratios: Partial<Record<Unit, [string, number]>> = {
  pc: ['count', 1], dozen: ['count', 12],
  g: ['mass', 1], kg: ['mass', 1000], oz: ['mass', 28.349523125], lb: ['mass', 453.59237],
  mL: ['volume', 1], L: ['volume', 1000],
};

export function inUnits(q: Quantity, unit: Unit) {
  if (q.unit === unit) return q.value;
  const from = ratios[q.unit], to = ratios[unit];
  if (from && to && from[0] === to[0]) return q.value * from[1] / to[1];
}

type Priced = Pick<ShoppingListItem, 'lastPrice' | 'requested' | 'priceUnit'>;
export function linePrice(item: Priced, purchase?: Purchase) {
  if (purchase?.total != null) return purchase.total;
  const count = inUnits(purchase?.quantity ?? item.requested ?? ONE, item.priceUnit ?? 'pc');
  if (count == null) return undefined;
  const cents = Math.round(item.lastPrice * 100 * count + 1e-8);
  return Number.isSafeInteger(cents) ? cents / 100 : undefined;
}

// Preserve a known rate when the line total was calculated, even if rounded to cents.
export function purchaseRate(item: Priced, purchase?: Purchase) {
  const purchased = purchase?.quantity ?? item.requested ?? ONE;
  const lineTotal = linePrice(item, purchase);
  if (lineTotal == null) return;
  const unit = item.priceUnit ?? 'pc';
  const count = inUnits(purchased, unit);
  if (count != null) {
    const price = purchase?.total == null ? item.lastPrice : lineTotal / count;
    return { price, priceUnit: unit, purchased, lineTotal };
  }
  // A receipt total without an actual measurement cannot establish a new unit price.
  if (item.lastPrice !== 0 && purchased.unit === (item.requested ?? ONE).unit) return;
  const priceUnit = purchased.unit === 'g' ? 'kg' : purchased.unit === 'mL' ? 'L' : purchased.unit;
  return { price: lineTotal / inUnits(purchased, priceUnit)!, priceUnit, purchased, lineTotal };
}

export function comparablePrices(history: PriceRecord[], unit: Unit = 'pc') {
  return history.filter(record => (record.priceUnit ?? 'pc') === unit);
}

export function averageRate(history: PriceRecord[], unit: Unit = 'pc', fallback = 0) {
  const records = comparablePrices(history, unit);
  return records.length ? records.reduce((sum, r) => sum + r.price, 0) / records.length : fallback;
}

export function rateAmount(price: number) {
  return '$' + price.toFixed(price > 0 && price < 0.01 ? 5 : 2);
}

export function rateLabel(price: number, unit: Unit = 'pc') {
  return rateAmount(price) + '/' + unit;
}

export function catalogRates(variants: BrandVariant[], unit: Unit = 'pc') {
  const matches = variants.filter(v => (v.priceUnit ?? 'pc') === unit);
  return {
    low: matches.length ? Math.min(...matches.map(v => v.defaultPrice)) : 0,
    average: matches.reduce((sum, v) => sum + v.averagePrice, 0) / (matches.length || 1),
  };
}
