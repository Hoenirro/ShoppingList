import type { ActiveSession, ShoppingListItem, MasterItem } from '../types';

export const itemKey = (item: Pick<ShoppingListItem, 'masterItemId' | 'variantIndex'>) =>
  `${item.masterItemId}_${item.variantIndex}`;

export function restorePrices(session: ActiveSession) {
  const prices = { ...session.itemPrices };
  for (const item of session.items) {
    if (item.price != null) prices[itemKey(item)] ??= item.price;
  }
  for (const [key, check] of Object.entries(session.checkedItems ?? {})) {
    if (check.price != null) prices[key] ??= check.price;
  }
  return prices;
}

export function amount(text: string): number | undefined {
  const value = text.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return;
  const cents = Math.round(Number(value) * 100);
  if (Number.isSafeInteger(cents)) return cents / 100;
}

export function tripTotals(items: ShoppingListItem[], checks: ActiveSession['checkedItems'], prices: Record<string, number>) {
  let estimated = 0, actual = 0;
  for (const item of items) {
    const key = itemKey(item);
    const cents = Math.round((prices[key] ?? item.lastPrice) * 100);
    estimated += cents;
    if (checks[key]?.checked) actual += cents;
  }
  return { estimated: estimated / 100, actual: actual / 100 };
}

// Previously saved lists use array positions. Prefer the stored brand if a
// preceding variant was removed, and keep the snapshot for deleted products.
export function refreshProduct(item: ShoppingListItem, product?: MasterItem): ShoppingListItem {
  if (!product?.variants.length) return item;
  const match = product.variants.findIndex(v => v.brand === item.brand);
  const variantIndex = match >= 0 ? match :
    product.variants[item.variantIndex] ? item.variantIndex : product.defaultVariantIndex;
  const variant = product.variants[variantIndex];
  if (!variant) return item;
  return {
    ...item, variantIndex, name: product.name, brand: variant.brand,
    imageUri: variant.imageUri, category: product.category,
    lastPrice: variant.defaultPrice, averagePrice: variant.averagePrice,
  };
}

// A check belongs to the product. Its price and history belong to the selected brand.
export function reconcileTrip(items: ShoppingListItem[], session?: ActiveSession | null) {
  const checkedItems: ActiveSession['checkedItems'] = {};
  const itemPrices: Record<string, number> = {};
  if (!session) return { checkedItems, itemPrices };

  const previous = new Map(session.items.map(item => [item.masterItemId, item]));
  const prices = restorePrices(session);
  for (const item of items) {
    const old = previous.get(item.masterItemId);
    const key = itemKey(item);
    const from = old ? itemKey(old) : key;
    const check = session.checkedItems?.[from];
    const switched = old && from !== key && old.brand !== item.brand;
    const followsDefault = old && prices[from] === old.lastPrice;
    const price = switched || followsDefault ? item.lastPrice : prices[from];
    if (check?.checked) {
      checkedItems[key] = { ...check, price: price ?? item.lastPrice };
      itemPrices[key] = price ?? item.lastPrice;
    } else if (price != null && !switched) {
      itemPrices[key] = price;
    }
  }
  return { checkedItems, itemPrices };
}
