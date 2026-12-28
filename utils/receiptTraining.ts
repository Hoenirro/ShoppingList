import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { brandKey, cleanName, productKey } from './dictionary';
import type { ReviewLine } from './receiptMatching';

const key = '@receipt_training_v1';
const limit = 500;
const exportFile = () => new File(Paths.cache, 'receipt-training.json');
const sources = ['Matched', 'Remembered', 'Suggested', 'Review', 'New', 'Unmatched'] as const;
const kinds = ['product', 'brand', 'product_and_brand', 'unidentified', 'not_product'] as const;

export type Correction = {
  store: string | null;
  originalText: string;
  source: typeof sources[number];
  prediction: string | null;
  predictedBrand: string | null;
  correctProduct: string | null;
  correctBrand: string | null;
  kind: typeof kinds[number];
};

const brand = (s: string) => brandKey(s) === 'nobrand' ? null : cleanName(s);
export const correctionKey = (row: Correction) =>
  JSON.stringify([row.store, cleanName(row.originalText).toLowerCase()]);

// Even a parsed item can contain stray receipt metadata. Reject the entire
// example if any field looks sensitive. Never serialize a ReviewLine directly.
function safeText(value: unknown) {
  return typeof value === 'string' && value.length <= 120 && /[a-zÀ-ž]/i.test(value) &&
    !/[\r\n@$#*:<>\\]|www\.|\.(?:com|ca|net)\b|\d[.,]\d{2}\b/i.test(value) &&
    value.replace(/\D/g, '').length < 4 &&
    !/\b(?:card|visa|amex|mastercard|debit|credit|interac|loyalty|rewards?|points?|customer|cashier|member|account|auth|ref|payment|transaction|approved|declined|phone|email|address|survey|receipt|carte|client|paiement|compte)\b/i.test(value);
}

function sanitize(row: Correction): Correction | undefined {
  if (!row || !safeText(row.originalText) || !sources.includes(row.source) || !kinds.includes(row.kind)) return;
  const { store, originalText, source, prediction, predictedBrand, correctProduct, correctBrand, kind } = row;
  if (![store, prediction, predictedBrand, correctProduct, correctBrand].every(s => s === null || safeText(s))) return;
  if ((kind === 'not_product') !== (correctProduct === null)) return;
  return { store, originalText, source, prediction, predictedBrand, correctProduct, correctBrand, kind };
}

function correction(store: string, initial: ReviewLine, final: ReviewLine) {
  const rejected = final.status === 'Not a product';
  if (!rejected && (final.status !== 'Edited' || !final.selected || !final.name.trim())) return;
  const source = initial.status;
  if (source === 'Edited' || source === 'Not a product') return;
  const productChanged = productKey(initial.name) !== productKey(final.name);
  const brandChanged = brandKey(initial.brand) !== brandKey(final.brand);
  if (!rejected && !productChanged && !brandChanged) return;
  const missing = !initial.name || (source === 'Review' && !initial.id &&
    productKey(initial.name) === productKey(initial.label));
  return sanitize({
    store: store || null, originalText: initial.label, source,
    prediction: missing ? null : initial.name, predictedBrand: brand(initial.brand),
    correctProduct: rejected ? null : cleanName(final.name), correctBrand: rejected ? null : brand(final.brand),
    kind: rejected ? 'not_product' : !productChanged ? 'brand' : missing ? 'unidentified' :
      brandChanged ? 'product_and_brand' : 'product',
  });
}

export async function loadCorrections(): Promise<Correction[]> {
  const saved = JSON.parse(await AsyncStorage.getItem(key) ?? '[]');
  if (!Array.isArray(saved)) throw Error('Invalid training data');
  return saved.map(sanitize).filter((r): r is Correction => !!r).slice(0, limit);
}

// Editing a line replaces it in place, so the original scan keeps its index
// even when the two review tabs show different subsets of the receipt.
export async function recordCorrections(store: string, originals: ReviewLine[], lines: ReviewLine[]) {
  const changes = new Map<string, Correction>();
  const ambiguous = new Set<string>();
  lines.forEach((line, i) => {
    if (originals[i]?.label !== line.label) return;
    const row = correction(store, originals[i], line);
    if (!row) return;
    const id = correctionKey(row);
    const prior = changes.get(id);
    if (prior && (productKey(prior.correctProduct ?? '') !== productKey(row.correctProduct ?? '') ||
        brandKey(prior.correctBrand ?? '') !== brandKey(row.correctBrand ?? ''))) ambiguous.add(id);
    changes.set(id, row);
  });
  // Repeated abbreviations can refer to different products on one receipt.
  for (const id of ambiguous) changes.delete(id);
  if (!changes.size) return;
  const previous = await loadCorrections();
  const rows = [...changes.values(), ...previous.filter(r => !changes.has(correctionKey(r)))];
  await AsyncStorage.setItem(key, JSON.stringify(rows.slice(0, limit)));
}

export async function removeCorrections(row?: Correction) {
  const file = exportFile();
  if (file.exists) file.delete();
  if (!row) {
    await AsyncStorage.removeItem(key);
    return [];
  }
  const next = (await loadCorrections()).filter(r => correctionKey(r) !== correctionKey(row));
  await AsyncStorage.setItem(key, JSON.stringify(next));
  return next;
}

export async function exportCorrections(rows: Correction[]) {
  const corrections = rows.map(sanitize).filter((r): r is Correction => !!r);
  if (!corrections.length || !await Sharing.isAvailableAsync()) throw Error('Export unavailable');
  const file = exportFile();
  await file.write(JSON.stringify({ version: 1, corrections }, null, 2));
  // Receivers can read the shared URI after the share sheet closes.
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Export training data',
  });
}
