import brands from '../data/brands.json';
import products from '../data/products.json';
import stores from '../data/stores.json';
import receiptLabels from '../data/receiptLabels.json';
import { brandKey, brandBook, oneTypo } from './dictionary';
import { BUILT_IN_CATEGORIES } from './categories';

export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
export const singular = (s: string) => normalize(s).split(' ').map(w => {
  if (w === 'tomatoes' || w === 'potatoes') return w.slice(0, -2);
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  return w.length > 3 && !w.endsWith('ss') ? w.replace(/s$/, '') : w;
});

export const staples = new Map(products.map(p => [singular(p.name).join(' '), p.name]));
const descriptions = new Map<string, string | null>();
for (const p of products) {
  for (const term of [p.name, p.fr, ...(p.aliases ?? [])]) {
    const key = normalize(term);
    if (!key) continue;
    descriptions.set(key, descriptions.has(key) && descriptions.get(key) !== p.name ? null : p.name);
  }
}

export function ambiguousDescription(name: string) {
  return descriptions.get(normalize(name)) === null;
}

export function productWords(name: string) {
  const key = normalize(name);
  // Full phrases take priority over individual abbreviations, especially in French.
  const full = descriptions.get(key);
  if (full) return singular(full);
  return key.split(' ').flatMap(w => singular(descriptions.get(w) ?? w));
}

export function identifyStore(text: string) {
  const header = text.split(/\r?\n/, 10).filter(s => !/\d[.,]\d{2}\b/.test(s))
    .map(s => ' ' + normalize(s) + ' ');
  let best = '';
  let score = 0;
  for (const store of stores) {
    for (const name of [store.name, ...store.aliases]) {
      const token = normalize(name);
      if (token.length > score && header.some(line => line.includes(' ' + token + ' '))) {
        score = token.length;
        best = store.name;
      }
    }
  }
  // Logos are often unreadable on faded thermal paper.
  if (best) return best;
  if (/\bmetro(?:survey)?\s*\.\s*ca\b/i.test(text)) return 'Metro';
  if (/\bn[o0]\s*fr[i1l]lls\b/i.test(text)) return 'No Frills';
  return '';
}

// The printer flags are outside the product description. For cropped
// headers require a repeated distinctive flag before using this format.
const noFrillsFlag = /\s+(?:H?MRJ|HRJ|MR\.)$/i;
export function receiptDescriptions(labels: string[], store?: string) {
  const cropped = !store && labels.filter(label => /\s+H?MRJ$/i.test(label)).length >= 2;
  const hasHouseBrand = cropped && labels.some(label => /^(?:NN|PC)\s/i.test(label) && noFrillsFlag.test(label));
  return labels.map(label => {
    const flagged = (store === 'No Frills' || cropped) && noFrillsFlag.test(label);
    const clean = flagged ? label.replace(noFrillsFlag, '').replace(/^\d{1,2}[- ]PRODUCE\s+/i, '') : label;
    const description = clean.replace(/\s+\d+(?:\.\d+)?\s*(?:oz|lb|ct|pk|rl|ml|kg|g|l)$/i, '').trim() || label;
    // Reuse the label format without assigning a store to an unbranded receipt.
    return { description, format: flagged && hasHouseBrand ? 'No Frills' : store, packageRemoved: description !== clean };
  });
}

type LabelMatch = {
  name?: string;
  brand?: string;
  category?: string;
  suggestion?: string;
  department?: string;
};
const compact = (value: string) => normalize(value).replace(/ /g, '');
const retailerLabels = new Map<string, Map<string, { words: string[]; product: LabelMatch }>>();
for (const [store, entries] of Object.entries(receiptLabels)) {
  const index = new Map<string, { words: string[]; product: LabelMatch }>();
  for (const entry of entries) {
    const category = BUILT_IN_CATEGORIES.find(c => c.label.endsWith(' ' + entry.category))?.label;
    const product: LabelMatch = { ...entry, category };
    for (const label of entry.labels) index.set(compact(label), { words: normalize(label).split(' '), product });
  }
  retailerLabels.set(store, index);
}

// Match the entire store description. A brand, flavour or size alone cannot
// identify a product. Entries without a name deliberately require review.
export function receiptProduct(label: string, store?: string) {
  const index = retailerLabels.get(store ?? '');
  if (!store) {
    // A cropped receipt may have only one distinctive brand code.
    // Only offer exact review-only labels, never an automatic match.
    const code = compact(label.replace(/\s+h?mrj$/i, ''));
    const candidate = retailerLabels.get('No Frills')?.get(code)?.product;
    return candidate?.suggestion ? candidate : undefined;
  }
  if (!index) return;
  const key = compact(label);
  const exact = index.get(key)?.product;
  if (exact || key.length < 11) return exact;
  const words = normalize(label).split(' ');
  let match: LabelMatch | undefined;
  for (const { words: candidate, product } of index.values()) {
    if (product.suggestion) continue;
    // Short codes and numbers can distinguish two entirely different products.
    if (candidate.length !== words.length) continue;
    const i = words.findIndex((word, j) => word !== candidate[j]);
    if (i < 0 || !/^[a-z]{5,}$/.test(words[i]) || !/^[a-z]{5,}$/.test(candidate[i])) continue;
    if (!oneTypo(words[i], candidate[i]) || words.some((word, j) => i !== j && word !== candidate[j])) continue;
    if (match && match !== product) return;
    match = product;
  }
  return match;
}

// Only split the edges of a line. An acronym is never enough to auto-select an item.
export function brandMatcher(personal: string[], storeName?: string) {
  const book = brandBook(personal);
  const house = new Set(stores.find(s => s.name === storeName)?.brands.map(brandKey));
  const hints = new Map<string, Set<string>>();
  function index(token: string, name: string) {
    const key = brandKey(token);
    if (key.length < 2) return;
    const options = hints.get(key) ?? new Set<string>();
    options.add(book.resolve(name, false));
    hints.set(key, options);
  }
  for (const b of brands) {
    for (const alias of b.aliases ?? []) index(alias, b.name);
  }
  for (const name of personal) {
    const words = normalize(name).split(' ');
    if (words.length >= 2 && words.length <= 4) index(words.map(w => w[0]).join(''), name);
  }

  function lookup(token: string) {
    const key = brandKey(token);
    if (['nobrand', 'fresh', 'storebrand'].includes(key)) return;
    const exact = book.names.get(key);
    if (exact) return exact;
    const candidates = hints.get(key);
    if (!candidates) return;
    if (candidates.size === 1) return [...candidates][0];
    const local = [...candidates].filter(name => house.has(brandKey(name)));
    return local.length === 1 ? local[0] : null;
  }

  return (label: string) => {
    const parts = label.trim().split(/\s+/);
    for (let size = Math.min(5, parts.length - 1); size > 0; size--) {
      const prefix = lookup(parts.slice(0, size).join(' '));
      if (prefix === null) return null;
      if (prefix) return { brand: prefix, name: parts.slice(size).join(' ') };
      const suffix = lookup(parts.slice(-size).join(' '));
      if (suffix === null) return null;
      if (suffix) return { brand: suffix, name: parts.slice(0, -size).join(' ') };
    }
    // Try correcting the brand only when the rest looks like a grocery product.
    for (let size = Math.min(3, parts.length - 1); size > 0; size--) {
      const rest = parts.slice(size).join(' ');
      if (!staples.has(productWords(rest).join(' '))) continue;
      const token = parts.slice(0, size).join(' ');
      const brand = book.resolve(token);
      if (brandKey(brand) !== brandKey(token)) return { brand, name: rest };
    }
  };
}
