import { brandKey, oneTypo, productKey } from './dictionary';
import { ambiguousDescription, brandMatcher, normalize, productWords, receiptDescriptions, receiptProduct, singular, staples } from './receiptDictionary';
import type { MasterItem, ShoppingListItem, ActiveSession, ShoppingList, BrandVariant } from '../types';
import { inUnits, ONE, validQuantity, type Quantity } from './quantity';
import { itemKey, reconcileTrip } from './trip';
import { predictReceiptProduct, type ReceiptModel } from './receiptClassifier';
import type { ReceiptLine } from './receipt';

export type Alias = { label: string; id: string; brand: string; store?: string };
const aliasKey = (label: string, store?: string) => JSON.stringify([store || '', label]);
export type Choice = { id?: string; name: string; brand: string };
export type ReviewLine = ReceiptLine & Choice & {
  category?: string;
  selected: boolean;
  conflict?: boolean;
  status: 'Matched' | 'Remembered' | 'Suggested' | 'Review' | 'New' | 'Unmatched' | 'Edited' | 'Not a product';
};

const shortNames: Record<string, string> = {
  bnls: 'boneless', brst: 'breast', org: 'organic', grn: 'green',
  grnd: 'ground', gnd: 'ground', frz: 'frozen', veg: 'vegetable',
};
const displayName = (name: string) => name.replace(/(^|[\s-])([a-zà-ÿ])/g, c => c.toUpperCase());
// Preserve catalog spelling, mixed-case names and short acronyms.
const readableName = (name: string) => name.replace(/\b[A-Z]{4,}\b/g, w => w[0] + w.slice(1).toLowerCase());
const similarDigits: Record<string, string> = {
  '0': 'o', '1': 'il', '2': 'z', '5': 's', '6': 'g', '8': 'b',
};

function correct(word: string, vocabulary: Set<string>) {
  if (vocabulary.has(word)) return word;
  if (Object.prototype.hasOwnProperty.call(shortNames, word)) return shortNames[word];
  if (word.length < 4 || word.length > 24) return word;
  const digit = word.search(/\d/);
  if (digit !== -1) {
    const replacements = similarDigits[word[digit]] ?? '';
    const options = [...replacements].map(c => word.slice(0, digit) + c + word.slice(digit + 1));
    const valid = options.filter(w => vocabulary.has(w));
    return valid.length === 1 ? valid[0] : word;
  }
  if (word.length < 5) return word;
  let result: string | undefined;
  for (const candidate of vocabulary) {
    if (candidate.length < 5 || !oneTypo(word, candidate)) continue;
    if (result) return word;
    result = candidate;
  }
  return result ?? word;
}

export function receiptChoices(catalog: MasterItem[], checked?: ShoppingListItem[]): Choice[] {
  if (checked) return checked.map(i => ({ id: i.masterItemId, name: i.name, brand: i.brand }));
  return catalog.flatMap(p => p.variants.map(v => ({ id: p.id, name: p.name, brand: v.brand })));
}

