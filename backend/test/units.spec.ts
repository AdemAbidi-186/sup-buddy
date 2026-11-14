import { chunk, countPdfPages } from '../src/modules/documents/documents.service';
import { masteryStatus } from '../src/modules/progress/progress.service';
import { sm2 } from '../src/modules/study/sm2';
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

describe('countPdfPages', () => {
  it('compte les objets /Type /Page sans compter /Pages', () => {
    const pdf = Buffer.from('<< /Type /Pages /Count 2 >> << /Type /Page >> << /Type/Page >>', 'latin1');
    expect(countPdfPages(pdf)).toBe(2);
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
