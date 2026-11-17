import { leaderGeometry } from './explainer.leaders';

// DOMRect minimal : seules les bornes servent au calcul
const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

describe('leaderGeometry', () => {
  const frame = rect(100, 50, 800, 500);

  it("sort par le bord droit de l'annotation quand l'accroche est à droite", () => {
    const { d, ax, ay } = leaderGeometry(rect(120, 70, 100, 40), rect(499, 299, 2, 2), frame);
    expect(ax).toBe(400);
    expect(ay).toBe(250);
    // bord droit (x 120), milieu (y 40), coude de 14 px vers la droite
    expect(d).toBe('M120 40H134L400 250');
  });

  it("sort par le bas quand l'accroche est sous l'annotation", () => {
    const { d } = leaderGeometry(rect(300, 70, 200, 40), rect(399, 399, 2, 2), frame);
    expect(d).toBe('M300 60V74L300 350');
  });

  it('ramène une accroche hors du cadre sur son bord', () => {
    const { ax, ay } = leaderGeometry(rect(120, 70, 100, 40), rect(1200, -300, 2, 2), frame);
    expect(ax).toBe(800);
    expect(ay).toBe(0);
  });
});