export function matchReceipt(lines: ReceiptLine[], catalog: MasterItem[], aliases: Alias[], checked?: ShoppingListItem[], storeName?: string) {
  const choices = receiptChoices(catalog, checked);
  const targets = choices.map(choice => ({
    choice, name: normalize(choice.name), tokens: productWords(choice.name),
    brand: choice.brand === 'no-brand' ? '' : normalize(choice.brand),
  }));
  const splitBrand = brandMatcher(catalog.flatMap(p => p.variants.map(v => v.brand)), storeName);
  const vocabulary = new Set([...staples.keys()].flatMap(s => s.split(' ')));
  for (const product of catalog) for (const token of singular(product.name)) vocabulary.add(token);
  for (const t of targets) for (const token of t.tokens) vocabulary.add(token);
  const learned = new Map(aliases.map(a => [aliasKey(a.label, a.store), a]));
  const descriptions = receiptDescriptions(lines.map(line => line.label), storeName);
  const rows = lines.map((line, i): ReviewLine => {
    const { description, format, packageRemoved } = descriptions[i];
    const text = normalize(description);
    const product = receiptProduct(text, format);
    // Preserve the full OCR label for review, corrections and previous mappings.
    const originalKey = normalize(line.label);
    const alias = learned.get(aliasKey(originalKey, storeName)) ?? learned.get(aliasKey(originalKey));
    const departmentMatches = !product?.department || product.department === line.department;
    const remembered = departmentMatches && alias && choices.find(c => c.id === alias.id && c.brand === alias.brand);
    const unmatched: ReviewLine = { ...line, name: '', brand: '', selected: false, status: 'Unmatched' };
    // Old imports sometimes remembered the unedited OCR label itself.
    // Keep actual user corrections ahead of the retailer dictionary.
    if (remembered && (!product || (normalize(remembered.name) !== originalKey &&
        normalize(remembered.brand + ' ' + remembered.name) !== originalKey))) {
      return { ...line, ...remembered, selected: true, status: 'Remembered' };
    }
    function resolveProduct(name: string, brand?: string, category?: string, suggested = false): ReviewLine {
      const key = singular(name).join(' ');
      const same = targets.filter(t => t.tokens.join(' ') === key);
      const compatible = same.filter(t => !brand || brandKey(t.choice.brand) === brandKey(brand));
      if (compatible.length === 1) {
        return { ...line, ...compatible[0].choice, selected: !suggested, status: suggested ? 'Suggested' : 'Matched' };
      }
      if (checked || compatible.length > 1) return unmatched;
      // A new brand can reuse the product, but never overwrite a trip variant.
      const ids = new Set(same.map(t => t.choice.id));
      if (ids.size > 1) return unmatched;
      const existing = same[0]?.choice;
      return { ...line, name: existing?.name ?? name, id: existing?.id, category,
        brand: brand ?? 'no-brand', selected: !suggested, status: suggested ? 'Suggested' : 'New' };
    }
    if (product) {
      const { name, brand, category } = product;
      if (product.suggestion && departmentMatches) {
        return resolveProduct(product.suggestion, brand, category, true);
      }
      if (!name) return { ...unmatched, brand: checked ? '' : brand ?? '' };
      return resolveProduct(name, brand, category, packageRemoved);
    }
    if (ambiguousDescription(text)) return unmatched;

    const exact = targets.filter(t => originalKey && (t.name === originalKey ||
      (t.brand && (t.brand + ' ' + t.name === originalKey || t.name + ' ' + t.brand === originalKey))));
    if (exact.length === 1) return { ...line, ...exact[0].choice, selected: true, status: 'Matched' };

    const hint = splitBrand(description);
    if (hint === null) return unmatched;
    const raw = hint?.name ?? description;
    if (hint && ambiguousDescription(raw)) return unmatched;
    const original = singular(raw);
    const tokens = productWords(raw).map(w => correct(w, vocabulary));
    const changed = tokens.length !== original.length || tokens.some((w, i) => w !== original[i]);
    // Only suggest a product when all its words are present. A common word
    // such as 'beef' alone is insufficient evidence for 'ground beef'.
    const ranked = targets.filter(t => t.tokens.every(w => w && tokens.includes(w)))
      .filter(t => !hint || !checked || t.choice.brand === hint.brand)
      .sort((a, b) => b.tokens.length - a.tokens.length ||
        Number(b.choice.brand === hint?.brand) - Number(a.choice.brand === hint?.brand));
    const best = ranked[0];
    const tie = ranked[1] && ranked[1].tokens.length === best.tokens.length &&
      (ranked[1].choice.id !== best.choice.id || !hint);
    const known = staples.get(tokens.join(' '));
    // The model only fills gaps. Keep remembered choices, store descriptions,
    // complete dictionary matches and explicit catalog choices in control.
    if (!known && !tie && (!best || best.tokens.length < tokens.length)) {
      const prediction = predictReceiptProduct(raw, require('../data/receiptModel.json') as ReceiptModel);
      if (prediction) return resolveProduct(displayName(prediction), hint?.brand, undefined, true);
    }
    // A full product label such as "Butter Cookies" should not collapse
    // into a shorter item such as "Butter" in the shopper's catalog.
    if (known && best && tokens.slice(-best.tokens.length).join(' ') !== best.tokens.join(' ')) {
      return resolveProduct(displayName(known), hint?.brand, undefined, true);
    }
    if (best && !tie) {
      const plural = !packageRemoved && !hint && !changed && singular(best.choice.name).join(' ') === original.join(' ');
      return { ...line, ...best.choice, brand: hint?.brand ?? best.choice.brand,
        selected: plural, status: plural ? 'Matched' : 'Review' };
    }
    if (checked || tie) return unmatched;

    const name = known && (changed || raw === raw.toUpperCase()) ? displayName(known) : readableName(raw);
    const selected = !packageRemoved && !!known && !changed && !hint && /^[a-z ]+$/i.test(raw);
    return { ...line, name, brand: hint?.brand ?? 'no-brand', selected, status: selected ? 'New' : 'Review' };
  });
  // A list can hold one brand per product. Let the shopper choose between
  // conflicting scans without blocking the rest of the basket.
  for (const group of selectedGroups(rows)) {
    if (group.some(row => compatibleCount(group[0], row) == null)) {
      for (const row of group) {
        row.selected = false;
        row.status = 'Review';
        row.conflict = true;
      }
    }
  }
  return rows;
}

function compatibleCount(first: ReviewLine, row: ReviewLine) {
  if (brandKey(first.brand) !== brandKey(row.brand) || (first.id && row.id && first.id !== row.id)) return;
  return inUnits(row.quantity ?? ONE, (first.quantity ?? ONE).unit);
}

export function conflictsWithSelection(row: ReviewLine, next: ReviewLine) {
  return row.selected && next.selected && productKey(row.name) === productKey(next.name) &&
    compatibleCount(row, next) == null;
}

