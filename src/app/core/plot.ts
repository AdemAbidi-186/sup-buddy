/*
 * Graphiques décrits dans un bloc ```plot (même format que ASK, src/plot3d.py), dessinés dans le navigateur.
 *
 *   z = f(x, y)                              surface
 *   y = f(x)                                 courbes (plusieurs lignes « y = » permises)
 *   x = f(t), y = g(t) [, z = h(t)]          courbe paramétrée, plane ou dans l'espace
 *   x, y, z fonctions de u et v              surface paramétrée
 *   points: (x, y) "étiquette", (x, y), …    nuage de points (constellation), en plus de ASK ;
 *                                            « points MAQ-8: … » nomme la série, (x, y, z) la place dans l'espace
 * Options : « x: a, b » (et y, z, t, u, v), « title: … », « param k = 1 [0, 5] » (curseur), « points: 80 » (finesse).
 *
 * Les expressions sont lues par un petit analyseur : nombres, variables, opérateurs et une liste fermée de fonctions.
 * Rien n'est évalué comme du code JavaScript.
 */

export class PlotError extends Error {}

type Scope = Record<string, number>;
type Fn = (scope: Scope) => number;

const sinc = (v: number) => (v === 0 ? 1 : Math.sin(v) / v);
const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan,
  atan2: Math.atan2, arctan2: Math.atan2,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  exp: Math.exp, log: Math.log, ln: Math.log, log10: Math.log10, log2: Math.log2,
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, sign: Math.sign, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  pow: Math.pow, min: Math.min, max: Math.max,
  sinc, heaviside: v => (v > 0 ? 1 : v < 0 ? 0 : 0.5), rect: v => (Math.abs(v) <= 0.5 ? 1 : 0),
};
const CONSTANTS: Scope = { pi: Math.PI, e: Math.E, c: 299792458, g: 9.81 };

const MAX_TEXT = 6000;
const MAX_EXPR = 400;
const MAX_DEPTH = 40;
const MAX_GRID = 150;
const MAX_SAMPLES = 2000;
const MAX_POINTS = 256;
const MAX_SERIES = 8;
const MAX_CURVES = 8;
const MAX_PARAMS = 6;
const DEFAULT_RANGE: [number, number] = [-5, 5];

/* -- expressions ---------------------------------------------------------------------- */

type Token = { type: 'num'; value: number } | { type: 'name'; value: string } | { type: 'op'; value: string };

