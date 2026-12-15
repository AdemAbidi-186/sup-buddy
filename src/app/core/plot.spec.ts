import { compileExpr, evaluatePlot, parsePlot, PlotError } from './plot';

const f = (expr: string, scope: Record<string, number> = {}) => compileExpr(expr, new Set(Object.keys(scope)))(scope);

describe('expressions de graphique', () => {
  it('calcule comme en mathématiques', () => {
    expect(f('2x^2 + 1', { x: 3 })).toBe(19);
    expect(f('-x^2', { x: 2 })).toBe(-4);
    expect(f('2^-1')).toBe(0.5);
    expect(f('(x+1)(x-1)', { x: 3 })).toBe(8);
    expect(f('x(x+1)', { x: 2 })).toBe(6);
    expect(f('sin(pi/2) + sqrt(16) + abs(-1)')).toBe(6);
    expect(f('2π')).toBeCloseTo(2 * Math.PI);
    expect(f('x**2', { x: 3 })).toBe(9);
    expect(f('(x > 0) * x', { x: -2 })).toBe(-0);
    expect(f('max(1, 2, 3)')).toBe(3);
    expect(f('sinc(0)')).toBe(1);
  });

  it("n'évalue jamais de code : noms et caractères inconnus refusés", () => {
    for (const bad of ['alert(1)', 'x.constructor', 'window', 'constructor', '__proto__', '"a"', '`x`', 'x; y', 'x = 1', 'sin']) {
      expect(() => compileExpr(bad, new Set(['x']))).toThrow(PlotError);
    }
    expect(() => compileExpr('('.repeat(60) + '1' + ')'.repeat(60), new Set())).toThrow(PlotError);
  });
});

describe('parsePlot', () => {
  it('lit les quatre formes de ASK', () => {
    expect(parsePlot('z = sin(sqrt(x^2 + y^2))\nx: -10, 10\ny: -10, 10\ntitle: Sinus').kind).toBe('surface');
    expect(parsePlot('y = sin(x)\ny = cos(x)\nx: 0, 2pi').curves).toEqual(['sin(x)', 'cos(x)']);
    const helix = parsePlot('x = cos(t)\ny = sin(t)\nz = t\nt: 0, 6pi');
    expect([helix.kind, helix.is3d]).toEqual(['param_curve', true]);
    expect(parsePlot('x = cos(u) sin(v)\ny = sin(u) sin(v)\nz = cos(v)').kind).toBe('param_surface');
  });

  it('lit un nuage de points, avec étiquettes et séries nommées (constellation)', () => {
    const spec = parsePlot([
      'points MAQ-8: (-2, 2) "000", (0, 2), (2, 2) "010"',
      'points: (1, 0) (d*cos(pi/3), d*sin(pi/3))',
      'param d = 1 [0.5, 3]',
      'title: Constellations',
    ].join('\n'));
    expect([spec.kind, spec.is3d, spec.title]).toEqual(['points', false, 'Constellations']);
    const data = evaluatePlot(spec);
    expect(data.series[0]).toEqual({ name: 'MAQ-8', x: [-2, 0, 2], y: [2, 2, 2], labels: ['000', '', '010'] });
    expect(evaluatePlot(spec, { d: 2 }).series[1].y[1]).toBeCloseTo(Math.sqrt(3));
  });

  it('calcule les valeurs, avec des trous là où la fonction n\'existe pas', () => {
    const data = evaluatePlot(parsePlot('y = 1/x\nx: -1, 1\npoints: 11'));
    expect((data.x as number[])[5]).toBeCloseTo(0);
    expect([data.curves![0][0], data.curves![0][5], data.curves![0][10]]).toEqual([-1, null, 1]);
    const surface = evaluatePlot(parsePlot('z = x + y\nx: 0, 1\ny: 0, 1\nz: 0, 1.5\npoints: 10'));
    expect((surface.z as (number | null)[][])[9][9]).toBeNull();
  });

  it('applique les curseurs', () => {
    const spec = parsePlot('y = k x\nparam k = 2 [0, 5]\nx: 0, 1\npoints: 10');
    expect(spec.params).toEqual([{ name: 'k', value: 2, min: 0, max: 5 }]);
    expect(evaluatePlot(spec, { k: 3 }).curves![0][9]).toBe(3);
  });

  it('explique ce qui ne va pas', () => {
    expect(() => parsePlot('bonjour')).toThrow(/Ligne illisible/);
    expect(() => parsePlot('y = foo(x)')).toThrow(/Nom inconnu/);
    expect(() => parsePlot('x: 5, 1\ny = x')).toThrow(/Intervalle invalide/);
    expect(() => parsePlot('z = x\npoints: (1, 2)')).toThrow(/points/);
    expect(() => parsePlot('points: (1)')).toThrow(/deux ou trois/);
    expect(() => parsePlot('')).toThrow(PlotError);
  });

  it('limite la taille du calcul', () => {
    expect(parsePlot('z = x y\npoints: 100000').samples).toBe(150);
    const many = 'points: ' + Array.from({ length: 300 }, (_, i) => `(${i}, 0)`).join(' ');
    expect(() => parsePlot(many)).toThrow(/256/);
  });
});
