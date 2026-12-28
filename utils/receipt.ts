import type { Quantity, Unit } from './quantity';
import { parseQuantity } from './quantity';
import { identifyStore } from './receiptDictionary';

type Fragment = { text: string; x: number; y: number; height: number; slope: number };
export type ReceiptLine = {
  label: string;
  department?: string;
  total: number;
  quantity?: Quantity;
  discount?: number;
};
export type Receipt = {
  lines: ReceiptLine[];
  paid?: number;
  adjustments: number;
  subtotalMismatch?: boolean;
  unverifiedTotal?: number;
};

// Correct mild camera tilt before joining the description and price columns.
export function receiptText(fragments: Fragment[]) {
  // Short price boxes often have a zero slope even on a tilted receipt.
  // Prefer longer descriptions so the price column can't shift by a row.
  const usable = fragments.filter(f => f.text.length >= 4 && Math.abs(f.slope) < 0.4);
  const names = usable.filter(f => /[a-zÀ-ž]{3}/i.test(f.text));
  const slopes = (names.length >= 2 ? names : usable).map(f => f.slope).sort((a, b) => a - b);
  const tilt = slopes[Math.floor(slopes.length / 2)] ?? 0;
  const sorted = fragments.map(f => ({ ...f, y: f.y - tilt * f.x })).sort((a, b) => a.y - b.y);
  const rows: Fragment[][] = [];
  for (const part of sorted) {
    const row = rows[rows.length - 1];
    if (row && part.y - row[0].y <= Math.min(part.height, row[0].height) * 0.6) row.push(part);
    else rows.push([part]);
  }
  return rows.map(row => row.sort((a, b) => a.x - b.x).map(f => f.text).join(' ')).join('\n');
}

const money = /(?:^|\s|(?=[$€£]))(-?\s*[$€£]?\s*\d{0,6}[.,]\d{2})\s*(-)?\s*(?:[A-Z]{1,2}|\*)?$/i;
const summary = /^(?:(?:grand |net |final )?total(?: paid| amount| due| sale)?|amount (?:due|paid)|montant total)\s*[:=]*$/i;
const subtotal = /^(?:sub\s*t[o0d]tal|sous[- ]total)\s*[:=]*$/i;
const tax = /^(?:[$€£]?\d+[.,]\d{2}\s+)?(?:[hpqg]st|tvq|tps|tax(?:es)?)\b/i;
const payment = /^(?:cash|change|debit|credit|visa|master\s*card|amex|payment|tender|interac|balance)\b/i;
const footer = /^(?:sub\s*total|sous[- ]total|total\b|tax(?:es)?\b|[hpqg]st\b|tps\b|tvq\b|[hpqg]st\/|you saved\b|total savings\b|points\b|rounding\b)/i;
const metadata = /^(?:store(?! brand)|terminal|register|cashier|transaction|invoice|receipt|date|time|phone|tel|order|auth|account|card|loyalty|member|rewards|items? (?:sold|count|purchased|total)|number of items|you save|your savings|regular price|price per|unit price|net weight|weight|qty|barcode|sku|ref|www|https?|thanks?|merci|deposit|bottle deposit|fee)\b/i;
const discount = /^(?:coupon|disc(?:ount)?|savings?|promo|rabais|remise|markdown|instant savings)\b/i;
const department = /^(?:grocery|produce|deli|dairy|meat|frozen food|(?:serv\.?\s*)?bakery|cut fruit|beer\/cider)$/i;
const deposit = /^(?:(?:btl|bottle|can|container)\s+)?deposit\b/i;
// A package size ("Milk 4L") alone isn't a measurement of how much was purchased.
const measure = /(?:^|\s)(\d{1,6}(?:[.,]\d{1,3})?)\s*(k\s*g|g|lbs?|oz|ml|l|ea|pcs?)?\s*[@x×]\s*[$€£]?\s*(\d+(?:[.,]\d{1,3})?)(?:\s*(?:\/|per)?\s*(k\s*g|g|lbs?|oz|ml|l|ea|pcs?))?[.,]?(?=\s|$)/i;
const count = /^(?:\((\d{1,4})\)\s*|(\d{1,4})\s*[x×]\s+)(?=[a-zÀ-ž])/i;
const units: Record<string, Unit> = {
  kg: 'kg', g: 'g', lb: 'lb', lbs: 'lb', oz: 'oz', l: 'L', ml: 'mL', ea: 'pc', pc: 'pc', pcs: 'pc',
};