function selectedGroups(rows: ReviewLine[]) {
  const groups = new Map<string, ReviewLine[]>();
  for (const row of rows) {
    if (!row.selected) continue;
    const key = productKey(row.name);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
}

// The current list model has one row per product. Combine compatible purchases,
// and ask for a correction instead of silently losing a brand or measurement.
export function combineLines(rows: ReviewLine[]) {
  return selectedGroups(rows).map(group => {
    for (const row of group) {
      if (!row.name.trim() || !Number.isSafeInteger(Math.round(row.total * 100)) || row.total < 0 ||
          (row.quantity && !validQuantity(row.quantity))) throw Error('Check the item name, quantity and price.');
    }
    const first = group[0];
    if (group.length === 1) return first;
    const unit = (first.quantity ?? ONE).unit;
    let value = 0, cents = 0;
    for (const row of group) {
      const count = compatibleCount(first, row);
      if (count == null) {
        throw Error('Choose one brand and compatible units for ' + first.name + ', or skip a duplicate.');
      }
      value += count;
      cents += Math.round(row.total * 100);
    }
    const quantity = { value: Math.round(value * 1000) / 1000, unit };
    if (!validQuantity(quantity)) throw Error('Check the combined quantity for ' + first.name + '.');
    return { ...first, quantity, total: cents / 100 };
  });
}

export function receiptPurchases(items: ShoppingListItem[], active: ActiveSession, rows: ReviewLine[]) {
  const purchases = { ...active.purchases };
  for (const row of combineLines(rows)) {
    const item = items.find(i => i.masterItemId === row.id && i.brand === row.brand);
    if (!item || !active.checkedItems[itemKey(item)]?.checked) throw Error('Check the selected product again.');
    purchases[item.masterItemId] = {
      quantity: row.quantity ?? purchases[item.masterItemId]?.quantity ?? item.requested ?? ONE,
      total: row.total,
    };
  }
  return reconcileTrip(items, { ...active, purchases });
}

export function receiptList(name: string, rows: ReviewLine[], catalog: MasterItem[], now = Date.now()) {
  const products: MasterItem[] = [];
  const items = combineLines(rows).map((row, index): ShoppingListItem => {
    const existing = catalog.find(p => row.id ? p.id === row.id : productKey(p.name) === productKey(row.name));
    if (row.id && !existing) throw Error('The catalog changed. Please scan again.');
    const requested = row.quantity ?? ONE;
    const brand = row.brand.trim() || 'no-brand';
    const product: MasterItem = existing ? { ...existing, variants: [...existing.variants] } : {
      id: now + '_receipt_' + index, name: row.name.trim(), category: row.category, preferredUnit: requested.unit,
      variants: [], defaultVariantIndex: 0, createdAt: now, updatedAt: now,
    };
    let variantIndex = product.variants.findIndex(v => brandKey(v.brand) === brandKey(brand));
    if (variantIndex < 0) {
      const price = row.total / requested.value;
      const variant: BrandVariant = {
        brand, priceUnit: requested.unit, defaultPrice: price, averagePrice: price,
        priceHistory: [], createdAt: now, updatedAt: now,
      };
      variantIndex = product.variants.push(variant) - 1;
      product.updatedAt = now;
      products.push(product);
    }
    const v = product.variants[variantIndex];
    return {
      masterItemId: product.id, variantIndex, name: product.name, category: product.category, brand: v.brand,
      requested, priceUnit: v.priceUnit, lastPrice: v.defaultPrice, averagePrice: v.averagePrice,
      priceAtAdd: v.defaultPrice, imageUri: v.imageUri, addedAt: now,
    };
  });
  if (!items.length || !name.trim()) throw Error('Enter a list name and select at least one product.');
  const list: ShoppingList = { id: String(now), name: name.trim(), items, createdAt: now, updatedAt: now };
  return { list, products };
}

export function rememberMatches(aliases: Alias[], rows: ReviewLine[], items: ShoppingListItem[], store?: string) {
  const next = new Map(aliases.map(a => [aliasKey(a.label, a.store), a]));
  const updates = new Map<string, Alias>();
  const ambiguous = new Set<string>();
  for (const row of rows) {
    if (!row.selected) continue;
    const item = items.find(i => row.id ? i.masterItemId === row.id : productKey(i.name) === productKey(row.name));
    const label = normalize(row.label);
    if (!item || !label) continue;
    if (row.status === 'Review' && !row.id && normalize(row.name) === label) continue;
    const prior = updates.get(label);
    if (prior && (prior.id !== item.masterItemId || prior.brand !== item.brand)) ambiguous.add(label);
    updates.set(label, { label, id: item.masterItemId, brand: item.brand });
  }
  for (const [label, alias] of updates) {
    const key = aliasKey(label, store);
    next.delete(key);
    if (!ambiguous.has(label)) next.set(key, store ? { ...alias, store } : alias);
  }
  return [...next.values()].slice(-500);
}
