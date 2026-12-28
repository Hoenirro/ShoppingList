// Run with Node 22.18+ from the project root. No network or device data.
const fs = require('node:fs');
const path = require('node:path');
const { receiptWords, wordGrams, phraseGrams } = require('../utils/receiptClassifier.ts');
const products = require('../data/products.json');
const output = path.resolve(__dirname, '../data/receiptModel.json');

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

const descriptions = new Map();
for (const { name, fr, aliases = [] } of products) {
  for (const term of [name, fr, ...aliases]) {
    const key = receiptWords(term).join(' ');
    if (!key) throw Error('Empty description for ' + name);
    const prior = descriptions.get(key);
    descriptions.set(key, prior === undefined || prior === name ? name : null);
  }
}

const model = { names: [], features: Object.create(null), ambiguous: [] };
let samples = 0;
for (const [label, name] of descriptions) {
  if (!name) { model.ambiguous.push(label); continue; }
  const variants = examples(label.split(' '));
  if (!variants.length) continue;
  samples += variants.length;
  const counts = new Map();
  function add(text, weight) {
    const words = text.split(' ');
    const features = phraseGrams(words);
    for (const word of words) for (const gram of wordGrams(word)) features.add(gram);
    for (const gram of features) counts.set(gram, (counts.get(gram) ?? 0) + weight);
  }
  // Keep the correct spelling and typical contractions well represented.
  for (const variant of variants) add(variant, 1);
  add(label, variants.length / 3);
  add(label.split(' ').map(abbreviate).join(' '), variants.length / 5);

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
if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8').trim() !== json.trim()) throw Error('Run npm run train:receipts to refresh the model');
} else {
  fs.writeFileSync(output, json);
}
console.log({ products: products.length, samples, prototypes: model.names.length,
  features: Object.keys(model.features).length, bytes: Buffer.byteLength(json) });