function normalize(expr: string): string {
  return expr
    .replace(/\*\*/g, '^')
    .replace(/[×·]/g, '*')
    .replace(/[−–]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  const re = /\s*(?:(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_]\w*)|(<=|>=|[-+*/^%(),<>]))/y;
  let i = 0;
  const text = normalize(expr);
  while (i < text.length) {
    if (/^\s*$/.test(text.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(text);
    if (!m) throw new PlotError(`Caractère inattendu dans « ${expr} »`);
    i = re.lastIndex;
    const next: Token = m[1] !== undefined ? { type: 'num', value: Number(m[1]) }
      : m[2] !== undefined ? { type: 'name', value: m[2] }
      : { type: 'op', value: m[3] };
    // Multiplication sous-entendue : 2x, 2(x+1), (x+1)(x-1), (x+1)x, x(x+1)
    const prev = tokens[tokens.length - 1];
    const prevEnds = prev && (prev.type === 'num' || (prev.type === 'op' && prev.value === ')')
      || (prev.type === 'name' && !Object.hasOwn(FUNCTIONS, prev.value)));
    const nextStarts = next.type !== 'op' || next.value === '(';
    if (prevEnds && nextStarts) tokens.push({ type: 'op', value: '*' });
    tokens.push(next);
  }
  return tokens;
}

/* Compile une expression en fonction ; `variables` : les noms permis en plus des constantes */
export function compileExpr(expr: string, variables: ReadonlySet<string>): Fn {
  if (expr.length > MAX_EXPR) throw new PlotError('Expression trop longue');
  const tokens = tokenize(expr);
  if (!tokens.length) throw new PlotError('Expression vide');
  let pos = 0;
  let depth = 0;
  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.type === 'op' && peek()!.value === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new PlotError(`« ${v} » attendu dans « ${expr} »`);
    pos++;
  };
  const deeper = <T>(f: () => T): T => {
    if (++depth > MAX_DEPTH) throw new PlotError('Expression trop imbriquée');
    const r = f();
    depth--;
    return r;
  };

  const comparison = (): Fn => deeper(() => {
    const left = additive();
    const op = peek();
    if (op?.type === 'op' && ['<', '<=', '>', '>='].includes(op.value)) {
      pos++;
      const right = additive();
      switch (op.value) {
        case '<': return s => +(left(s) < right(s));
        case '<=': return s => +(left(s) <= right(s));
        case '>': return s => +(left(s) > right(s));
        default: return s => +(left(s) >= right(s));
      }
    }
    return left;
  });
  const additive = (): Fn => {
    let left = term();
    while (isOp('+') || isOp('-')) {
      const op = tokens[pos++].value;
      const a = left, b = term();
      left = op === '+' ? s => a(s) + b(s) : s => a(s) - b(s);
    }
    return left;
  };
  const term = (): Fn => {
    let left = unary();
    while (isOp('*') || isOp('/') || isOp('%')) {
      const op = tokens[pos++].value;
      const a = left, b = unary();
      left = op === '*' ? s => a(s) * b(s) : op === '/' ? s => a(s) / b(s) : s => a(s) % b(s);
    }
    return left;
  };
  const unary = (): Fn => deeper(() => {
    if (isOp('-')) { pos++; const a = unary(); return s => -a(s); }
    if (isOp('+')) { pos++; return unary(); }
    return power();
  });
  const power = (): Fn => {
    const base = primary();
    if (isOp('^')) {
      pos++;
      const exp = unary();
      return s => Math.pow(base(s), exp(s));
    }
    return base;
  };
  const primary = (): Fn => {
    const t = peek();
    if (!t) throw new PlotError(`Expression incomplète : « ${expr} »`);
    pos++;
    if (t.type === 'num') { const v = t.value; return () => v; }
    if (t.type === 'op') {
      if (t.value !== '(') throw new PlotError(`« ${t.value} » inattendu dans « ${expr} »`);
      const inner = comparison();
      expect(')');
      return inner;
    }
    const name = t.value;
    if (isOp('(') && Object.hasOwn(FUNCTIONS, name)) {
      pos++;
      const args: Fn[] = [comparison()];
      while (isOp(',')) { pos++; args.push(comparison()); }
      expect(')');
      const f = FUNCTIONS[name];
      return args.length === 1 ? (a => s => f(a(s)))(args[0]) : s => f(...args.map(a => a(s)));
    }
    if (variables.has(name)) {
      return s => s[name];
    }
    if (Object.hasOwn(CONSTANTS, name)) { const v = CONSTANTS[name]; return () => v; }
    if (Object.hasOwn(FUNCTIONS, name)) throw new PlotError(`« ${name} » s'écrit avec des parenthèses : ${name}(…)`);
    throw new PlotError(`Nom inconnu « ${name} » dans « ${expr} »`);
  };

  const fn = comparison();
  if (pos < tokens.length) throw new PlotError(`Fin inattendue dans « ${expr} »`);
  return fn;
}

function constant(expr: string): number {
  const v = compileExpr(expr, new Set())({});
  if (!Number.isFinite(v)) throw new PlotError(`Valeur invalide : ${expr}`);
  return v;
}

/* Découpe au premier niveau de parenthèses : « a, f(b, c) » → ["a", "f(b, c)"] */
function splitTop(text: string, sep = ','): string[] {
  const parts: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === sep && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts.map(p => p.trim()).filter(Boolean);
}

function range(text: string): [number, number] {
  const cleaned = text.trim().replace(/^[[(]|[\])]$/g, '');
  let parts = splitTop(cleaned, ',');
  if (parts.length !== 2) parts = splitTop(cleaned, ';');
  if (parts.length !== 2) parts = cleaned.split(/\s+to\s+|\.\./).map(p => p.trim()).filter(Boolean);
  if (parts.length !== 2) throw new PlotError(`Un intervalle demande deux valeurs : ${text}`);
  const [low, high] = parts.map(constant);
  if (low >= high) throw new PlotError(`Intervalle invalide : ${text}`);
  return [low, high];
}

/* -- description ----------------------------------------------------------------------- */

export type PlotKind = 'curve2d' | 'surface' | 'param_curve' | 'param_surface' | 'points';

export interface PlotParam { name: string; value: number; min: number; max: number }

interface PointSpec { coords: Fn[]; label: string }
interface SeriesSpec { name: string; points: PointSpec[] }

export interface PlotSpec {
  kind: PlotKind;
  is3d: boolean;
  title: string;
  /* Les équations telles qu'écrites, pour la légende */
  equations: Record<string, string>;
  curves: string[];
  ranges: Record<string, [number, number]>;
  zRange: [number, number] | null;
  params: PlotParam[];
  samples: number;
  compiled: Record<string, Fn>;
  compiledCurves: Fn[];
  series: SeriesSpec[];
}

function parsePoints(text: string, allowed: ReadonlySet<string>): PointSpec[] {
  const points: PointSpec[] = [];
  const re = /\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*(?:"([^"]{0,40})"|«\s*([^»]{0,40}?)\s*»)?\s*[,;]?/y;
  let i = 0;
  while (i < text.length && text.slice(i).trim()) {
    re.lastIndex = i;
    const m = re.exec(text);
    if (!m) throw new PlotError(`Points attendus sous la forme (x, y) : ${text.slice(i, i + 40)}`);
    i = re.lastIndex;
    const coords = splitTop(m[1]);
    if (coords.length < 2 || coords.length > 3) throw new PlotError(`Un point a deux ou trois coordonnées : (${m[1]})`);
    points.push({ coords: coords.map(c => compileExpr(c, allowed)), label: (m[2] ?? m[3] ?? '').trim() });
    if (points.length > MAX_POINTS) throw new PlotError(`Pas plus de ${MAX_POINTS} points par série`);
  }
  if (!points.length) throw new PlotError('Aucun point');
  return points;
}

