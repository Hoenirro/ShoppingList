import brands from '../data/brands.json';

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');

export const cleanName = (s: string) => s.trim().replace(/\s+/g, ' ');
export const productKey = (s: string) => fold(cleanName(s)).replace(/[’']/g, '').replace(/[-\s]+/g, ' ');
export function brandKey(s: string) {
  const key = fold(s).replace(/[\s.'’\-&!®™]/g, '');
  return !key || key === 'generic' || key === 'nobrand' ? 'nobrand' : key;
}

// One insertion, deletion, substitution or adjacent transposition.
export function oneTypo(input: string, word: string) {
  if (Math.abs(input.length - word.length) > 1) return false;
  let i = 0;
  while (i < input.length && input[i] === word[i]) i++;
  if (input.length !== word.length) {
    return input.slice(i + Number(input.length > word.length)) === word.slice(i + Number(word.length > input.length));
  }
  return input.slice(i + 1) === word.slice(i + 1) ||
    (input[i] === word[i + 1] && input[i + 1] === word[i] && input.slice(i + 2) === word.slice(i + 2));
}

const builtIn = new Map(brands.map(b => [brandKey(b.name), b.name]));
const aliases = new Map<string, string | null>();
for (const { name, aliases: names } of brands) {
  for (const alias of names ?? []) {
    const key = brandKey(alias);
    aliases.set(key, aliases.has(key) ? null : name);
  }
}

export function brandBook(personal: string[]) {
  const names = new Map(builtIn);
  // Preserve local spelling and never rewrite existing products on load.
  for (const name of personal) names.set(brandKey(name), name);
  names.set('nobrand', 'no-brand');

  function resolve(input: string, allowCorrection = true) {
    const key = brandKey(input);
    const exact = names.get(key);
    if (exact) return exact;
    const typed = cleanName(input);
    if (!allowCorrection) return typed;
    const alias = aliases.get(key);
    if (alias) return names.get(brandKey(alias))!;
    // Short words and codes have too many plausible neighbours.
    if (key.length < 5 || key.length > 48 || /\d/.test(key)) return typed;
    let suggestion: string | undefined;
    for (const [candidate, name] of names) {
      if (candidate === 'nobrand' || candidate.length < 5 || !oneTypo(key, candidate)) continue;
      if (suggestion) return typed;
      suggestion = name;
    }
    return suggestion ?? typed;
  }
  return { names, resolve };
}