function measurement(s: string) {
  // The small @ sign can disappear or turn into a single glyph. Require
  // both a weight and a rate, and still verify the math against the total.
  s = s.replace(/(\d[.,]\d{1,3}\s*(kg|lbs?))\s+(?:[^\d$€£\s]|0(?=\s))?\s*(?=[$€£]?\s*\d+[.,]\d{2}\s*\/\s*\2\b)/i, '$1 @ ');
  const match = measure.exec(s);
  if (!match) return;
  const unit = (value: string) => units[value.toLowerCase().replace(/\s/g, '')];
  if (match[2] && match[4] && unit(match[2]) !== unit(match[4])) return;
  const quantity = parseQuantity(match[1], unit(match[2] || match[4] || 'pc'));
  if (!quantity) return;
  const cents = Math.round(quantity.value * Number(match[3].replace(',', '.')) * 100);
  const label = s.replace(match[0], ' ').replace(/^\s*(?:wt|wgt|poids)\b/i, '').trim();
  return { quantity, cents, label: /^[\s=.:*#-]*[a-z]?$/i.test(label) ? '' : label };
}

function productLabel(label: string) {
  // Broken units, rate fragments and tax flags can still contain letters.
  if (label.length > 100 || metadata.test(label) || footer.test(label) || discount.test(label)) return false;
  if (/[@$€£=]|\/\s*(?:k\s*g|g|lbs?|oz|ml|l|ea)\b|\bper\s+(?:kg|lb|ea)\b/i.test(label)) return false;
  const words = label.match(/[a-zÀ-ž]{2,}/gi) ?? [];
  return words.some(w => !/^(?:kg|gr|lbs?|oz|ml|ea|pcs?|wt|wgt|pk|ct|qty|xx+|hst|gst|pst|tax)$/i.test(w));
}

export function parseReceipt(text: string, store = identifyStore(text)): Receipt {
  const receipt: Receipt = { lines: [], adjustments: 0 };
  let deposits = 0;
  let subtotalCents: number | undefined;
  let taxCents: number | undefined;
  let totalCents: number | undefined;
  let conflictingTotals = false;
  let section: string | undefined;
  let pendingSummary = '';
  let pending = '';
  let pendingRate: ReturnType<typeof measurement>;
  let previous: ReceiptLine | undefined;
  let ended = false;
  for (const raw of text.slice(0, 60000).split(/\r?\n/)) {
    let row = raw.slice(0, 300).replace(/\s+/g, ' ').replace(/[−–]/g, '-')
      .replace(/([.,])\s+(?=\d{2}(?:\s|$))/g, '$1').trim();
    if (!row) continue;
    if (store === 'Metro' && count.test(pending)) {
      // The repeated count on the product line lets us check a damaged @.
      row = row.replace(/^(\d{1,4})\s+(?:[0oa©]\s*)?(?=\$\s*\d+[.,]\d{2}\b)/i, '$1 @ ');
    }
    // Thermal printers sometimes space out the letters and decimals in totals.
    row = row.replace(/^(s\s*u\s*b\s*)?t\s*[o0]\s*t\s*a\s*l\b/i, (_, sub) => sub ? 'SUBTOTAL' : 'TOTAL');
    if (pendingSummary || /^(?:sub)?total\b/i.test(row)) {
      row = row.replace(/(\d)\s+([.,]\d{2})$/, '$1$2');
    }
    const match = money.exec(row);
    let label = (match ? row.slice(0, match.index) : row)
      .replace(/^[#*:\s]+/, '').replace(/^\d{4,16}\s+/, '').trim();
    if (store === 'Metro') label = label.replace(/(?:^|\s)H$/, '');
    const cents = match && Number(match[1].replace(/\D/g, ''));
    const negative = !!(match?.[2] || match?.[1].includes('-'));
    // Some OCR rows split a footer label from its price. Only consume an
    // immediately following standalone amount, never a payment or change.
    if (pendingSummary && !label && cents != null) label = pendingSummary;
    pendingSummary = '';
    if (payment.test(label)) break;
    if (tax.test(label) && /#|\b(?:id|number|registration|r?\d{8,})\b/i.test(label)) continue;
    if (summary.test(label) || subtotal.test(label) || tax.test(label)) {
      ended = true;
      if (cents == null) {
        pendingSummary = label;
      } else if (!negative) {
        if (summary.test(label)) {
          if (totalCents != null && totalCents !== cents) conflictingTotals = true;
          totalCents ??= cents;
        } else if (subtotal.test(label)) {
          subtotalCents ??= cents;
        } else {
          taxCents = (taxCents ?? 0) + cents;
        }
      }
      continue;
    }
    if (ended) continue;
    if (footer.test(label)) { ended = true; continue; }
    if (deposit.test(label) && cents != null) deposits += cents;
    // Positive promotional amounts often repeat savings already applied.
    // Only a signed reduction can change an item price.
    const saving = /^sav[i1l][a-z]{2}s?\b/i.test(label);
    const heading = store === 'Metro' && department.test(label);
    if (heading) section = label.toUpperCase();
    if (metadata.test(label) || deposit.test(label) || heading ||
        (!negative && (saving || discount.test(label)))) {
      pending = ''; pendingRate = undefined; previous = undefined; continue;
    }
    const multiBuy = /^multiple\s*buy$/i.test(label);
    if (discount.test(label) || negative || multiBuy) {
      // Apply only adjacent, explicit item markdowns. Never spread a basket coupon over items.
      const itemDiscount = multiBuy ? previous?.quantity?.unit === 'pc' && previous.quantity.value > 1
        : discount.test(label) && !/basket|order|store|coupon|total/i.test(label);
      if (negative && cents != null && previous && !pending && itemDiscount
        && cents <= Math.round(previous.total * 100)) {
        previous.total = (Math.round(previous.total * 100) - cents) / 100;
        previous.discount = (Math.round((previous.discount ?? 0) * 100) + cents) / 100;
      } else if (negative && cents != null) receipt.adjustments += cents / 100;
      pending = ''; pendingRate = undefined; previous = undefined;
      continue;
    }
    // A weight alone is not a price, even when printed with two decimals.
    // Uppercase G and L on their own can be register flags.
    const endsInUnit = /\d[.,]\d{2}\s*(?:kg|lb|oz|ml)$/i.test(row) || /\d[.,]\d{2}\s*[gl]$/.test(row);
    if (cents != null && endsInUnit && !measure.test(row)) {
      pending = ''; pendingRate = undefined; previous = undefined;
      continue;
    }
    const measured = measurement(label);
    // A rate may end with a price that looks like a line total ("2 @ 3.00").
    const rateOnly = cents == null ? measured : !measured ? measurement(row) : undefined;
    if (rateOnly) {
      if (rateOnly.label) {
        pending = rateOnly.label;
        previous = undefined;
      }
      if (previous && !pending && Math.abs(Math.round(previous.total * 100) - rateOnly.cents) <= 1) {
        previous.quantity ??= rateOnly.quantity;
        pendingRate = undefined;
      } else {
        pendingRate = rateOnly;
      }
      continue;
    }
    if (measured) label = measured.label;
    if (cents == null) {
      pending = productLabel(label) ? label : '';
      pendingRate = undefined;
      previous = undefined;
      continue;
    }
    const barePrice = !label || /^[\d\s]+$/.test(label);
    if (barePrice) label = pending;
    const rate = measured ?? (barePrice ? pendingRate : undefined);
    pending = '';
    pendingRate = undefined;
    previous = undefined;
    const agrees = rate && Math.abs(rate.cents - cents) <= 1;
    if ((barePrice || measured) && rate && !agrees) continue;
    let quantity = agrees ? rate.quantity : undefined;
    const prefix = count.exec(label);
    if (prefix) {
      const pieces = parseQuantity(prefix[1] ?? prefix[2], 'pc');
      if (!pieces || (quantity && (quantity.unit !== 'pc' || quantity.value !== pieces.value))) continue;
      quantity = pieces;
      label = label.slice(prefix[0].length);
    }
    label = label.replace(/\s+\d{8,16}$/, '').replace(/\s+/g, ' ').trim();
    if (!productLabel(label)) continue;
    previous = { label, total: cents / 100, quantity };
    if (section) previous.department = section;
    receipt.lines.push(previous);
  }
  if (subtotalCents != null) {
    const goods = receipt.lines.reduce((n, l) => n + Math.round(l.total * 100), 0);
    const net = goods + deposits - Math.round(receipt.adjustments * 100);
    receipt.subtotalMismatch = net !== subtotalCents;
  }
  if (totalCents != null) {
    // Keep a contradictory reading visible for review without replacing the
    // shopper's payment. A missing item alone doesn't invalidate a printed total.
    const inconsistent = subtotalCents != null && (totalCents < subtotalCents ||
      (taxCents != null && totalCents !== subtotalCents + taxCents));
    if (conflictingTotals || inconsistent) receipt.unverifiedTotal = totalCents / 100;
    else receipt.paid = totalCents / 100;
  }
  return receipt;
}