function namesIn(expr: string): Set<string> {
  return new Set(tokenize(expr).filter(t => t.type === 'name').map(t => t.value as string));
}

export function parsePlot(text: string): PlotSpec {
  if (text.length > MAX_TEXT) throw new PlotError('Description trop longue');
  const equations: Record<string, string> = {};
  const curves: string[] = [];
  const ranges: Record<string, [number, number]> = {};
  const params: PlotParam[] = [];
  const pointLines: { name: string; text: string }[] = [];
  let title = '';
  let samples: number | null = null;

  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const param = /^param\s+([A-Za-z_]\w*)\s*=\s*([^[]+?)\s*(?:\[(.+)\])?$/i.exec(line);
    if (param) {
      const value = constant(param[2]);
      const [min, max] = param[3] ? range(param[3]) : [value - 5, value + 5];
      if (params.length >= MAX_PARAMS) throw new PlotError(`Pas plus de ${MAX_PARAMS} curseurs`);
      params.push({ name: param[1], value: Math.min(max, Math.max(min, value)), min, max });
      continue;
    }
    const pts = /^points(?:\s+([^:]{1,40}))?\s*:\s*(.+)$/i.exec(line);
    if (pts && pts[2].trim().startsWith('(')) {
      if (pointLines.length >= MAX_SERIES) throw new PlotError(`Pas plus de ${MAX_SERIES} séries de points`);
      pointLines.push({ name: (pts[1] ?? '').trim(), text: pts[2] });
      continue;
    }
    const option = /^(title|titre|points|x|y|z|t|u|v)\s*:\s*(.+)$/i.exec(line);
    if (option) {
      const key = option[1].toLowerCase();
      const value = option[2].trim();
      if (key === 'title' || key === 'titre') title = value.slice(0, 120);
      else if (key === 'points') samples = Math.round(constant(value));
      else ranges[key] = range(value);
      continue;
    }
    const equation = /^([xyz])\s*(?:\([^)]*\))?\s*=\s*(.+)$/.exec(line);
    if (equation) {
      if (equation[1] === 'y') {
        if (curves.length >= MAX_CURVES) throw new PlotError(`Pas plus de ${MAX_CURVES} courbes`);
        curves.push(equation[2]);
      }
      equations[equation[1]] = equation[2];
      continue;
    }
    throw new PlotError(`Ligne illisible : ${raw.trim().slice(0, 80)}`);
  }

  const paramNames = new Set(params.map(p => p.name));
  const used = new Set<string>();
  for (const e of Object.values(equations)) for (const n of namesIn(e)) used.add(n);
  const keys = Object.keys(equations).sort().join('');

  let kind: PlotKind;
  let inputs: string[];
  if (!keys && pointLines.length) [kind, inputs] = ['points', []];
  else if (keys === 'z') [kind, inputs] = ['surface', ['x', 'y']];
  else if (keys === 'y' && !['t', 'u', 'v'].some(n => used.has(n) && !paramNames.has(n))) [kind, inputs] = ['curve2d', ['x']];
  else if (keys === 'xyz' && (used.has('u') || used.has('v'))) [kind, inputs] = ['param_surface', ['u', 'v']];
  else if ((keys === 'xy' || keys === 'xyz') && used.has('t')) [kind, inputs] = ['param_curve', ['t']];
  else throw new PlotError('Écrivez z = f(x, y), y = f(x), x et y (et z) en fonction de t (ou de u et v), ou points: (x, y), …');

  if (pointLines.length && kind !== 'points' && kind !== 'curve2d') {
    throw new PlotError('Les points se combinent seulement avec des courbes y = f(x)');
  }

  const allowed = new Set([...inputs, ...paramNames]);
  const compiled: Record<string, Fn> = {};
  let compiledCurves: Fn[] = [];
  if (kind === 'curve2d') compiledCurves = curves.map(c => compileExpr(c, allowed));
  else for (const [target, expr] of Object.entries(equations)) compiled[target] = compileExpr(expr, allowed);

  const series = pointLines.map(p => ({ name: p.name, points: parsePoints(p.text, paramNames) }));
  const point3d = series.some(s => s.points.some(p => p.coords.length === 3));
  if (point3d && kind === 'curve2d') throw new PlotError('Des points dans l\'espace ne se combinent pas avec des courbes planes');

  const defaults: Record<string, [number, number]> = { t: [0, 2 * Math.PI], u: [0, 2 * Math.PI], v: [0, Math.PI] };
  const specRanges: Record<string, [number, number]> = {};
  for (const name of inputs) specRanges[name] = ranges[name] ?? defaults[name] ?? DEFAULT_RANGE;
  const grid = kind === 'surface' || kind === 'param_surface';
  const defaultSamples = { surface: 70, param_surface: 50, curve2d: 400, param_curve: 600, points: 0 }[kind];
  const is3d = kind === 'surface' || kind === 'param_surface' || (kind === 'param_curve' && 'z' in equations) || point3d;

  return {
    kind,
    is3d,
    title,
    equations,
    curves,
    ranges: specRanges,
    zRange: kind === 'surface' ? (ranges['z'] ?? null) : null,
    params,
    samples: Math.max(10, Math.min(samples ?? defaultSamples, grid ? MAX_GRID : MAX_SAMPLES)),
    compiled,
    compiledCurves,
    series,
  };
}

