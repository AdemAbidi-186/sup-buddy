import { matchPassage } from './passage-match';

describe('matchPassage', () => {
  const page = ['Chapitre 2 : les sources optiques', 'Le laser émet une', 'onde', 'cohérente et directive.', 'La photodiode convertit la lumière', 'émet une', 'courant électrique.'];

  it('retrouve le passage malgré les espaces, la casse et les accents', () => {
    expect(matchPassage(page, 'LE LASER  émet une onde\ncohérente et directive.')).toEqual([false, true, true, true, false, false, false]);
  });

  it('ignore un petit mot isolé, présent partout', () => {
    expect(matchPassage(page, 'Une phrase en plus, sans rapport')).toEqual(page.map(() => false));
  });

  it('ne surligne pas toute la page', () => {
    expect(matchPassage(page, page.join(' '))).toEqual(page.map(() => false));
  });
});
