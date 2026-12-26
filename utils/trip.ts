import { ONE, linePrice, purchaseRate } from './quantity';
import type { ActiveSession, ShoppingListItem, MasterItem, Purchase, ShoppingSession } from '../types';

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
    const cents = Math.round((prices[key] ?? linePrice(item) ?? 0) * 100);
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
    priceUnit: variant.priceUnit, lastPrice: variant.defaultPrice, averagePrice: variant.averagePrice,
  };
}

// Quantities belong to products. Manual totals are tied to the selected brand.
export function reconcileTrip(items: ShoppingListItem[], session?: ActiveSession | null) {
  const checkedItems: ActiveSession['checkedItems'] = {};
  const itemPrices: Record<string, number> = {};
  const purchases: Record<string, Purchase> = {};
  if (!session) return { checkedItems, itemPrices, purchases };

  const previous = new Map(session.items.map(item => [item.masterItemId, item]));
  const prices = restorePrices(session);
  for (const item of items) {
    const id = item.masterItemId;
    const old = previous.get(id);
    const key = itemKey(item);
    const from = old ? itemKey(old) : key;
    const check = session.checkedItems?.[from];
    const switched = old && from !== key && old.brand !== item.brand;
    let purchase = session.purchases?.[id];
    if (!session.purchases && prices[from] != null && prices[from] !== old?.lastPrice) {
      purchase = { total: prices[from] };
    }
    // A later edit to the planning list must not change what was already in the cart.
    const planned = old?.requested ?? ONE;
    const requested = item.requested ?? ONE;
    if (check?.checked && !purchase?.quantity &&
        (planned.unit !== requested.unit || planned.value !== requested.value)) {
      purchase = { ...purchase, quantity: planned };
    }
    if (switched) purchase = purchase?.quantity ? { quantity: purchase.quantity } : undefined;
    if (purchase) purchases[id] = purchase;
    const price = linePrice(item, purchase) ?? 0;
    if (check?.checked) checkedItems[key] = { ...check, price };
    if (check?.checked || purchase) itemPrices[key] = price;
  }
  return { checkedItems, itemPrices, purchases };
}

export function tripLine(item: ShoppingListItem, session: ActiveSession): ShoppingSession['items'][number] {
  const checked = !!session.checkedItems[itemKey(item)]?.checked;
  const purchase = checked ? session.purchases?.[item.masterItemId] : undefined;
  const requested = item.requested ?? ONE;
  const price = linePrice(item, purchase);
  return {
    masterItemId: item.masterItemId, variantIndex: item.variantIndex, name: item.name,
    brand: item.brand, category: item.category?.trim() || null, checked, requested,
    purchased: checked ? purchase?.quantity ?? requested : undefined,
    price: price ?? 0, unpriced: price == null ? true : undefined,
  };
}

export function checkoutRate(item: ShoppingListItem, session: ActiveSession) {
  if (!session.checkedItems[itemKey(item)]?.checked) return;
  return purchaseRate(item, session.purchases?.[item.masterItemId]);
}
