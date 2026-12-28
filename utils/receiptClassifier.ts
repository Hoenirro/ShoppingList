// Shared by the offline trainer and the app. Each column is a learned
// prototype for one spelling or language of a product.
export type ReceiptModel = {
  names: string[];
  // Each posting list holds [id, weight, id, weight, ...].
  features: Record<string, number[]>;
  ambiguous: string[];
};

export function receiptWords(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/);
}

export function wordGrams(word: string) {
  const padded = '^' + word + '$';
  const grams = new Set<string>();
  for (let n = 2; n <= 4; n++) {
    for (let i = 0; i + n <= padded.length; i++) grams.add(padded.slice(i, i + n));
  }
  return grams;
}

// Keep word order as an additional cue for terms like milk chocolate.
export function phraseGrams(words: string[]) {
  const grams = new Set<string>();
  for (let i = 1; i < words.length; i++) {
    const left = words[i - 1], right = words[i];
    grams.add(left[0] + '_' + right[0]);
    grams.add(left.slice(-2) + '_' + right.slice(0, 2));
  }
  return grams;
}

// Compare a noisy description with the normalized class centroids. Scores
// measure similarity, not probabilities. Multiple languages can vote for the
// same product without competing with each other for second place.
export function predictReceiptProduct(input: string, model: ReceiptModel) {
  if (input.length > 80 || /[@$€£=/]/.test(input)) return;
  const words = receiptWords(input);
  if (words.length > 6 || words.join('').length < 6 || model.ambiguous.includes(words.join(' '))) return;
  if (words.some(word => /^\d+$/.test(word) || /\d{2}/.test(word))) return;

  const scores = new Float32Array(model.names.length);
  const grams = phraseGrams(words);
  const groups = words.map(wordGrams);
  for (const group of groups) for (const gram of group) grams.add(gram);
  for (const gram of grams) {
    const entries = model.features[gram];
    if (!entries) continue;
    for (let i = 0; i < entries.length; i += 2) scores[entries[i]] += entries[i + 1];
  }
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
  const norm = 1000 * Math.sqrt(grams.size);
  if (scores[best] < norm * 0.56) return;
  const name = model.names[best];
  for (let i = 0; i < scores.length; i++) {
    if (model.names[i] !== name && scores[best] - scores[i] < norm * 0.10) return;
  }

  // Reject an unexplained word even when the rest looks familiar, e.g.
  // "chicken shampoo" must not become either "chicken" or "shampoo".
  for (const group of groups) {
    let matched = 0;
    for (const gram of group) {
      const entries = model.features[gram];
      if (entries?.some((id, i) => i % 2 === 0 && id === best)) matched++;
    }
    if (matched < group.size * 0.35) return;
  }
  return name;
}
