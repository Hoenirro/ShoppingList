import { productKey } from './dictionary';
import { ONE, validQuantity } from './quantity';
export const SHOPLIST_FORMAT_VERSION = 2;
export const MAX_BYTES = 1024 * 1024;

export function parseShoplist(content: string) {
  const invalid = new Error('Choose a valid .shoplist file.');
  if (content.length > MAX_BYTES) throw invalid;
  let data;
  try { data = JSON.parse(content.trim()); } catch { throw invalid; }
  if (data?.version > SHOPLIST_FORMAT_VERSION) {
    throw new Error('Please update the app to import this newer list.');
  }
  if (![1, 2].includes(data?.version) || !Array.isArray(data.list?.items) ||
      data.list.items.length > 2000) throw invalid;
  function field(value: unknown) {
    if (typeof value !== 'string' || !value.trim() || value.length > 512) throw invalid;
    return value.trim();
  }
  const name = field(data.list.name);
  const names = new Set<string>();
  const items = (data.list.items as unknown[]).map(value => {
    if (!value || typeof value !== 'object') throw invalid;
    const item = value as Record<string, unknown>;
    const name = field(item.name);
    const key = productKey(name);
    if (names.has(key)) throw new Error('This file contains duplicate products.');
    names.add(key);
    const requested = item.requested === undefined ? ONE : item.requested;
    if (!validQuantity(requested)) throw invalid;
    return {
      name, requested: { value: requested.value, unit: requested.unit },
      brand: item.brand == null || item.brand === '' ? 'no-brand' : field(item.brand),
      category: item.category == null || item.category === '' ? undefined : field(item.category),
    };
  });
  return { name, items };
}
