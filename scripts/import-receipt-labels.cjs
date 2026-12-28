// Local, optional data preparation. See data/README.md for the source snapshot.
const fs = require('node:fs');
const path = require('node:path');
const { receiptWords } = require('../utils/receiptClassifier.ts');
const products = require('../data/products.json');
const key = text => receiptWords(text).join(' ');
const names = new Map(products.map(p => [key(p.name), p.name]));
const known = new Set(products.flatMap(p => [p.name, p.fr, ...(p.aliases ?? [])]).map(key));
const labels = new Map();
const folder = process.argv[2];
if (!folder) throw Error('Supply the directory containing the public JSONL files');

// Require evidence for every word. Truncated labels, like "WHITE", are
// dangerous if a size, a cut of meat or the actual product disappeared.
function shortened(token, word) {
  if (token === word) return true;
  if (token.length < 3 || token[0] !== word[0] || token.length < word.length * 0.45) return false;
  let i = 0;
  for (const c of word) if (token[i] === c) i++;
  return i === token.length;
}

for (const file of ['synthetic_lines', 'household_synth']) {
  const lines = fs.readFileSync(path.join(folder, file + '.jsonl'), 'utf8').trim().split('\n');
  for (const raw of lines) {
    const entry = JSON.parse(raw);
    if (file === 'synthetic_lines' && (entry.split !== 'train' || entry.generator === 'seed')) continue;
    if (!['grocery', 'retail', 'pharmacy'].includes(entry.store_type) || entry.confidence !== 'high') continue;
    const description = key(entry.name);
    const label = key(entry.label.replace(/^\d{4,5}\s+/, '')
      .replace(/\b\d+(?:[.]\d+)?\s*(?:oz|lb|ct|pk|rl|ml|g|kg|l)\b/gi, ''));
    if (!/^[a-z ]{6,42}$/.test(label) || known.has(label)) continue;
    // Reject collisions even if only one of the meanings is in our catalog.
    if (labels.has(label) && labels.get(label) !== description) labels.set(label, null);
    else labels.set(label, description);
  }
}

const examples = {};
for (const [label, description] of labels) {
  if (!names.has(description)) continue;
  const words = description.split(' '), tokens = label.split(' ');
  if (words.length !== tokens.length) continue;
  if (!tokens.every((t, i) => shortened(t, words[i])) &&
      !(words.length === 2 && tokens.every((t, i) => shortened(t, words[1 - i])))) continue;
  (examples[names.get(description)] ??= []).push(label);
}
const result = Object.keys(examples).sort().map(name => JSON.stringify([name, ...examples[name].sort()]));
fs.writeFileSync(path.join(__dirname, 'public-receipt-labels.json'), '[\n  ' + result.join(',\n  ') + '\n]\n');
console.log({ products: result.length, labels: Object.values(examples).flat().length });
