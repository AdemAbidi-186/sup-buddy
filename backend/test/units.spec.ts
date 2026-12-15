import { chunk, decodeText, joinPassages, scannedNote } from '../src/modules/documents/documents.service';
import { masteryStatus } from '../src/modules/progress/progress.service';
import { sm2 } from '../src/modules/study/sm2';
import { glossary } from '../src/rag-client/glossary';
import { tokenize } from '../src/rag-client/rag-client.service';

describe('sm2', () => {
  const fresh = { easiness: 2.5, interval: 0, repetitions: 0 };

  it('espace les révisions 1, 6 puis n × facilité jours quand on se souvient', () => {
    const first = sm2(fresh, 4);
    const second = sm2(first, 4);
    const third = sm2(second, 4);
    expect([first.interval, second.interval, third.interval]).toEqual([1, 6, Math.round(6 * third.easiness)]);
  });

  it('remet la carte à 1 jour après un oubli', () => {
    const learned = { easiness: 2.5, interval: 15, repetitions: 4 };
    expect(sm2(learned, 1)).toMatchObject({ interval: 1, repetitions: 0 });
  });

  it('ne descend jamais la facilité sous 1,3', () => {
    let state = fresh;
    for (let i = 0; i < 10; i++) state = sm2(state, 0);
    expect(state.easiness).toBe(1.3);
  });
});

describe('tokenize', () => {
  it('retire accents, ponctuation et mots vides de la question', () => {
    expect(tokenize('Quelle est la différence entre une LED et un laser ?')).toEqual(['led', 'laser']);
  });
});

describe('chunk', () => {
  it('regroupe les paragraphes en segments de taille bornée', () => {
    const para = 'a'.repeat(500);
    const chunks = chunk(`${para}\n\n${para}\n\n${para}`, 800);
    expect(chunks).toHaveLength(3);
  });

  it('ignore les textes vides', () => {
    expect(chunk('   \n\n  ')).toEqual([]);
  });
});

describe('decodeText', () => {
  it('garde les accents en UTF-8 comme en Windows-1252', () => {
    expect(decodeText(Buffer.from('fréquence', 'utf8'))).toBe('fréquence');
    expect(decodeText(Buffer.from('fréquence', 'latin1'))).toBe('fréquence');
  });
});

describe('scannedNote', () => {
  it('liste les pages non lues, en abrégeant les longues listes', () => {
    expect(scannedNote([4])).toBe('1 page scannée non lue : 4');
    expect(scannedNote([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe('9 pages scannées non lues : 1, 2, 3, 4, 5, 6, 7, 8…');
    expect(scannedNote([3], 'Service arrêté.')).toBe('1 page scannée non lue : 3. Service arrêté.');
    expect(scannedNote([1, 2, 3, 4, 5, 6, 7, 8, 9], 'Service arrêté.')).toBe('9 pages scannées non lues : 1, 2, 3, 4, 5, 6, 7, 8… Service arrêté.');
  });
});

describe('masteryStatus', () => {
  it.each([
    [95, 'mastered'],
    [80, 'mastered'],
    [60, 'review_needed'],
    [30, 'critical'],
  ])('%i %% → %s', (pct, status) => {
    expect(masteryStatus(pct)).toBe(status);
  });
});

describe('joinPassages', () => {
  it('recolle les passages qui se chevauchent, sépare les autres', () => {
    expect(joinPassages(['Le laser émet une onde cohérente.', 'une onde cohérente. Elle est directive.', 'Autre bloc.'])).toBe(
      'Le laser émet une onde cohérente. Elle est directive.\n\nAutre bloc.',
    );
    expect(joinPassages([])).toBe('');
  });
});

describe('glossary', () => {
  it('relève les sigles définis par le cours, dans les deux sens', () => {
    expect(
      glossary([
        'Cette marge est appelée fonds de roulement (FR). Le besoin en fonds de roulement (BFR) en dépend.',
        'Estimateur BLUE (Best Linear Unbiased Estimator). Le Chiffre d’Affaires Hors Taxes (CAHT).',
        'Plus loin, FR (facteur de réduction).',
      ]),
    ).toEqual({
      FR: 'fonds de roulement',
      BFR: 'besoin en fonds de roulement',
      BLUE: 'Best Linear Unbiased Estimator',
      CAHT: 'Chiffre d’Affaires Hors Taxes',
    });
  });

  it('ignore une parenthèse qui ne définit rien', () => {
    expect(glossary(['Les passifs courants (PCE) et les actifs (voir AC).', 'En Europe (UE), la bande (GSM) suffit.'])).toEqual({});
  });
});
