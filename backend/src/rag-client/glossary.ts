/* Sigles définis par un cours. Un sigle est souvent défini sur une autre page que celle qui l'emploie ;
   sans sa définition, le modèle l'invente. */

const ACRONYM = '[A-Z][A-Z0-9]{1,7}';
/* « fonds de roulement (FR) » */
const AFTER = new RegExp(`([^()\\n.;:•=]{4,90})\\(\\s*(${ACRONYM})\\s*\\)`, 'g');
/* « BLUE (Best Linear Unbiased Estimator) » */
const BEFORE = new RegExp(`(?<![\\p{L}\\p{N}])(${ACRONYM})\\s*\\(([^()\\n=]{5,80})\\)`, 'gu');
const WORD = /\p{L}+(?:['’]\p{L}+)?/gu;
const SMALL_WORDS = new Set('de du des d la le les l en et à au aux of the and for to'.split(' '));
const MAX_WORDS = 9;

const initial = (word: string) => word.split(/['’]/).at(-1)!.normalize('NFD').charAt(0).toUpperCase();
const isSmall = (word: string) => SMALL_WORDS.has(word.toLowerCase());

/* Les mots qui précèdent (ou suivent) le sigle et dont les initiales, petits mots à part, le forment */
function meaningOf(text: string, acronym: string, side: 'before' | 'after'): string | undefined {
  const words = text.match(WORD) ?? [];
  const letters = acronym.replace(/\d/g, '');
  for (let size = 2; size <= Math.min(words.length, MAX_WORDS); size++) {
    const part = side === 'before' ? words.slice(-size) : words.slice(0, size);
    if (isSmall(part[0]) || isSmall(part.at(-1)!)) continue;
    if (part.filter(w => !isSmall(w)).map(initial).join('') === letters) return part.join(' ');
  }
  return undefined;
}

/** Sigle → signification, d'après le texte d'un cours. La première définition l'emporte. */
export function glossary(passages: string[]): Record<string, string> {
  const found = new Map<string, string>();
  const add = (acronym: string, meaning: string | undefined) => {
    if (meaning && !found.has(acronym)) found.set(acronym, meaning);
  };
  for (const passage of passages) {
    const text = passage.replace(/\s+/g, ' ');
    for (const [, before, acronym] of text.matchAll(AFTER)) add(acronym, meaningOf(before, acronym, 'before'));
    for (const [, acronym, after] of text.matchAll(BEFORE)) add(acronym, meaningOf(after, acronym, 'after'));
  }
  return Object.fromEntries(found);
}
