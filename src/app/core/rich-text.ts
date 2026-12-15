/*
 * Mise en forme des réponses de l'assistant : formules LaTeX, gras, listes et titres.
 * Le texte est découpé en morceaux que le gabarit affiche ; il n'est jamais inséré comme du HTML.
 */

export type Inline =
  | { kind: 'text' | 'code'; text: string }
  | { kind: 'math'; text: string; display: boolean }
  | { kind: 'bold' | 'italic'; children: Inline[] };

export type Block =
  | { kind: 'paragraph' | 'heading'; children: Inline[] }
  | { kind: 'item'; children: Inline[]; level: number; marker: string }
  | { kind: 'math'; text: string }
  /* Bloc ```langage ; `closed` faux tant que la rédaction ne l'a pas fermé */
  | { kind: 'code'; lang: string; text: string; closed: boolean };

/* Un $ isolé reste un dollar (« 10 $ et 20 $ ») : pas d'espace à l'intérieur des $…$, ni de chiffre juste après */
const INLINE = new RegExp(
  [
    String.raw`\$\$(?<d1>.+?)\$\$`,
    String.raw`\\\[(?<d2>.+?)\\\]`,
    String.raw`\\\((?<m1>.+?)\\\)`,
    String.raw`\$(?!\s)(?<m2>(?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d)`,
    String.raw`\*\*(?!\s)(?<bold>.+?)(?<!\s)\*\*`,
    '`(?<code>[^`\\n]+)`',
    String.raw`(?<![\w*])\*(?![\s*])(?<italic>[^*\n]+?)(?<!\s)\*(?![\w*])`,
  ].join('|'),
  's',
);

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  while (text) {
    const match = INLINE.exec(text);
    if (!match) {
      out.push({ kind: 'text', text });
      break;
    }
    if (match.index) out.push({ kind: 'text', text: text.slice(0, match.index) });

    const g = match.groups!;
    const display = g['d1'] ?? g['d2'];
    const math = g['m1'] ?? g['m2'];
    if (display !== undefined) out.push({ kind: 'math', text: display.trim(), display: true });
    else if (math !== undefined) out.push({ kind: 'math', text: math.trim(), display: false });
    else if (g['code'] !== undefined) out.push({ kind: 'code', text: g['code'] });
    else if (g['bold'] !== undefined) out.push({ kind: 'bold', children: parseInline(g['bold']) });
    else out.push({ kind: 'italic', children: parseInline(g['italic']) });
    text = text.slice(match.index + match[0].length);
  }
  return out;
}

/** Le code est-il un bloc Python complet, que l'API sait retrouver et exécuter (même règle que chats.service.ts) ? */
export function isPython(block: Block): boolean {
  return block.kind === 'code' && block.closed && (block.lang === 'python' || block.lang === 'py');
}

/* Formule seule entre $$…$$ ou \[…\], éventuellement sur plusieurs lignes */
const DISPLAY_MATH = /^[ \t]*(?:\$\$([^$]+?)\$\$|\\\[([\s\S]+?)\\\])[ \t]*$/m;

/* Bloc de code ```python … ``` ; un bloc encore ouvert (réponse en cours) va jusqu'à la fin */
const FENCE = /```([\w+-]*)[^\S\n]*\n([\s\S]*?)(```|$)/;

export function parseBlocks(text: string): Block[] {
  const fence = FENCE.exec(text);
  if (fence) {
    return [
      ...parseBlocks(text.slice(0, fence.index)),
      { kind: 'code', lang: fence[1].toLowerCase(), text: fence[2].replace(/\n$/, ''), closed: fence[3] === '```' },
      ...parseBlocks(text.slice(fence.index + fence[0].length)),
    ];
  }

  const math = DISPLAY_MATH.exec(text);
  if (math) {
    return [
      ...parseBlocks(text.slice(0, math.index)),
      { kind: 'math', text: (math[1] ?? math[2]).trim() },
      ...parseBlocks(text.slice(math.index + math[0].length)),
    ];
  }

  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', children: parseInline(paragraph.join('\n')) });
    paragraph = [];
  };

  for (const line of text.split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    const item = /^(\s*)([-*•]|\d{1,3}[.)])\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: 'heading', children: parseInline(heading[1]) });
    } else if (item) {
      flush();
      const [, indent, marker, content] = item;
      blocks.push({
        kind: 'item',
        level: Math.min(3, Math.floor(indent.length / 2)),
        marker: /\d/.test(marker) ? marker : '•',
        children: parseInline(content),
      });
    } else if (line.trim()) {
      paragraph.push(line);
    } else {
      flush();
    }
  }
  flush();
  return blocks;
}
