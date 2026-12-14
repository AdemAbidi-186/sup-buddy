/* Lettres et chiffres seulement : le PDF et le passage n'ont ni les mêmes espaces, ni les mêmes accents */
const bare = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/* Un fragment plus court (« de », « il doit y ») se retrouve partout : il suit ses voisins */
const MIN_LENGTH = 12;
/* Au-delà, le passage est presque toute la page : la surligner en entier n'aiderait pas */
const MAX_SHARE = 0.85;

/**
 * Pour chaque fragment de texte d'une page de PDF, dit s'il appartient au passage cité.
 * Ne dépend pas de l'ordre des fragments, qui varie d'un lecteur de PDF à l'autre.
 */
export function matchPassage(fragments: string[], passage: string): boolean[] {
  const target = bare(passage);
  const parts = fragments.map(bare);
  const found = parts.map(p => (p.length >= MIN_LENGTH ? target.includes(p) : null));

  const neighbour = (from: number, step: 1 | -1) => {
    for (let i = from + step; i >= 0 && i < found.length; i += step) if (found[i] !== null) return !!found[i];
    return false;
  };
  const result = found.map((f, i) => f ?? (target.includes(parts[i]) && neighbour(i, -1) && neighbour(i, 1)));

  const total = parts.reduce((n, p) => n + p.length, 0);
  const matched = parts.reduce((n, p, i) => n + (result[i] ? p.length : 0), 0);
  return matched > MAX_SHARE * total ? result.map(() => false) : result;
}
