// Run with Node 22.18+ from the project root. No network or device data.
const fs = require('node:fs');
const path = require('node:path');
const { receiptWords, wordGrams, phraseGrams } = require('../utils/receiptClassifier.ts');
const products = require('../data/products.json');
const output = path.resolve(__dirname, '../data/receiptModel.json');

// Only reviewed, transferable product fragments. Keep ambiguous brands,
// retailer flags, full receipts and private exports out of the training set.
const reviewed = [
  ['Pork tenderloin', 'pork tilnderl'],
  ['Seedless red grapes', 'sdless reo grape'],
  ['White potatoes', 'vhite poato'],
  ['Sweet onions', 'oni sut colossal'],
  ['Sunflower oil', 'surel ol'],
  ['Shampoo', 'shanp00'],
  ['Dish brush', 'dish brush bl'],
  ['Mango nectar', 'mng nctr'],
  ['Original potato chips', 'chips origl'],
  ['Sweet peppers', 'pepper swt'],
  ['Disinfecting cleaner', 'disinfectant apc'],
  ['Wet cloths', 'wet cloth ori'],
  ['Sunflower oil', 'sunfl 0il'],
  ['Lean ground beef', 'lean gr0und beef'],
  ['Frozen maple Belgian waffles', 'maple belg waffles'],
  ['Cosmic Crisp apples', 'cosmic crisp app'],
  ['Granny Smith apples', 'granny smith app'],
  ['Spring mix', 'spring lett mix'],
  ['Lightly salted potato chips', 'ligh salt chips'],
];
const publicLabels = require('./public-receipt-labels.json');

// Reproducible OCR substitutions, deletions, transpositions, abbreviations
// and missing spaces. Generate in memory so only the learned weights ship.
let seed = 20261227;
function random(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor(n * seed / 4294967296);
}

const lookalikes = { o: '0', i: '1', l: '1', g: '6', b: '8', s: '5', rn: 'm', m: 'rn' };
function abbreviate(word) {
  return word[0] + word.slice(1).replace(/[aeiou]/g, '');
}
function perturb(word) {
  if (word.length < 3) return word;
  const i = random(word.length - 1);
  switch (random(6)) {
    case 0: return abbreviate(word);
    case 1: return word.slice(0, 3 + random(word.length - 2));
    case 2: return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
    case 3: return word.slice(0, i) + word.slice(i + 1);
    default: return word.replace(/rn|[oilgbsm]/g, c => random(2) ? lookalikes[c] : c);
  }
}

function examples(words) {
  const variants = new Set([words.join(' '), words.map(abbreviate).join(' ')]);
  for (let n = 0; n < 100; n++) {
    const next = words.map(w => random(3) ? perturb(w) : w);
    variants.add(next.join(random(5) ? ' ' : ''));
  }
  return [...variants].filter(v => v.length >= 3);
}

// Additional thermal-printer errors from corrected labels, including
// a broken word, doubled stroke, dropped inner letter and confused glyph.
const glyphs = { o: '0', d: 'o', w: 'v', e: 'l', m: 'n', n: 'm', l: 'i', r: 'p', s: '5', g: '6' };
function scanVariants(label) {
  const result = new Set();
  for (let i = 1; i < label.length - 1; i++) {
    if (!/[a-z]/.test(label[i])) continue;
    const before = label.slice(0, i), after = label.slice(i + 1);
    if (glyphs[label[i]]) result.add(before + glyphs[label[i]] + after);
    if (/[a-z]$/.test(before) && /^[a-z]/.test(after)) {
      result.add(before + after);
      if (i % 3 === 0) result.add(before + ' ' + label.slice(i));
      if (i % 4 === 0) result.add(before + label[i] + label.slice(i));
    }
  }
  return [...result];
}

const descriptions = new Map();
for (const { name, fr, aliases = [] } of products) {
  for (const term of [name, fr, ...aliases]) {
    const key = receiptWords(term).join(' ');
    if (!key) throw Error('Empty description for ' + name);
    const prior = descriptions.get(key);
    descriptions.set(key, prior === undefined || prior === name ? name : null);
  }
}

// Train additional spelling prototypes without turning generated
// abbreviations into trusted auto-select rules.
const targets = new Set(products.map(p => p.name));
const extra = new Map();
for (const [name, ...labels] of [...publicLabels, ...reviewed]) {
  if (!targets.has(name)) throw Error('Unknown product ' + name);
  for (const value of labels) {
    const label = receiptWords(value).join(' ');
    if (descriptions.has(label)) continue;
    if (extra.has(label) && extra.get(label) !== name) throw Error('Ambiguous label ' + label);
    extra.set(label, name);
  }
}
for (const [key, value] of extra) descriptions.set(key, value);

// The benchmark imports this module to exclude even generated spellings.
const trainingTerms = require.main === module ? null : new Set();
const model = { names: [], features: Object.create(null), ambiguous: [] };
let samples = 0;
for (const [label, name] of descriptions) {
  if (!name) { model.ambiguous.push(label); continue; }
  const base = extra.has(label) ? [label] : examples(label.split(' '));
  const variants = [...new Set([...base, ...scanVariants(label)])]
    .filter(v => !descriptions.has(v) || descriptions.get(v) === name);
  if (!variants.length) continue;
  samples += variants.length;
  const counts = new Map();
  function add(text, weight) {
    trainingTerms?.add(text);
    const words = text.split(' ');
    const features = phraseGrams(words);
    for (const word of words) for (const gram of wordGrams(word)) features.add(gram);
    for (const gram of features) counts.set(gram, (counts.get(gram) ?? 0) + weight);
  }
  // Keep the correct spelling and typical contractions well represented.
  for (const variant of variants) add(variant, 1);
  add(label, variants.length * (extra.has(label) ? 1 : 1 / 3));
  const short = label.split(' ').map(abbreviate).join(' ');
  if (!extra.has(label) && !descriptions.has(short)) add(short, variants.length / 5);

  // A sparse nearest-centroid classifier. Prune rare noise and store
  // normalized weights in thousandths for small, fast posting lists.
  const weights = [...counts].filter(([, count]) => count >= variants.length * 0.06);
  const norm = Math.sqrt(weights.reduce((sum, [, weight]) => sum + weight * weight, 0));
  const id = model.names.push(name) - 1;
  for (const [gram, weight] of weights) {
    (model.features[gram] ??= []).push(id, Math.round(1000 * weight / norm));
  }
}
if (new Set(model.names).size !== products.length) throw Error('A product has no training data');
const json = JSON.stringify(model) + '\n';
if (trainingTerms) {
  module.exports = trainingTerms;
} else if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8').trim() !== json.trim()) throw Error('Run npm run train:receipts to refresh the model');
} else {
  fs.writeFileSync(output, json);
}
if (!trainingTerms) console.log({ products: products.length, extraLabels: extra.size, samples, prototypes: model.names.length,
  features: Object.keys(model.features).length, bytes: Buffer.byteLength(json) });
