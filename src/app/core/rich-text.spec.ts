import { parseBlocks, parseInline, isPython } from './rich-text';

const math = (text: string, display = false) => ({ kind: 'math', text, display });
const plain = (text: string) => ({ kind: 'text', text });

describe('parseInline', () => {
  it('reconnaît les quatre écritures de formules', () => {
    expect(parseInline('Soit $E = mc^2$ ici')).toEqual([plain('Soit '), math('E = mc^2'), plain(' ici')]);
    expect(parseInline('\\(a_1\\)')).toEqual([math('a_1')]);
    expect(parseInline('$$x$$')).toEqual([math('x', true)]);
    expect(parseInline('\\[ y \\]')).toEqual([math('y', true)]);
  });

  it('laisse les prix et les formules inachevées en texte', () => {
    expect(parseInline('entre 10 $ et 20 $ par mois')).toEqual([plain('entre 10 $ et 20 $ par mois')]);
    expect(parseInline('de $5 à $10')).toEqual([plain('de $5 à $10')]);
    /* Réponse en cours de rédaction */
    expect(parseInline('Soit $\\frac{a}{')).toEqual([plain('Soit $\\frac{a}{')]);
  });

  it('gère le gras autour d’une formule, sans toucher aux multiplications', () => {
    expect(parseInline('**Gain $G$**')).toEqual([{ kind: 'bold', children: [plain('Gain '), math('G')] }]);
    expect(parseInline('2 * 3 * 4 et a*b*c')).toEqual([plain('2 * 3 * 4 et a*b*c')]);
  });

  it('ne produit jamais de HTML', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([plain('<img src=x onerror=alert(1)>')]);
  });
});

describe('parseBlocks', () => {
  it('sépare titres, listes, paragraphes et formules seules', () => {
    const blocks = parseBlocks('## Laser\nUne onde\ncohérente.\n\n1. Pompage\n  - Miroir\n$$\nG = e^{gL}\n$$\nFin.');
    expect(blocks).toEqual([
      { kind: 'heading', children: [plain('Laser')] },
      { kind: 'paragraph', children: [plain('Une onde\ncohérente.')] },
      { kind: 'item', level: 0, marker: '1.', children: [plain('Pompage')] },
      { kind: 'item', level: 1, marker: '•', children: [plain('Miroir')] },
      { kind: 'math', text: 'G = e^{gL}' },
      { kind: 'paragraph', children: [plain('Fin.')] },
    ]);
  });
});

describe('blocs de code', () => {
  it('garde le code tel quel, sans formules ni listes', () => {
    const blocks = parseBlocks('Voici :\n\n```python\nx = 2 * 3  # $a$\n- 1\n```\nFin.');
    expect(blocks).toEqual([
      { kind: 'paragraph', children: [plain('Voici :')] },
      { kind: 'code', lang: 'python', text: 'x = 2 * 3  # $a$\n- 1', closed: true },
      { kind: 'paragraph', children: [plain('Fin.')] },
    ]);
    expect(isPython(blocks[1])).toBe(true);
  });

  it('affiche un bloc encore ouvert pendant la rédaction, sans le rendre exécutable', () => {
    const [, code] = parseBlocks('Calcul :\n```py\nprint(1');
    expect(code).toEqual({ kind: 'code', lang: 'py', text: 'print(1', closed: false });
    expect(isPython(code)).toBe(false);
  });
});

describe('blocs de graphique', () => {
  it('reconnaît un bloc plot, complet ou en cours de rédaction', () => {
    expect(parseBlocks('Voici :\n```plot\ny = x^2\n```')[1]).toEqual({ kind: 'code', lang: 'plot', text: 'y = x^2', closed: true });
    expect(parseBlocks('```plot\ny = x')[0]).toMatchObject({ lang: 'plot', closed: false });
  });
});