/* -- valeurs ----------------------------------------------------------------------------- */

/* null : un trou dans la courbe (division par zéro, racine d'un négatif…) */
export type Value = number | null;

export interface PlotSeriesData { name: string; x: Value[]; y: Value[]; z?: Value[]; labels: string[] }

export interface PlotData {
  x?: Value[] | Value[][];
  y?: Value[] | Value[][];
  z?: Value[] | Value[][];
  curves?: Value[][];
  series: PlotSeriesData[];
}

const clean = (v: number): Value => (Number.isFinite(v) ? v : null);
const linspace = ([a, b]: [number, number], n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

export function evaluatePlot(spec: PlotSpec, values: Record<string, number> = {}): PlotData {
  const base: Scope = {};
  for (const p of spec.params) base[p.name] = values[p.name] ?? p.value;
  const n = spec.samples;
  const series = spec.series.map(s => {
    const coords = s.points.map(p => p.coords.map(c => clean(c(base))));
    return {
      name: s.name,
      x: coords.map(c => c[0]),
      y: coords.map(c => c[1]),
      ...(spec.is3d ? { z: coords.map(c => c[2] ?? 0) } : {}),
      labels: s.points.map(p => p.label),
    };
  });

  switch (spec.kind) {
    case 'points':
      return { series };
    case 'curve2d': {
      const x = linspace(spec.ranges['x'], n);
      return { x, curves: spec.compiledCurves.map(f => x.map(v => clean(f({ ...base, x: v })))), series };
    }
    case 'surface': {
      const x = linspace(spec.ranges['x'], n);
      const y = linspace(spec.ranges['y'], n);
      const [low, high] = spec.zRange ?? [-Infinity, Infinity];
      const z = y.map(yv => x.map(xv => {
        const v = clean(spec.compiled['z']({ ...base, x: xv, y: yv }));
        return v !== null && (v < low || v > high) ? null : v;
      }));
      return { x, y, z, series };
    }
    case 'param_curve': {
      const t = linspace(spec.ranges['t'], n);
      const at = (k: string) => t.map(v => clean(spec.compiled[k]({ ...base, t: v })));
      return { x: at('x'), y: at('y'), ...(spec.compiled['z'] ? { z: at('z') } : {}), series };
    }
    case 'param_surface': {
      const u = linspace(spec.ranges['u'], n);
      const v = linspace(spec.ranges['v'], n);
      const at = (k: string) => v.map(vv => u.map(uv => clean(spec.compiled[k]({ ...base, u: uv, v: vv }))));
      return { x: at('x'), y: at('y'), z: at('z'), series };
    }
  }
}

/* Une ligne pour la légende */
export function describePlot(spec: PlotSpec): string {
  if (spec.title) return spec.title;
  if (spec.kind === 'points') return spec.series.map(s => s.name).filter(Boolean).join(', ') || 'Points';
  if (spec.kind === 'curve2d') return spec.curves.map(c => `y = ${c}`).join(' ; ');
  if (spec.kind === 'surface') return `z = ${spec.equations['z']}`;
  return Object.entries(spec.equations).map(([k, v]) => `${k} = ${v}`).join(', ');
}
