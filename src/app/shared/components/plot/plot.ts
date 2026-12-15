import { DecimalPipe } from '@angular/common';
import {
  Component, ElementRef, OnDestroy, afterNextRender, computed, effect, input, signal, viewChild,
} from '@angular/core';
import { PlotData, PlotError, PlotSpec, describePlot, evaluatePlot, parsePlot } from '../../../core/plot';

type Plotly = typeof import('plotly.js-gl3d-dist-min').default;

/* La bibliothèque de dessin (environ 1,7 Mo) n'est chargée qu'au premier graphique */
let library: Promise<Plotly> | null = null;
function loadPlotly(): Promise<Plotly> {
  library ??= import('plotly.js-gl3d-dist-min').then(m => (m as unknown as { default?: Plotly }).default ?? (m as unknown as Plotly));
  return library;
}

const COLORS = ['#2747c4', '#e0524d', '#2f9e62', '#d98a1c', '#7a4cc2', '#1d8fa6', '#b8456f', '#55608a'];

/* Un bloc ```plot d'une réponse, dessiné dans la page ; le texte n'est jamais exécuté comme du code */
@Component({
  selector: 'app-plot',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    @if (parsed(); as p) {
      @if (p.spec) {
        <figure class="plot">
          <figcaption>{{ caption() }}</figcaption>
          <div #canvas class="canvas" [class.tall]="p.spec.is3d" role="img" [attr.aria-label]="'Graphique : ' + caption()">
            @if (state() === 'loading') {<p class="note">Chargement du graphique…</p>}
            @if (state() === 'failed') {<p class="note">Le graphique n'a pas pu être dessiné.</p>}
          </div>
          @for (param of p.spec.params; track param.name) {
            <label class="slider">
              <span>{{ param.name }} = {{ values()[param.name] | number: '1.0-3' }}</span>
              <input type="range" [min]="param.min" [max]="param.max" [step]="(param.max - param.min) / 100"
                     [value]="values()[param.name]" (input)="set(param.name, $event)" />
            </label>
          }
          @if (p.spec.is3d) {<p class="hint">Faites glisser pour tourner, molette pour zoomer.</p>}
        </figure>
      } @else {
        <div class="code-block">
          <pre><code [textContent]="source()"></code></pre>
          <p class="note error">Graphique illisible : {{ p.error }}</p>
        </div>
      }
    }
  `,
  styles: [`
    :host { display: block; margin: 0.6rem 0 0.8rem; }
    .plot { margin: 0; padding: 0.6rem; border: 1px solid var(--grid); border-radius: var(--radius-md); background: var(--sheet); }
    figcaption { font-size: 0.85rem; font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
    .canvas { position: relative; width: 100%; height: 320px; }
    .canvas.tall { height: 400px; }
    .note { margin: 0; padding: 1rem 0; font-size: 0.85rem; color: var(--ink-soft); }
    .note.error { padding: 0.4rem 0 0; color: var(--danger-ink); }
    .hint { margin: 0.2rem 0 0; font-size: 0.75rem; color: var(--ink-faint); }
    .slider { display: flex; align-items: center; gap: 0.6rem; margin-top: 0.3rem; font-size: 0.85rem; color: var(--ink-soft); }
    .slider span { min-width: 6.5rem; font-variant-numeric: tabular-nums; }
    .slider input { flex: 1; min-width: 0; accent-color: var(--pen); }
    pre { margin: 0; padding: 0.75rem 0.9rem; overflow: auto; border-radius: var(--radius-md); background: var(--surface-sunken); }
    pre code { font-size: 0.85rem; white-space: pre; }
    @media (max-width: 600px) { .canvas.tall { height: 320px; } }
  `],
})
export class Plot implements OnDestroy {
  source = input.required<string>();

  parsed = computed<{ spec: PlotSpec; error?: undefined } | { spec?: undefined; error: string }>(() => {
    try {
      return { spec: parsePlot(this.source()) };
    } catch (e) {
      return { error: e instanceof PlotError ? e.message : 'description invalide' };
    }
  });
  caption = computed(() => {
    const spec = this.parsed().spec;
    return spec ? describePlot(spec) : '';
  });
  values = signal<Record<string, number>>({});
  state = signal<'loading' | 'ready' | 'failed'>('loading');

  private canvas = viewChild<ElementRef<HTMLDivElement>>('canvas');
  private plotly: Plotly | null = null;
  private frame = 0;

  constructor() {
    // Valeurs de départ des curseurs, à chaque nouvelle description
    effect(() => {
      const spec = this.parsed().spec;
      this.values.set(Object.fromEntries((spec?.params ?? []).map(p => [p.name, p.value])));
    });
    // Seulement dans le navigateur : la bibliothèque ne tourne pas côté serveur
    afterNextRender(() => {
      loadPlotly().then(
        p => { this.plotly = p; this.draw(); },
        () => this.state.set('failed'),
      );
    });
    effect(() => {
      this.values();
      this.parsed();
      this.canvas();
      if (this.plotly) {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.draw());
      }
    });
  }

  set(name: string, event: Event) {
    const value = Number((event.target as HTMLInputElement).value);
    this.values.update(v => ({ ...v, [name]: value }));
  }

  private draw() {
    const spec = this.parsed().spec;
    const el = this.canvas()?.nativeElement;
    if (!spec || !el || !this.plotly) return;
    try {
      const data = evaluatePlot(spec, this.values());
      this.plotly.react(el, traces(spec, data), layout(spec, el), {
        responsive: true,
        displaylogo: false,
        locale: 'fr',
        // « Share chart… » enverrait le graphique sur Plotly Cloud : rien ne quitte la page
        modeBarButtonsToRemove: ['sendChartToCloud', 'sendDataToCloud', 'select2d', 'lasso2d'],
        showSendToCloud: false,
        plotlyServerURL: '',
        toImageButtonOptions: { filename: 'graphique-supbuddy' },
      }).then(() => this.state.set('ready'), () => this.state.set('failed'));
    } catch {
      this.state.set('failed');
    }
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.frame);
    const el = this.canvas()?.nativeElement;
    if (el && this.plotly) this.plotly.purge(el);
  }
}

function traces(spec: PlotSpec, data: PlotData): object[] {
  const out: object[] = [];
  const color = (i: number) => COLORS[i % COLORS.length];
  if (spec.kind === 'curve2d') {
    data.curves!.forEach((y, i) => out.push({
      type: 'scatter', mode: 'lines', x: data.x, y, name: `y = ${spec.curves[i]}`,
      line: { color: color(i), width: 2 }, connectgaps: false,
    }));
  } else if (spec.kind === 'surface' || spec.kind === 'param_surface') {
    out.push({ type: 'surface', x: data.x, y: data.y, z: data.z, colorscale: 'Viridis', showscale: spec.kind === 'surface',
      colorbar: { thickness: 12, len: 0.7 } });
  } else if (spec.kind === 'param_curve') {
    out.push(spec.is3d
      ? { type: 'scatter3d', mode: 'lines', x: data.x, y: data.y, z: data.z, line: { color: color(0), width: 5 } }
      : { type: 'scatter', mode: 'lines', x: data.x, y: data.y, line: { color: color(0), width: 2 } });
  }
  const offset = spec.kind === 'curve2d' ? data.curves!.length : 0;
  data.series.forEach((s, i) => {
    const labelled = s.labels.some(Boolean);
    out.push({
      type: spec.is3d ? 'scatter3d' : 'scatter',
      mode: labelled ? 'markers+text' : 'markers',
      x: s.x, y: s.y, ...(spec.is3d ? { z: s.z } : {}),
      text: s.labels, textposition: 'top center',
      name: s.name || (data.series.length > 1 ? `Série ${i + 1}` : 'Points'),
      marker: { color: color(offset + i), size: spec.is3d ? 5 : 10 },
    });
  });
  return out;
}

function layout(spec: PlotSpec, el: HTMLElement): object {
  const style = getComputedStyle(el);
  const ink = style.getPropertyValue('--ink').trim() || '#1d2b5e';
  const grid = style.getPropertyValue('--grid').trim() || '#dfe4f0';
  const axis = (title: string) => ({ title: { text: title }, gridcolor: grid, zerolinecolor: ink, zerolinewidth: 1.2 });
  const legend = spec.kind === 'curve2d' ? spec.curves.length + spec.series.length > 1 : spec.series.length > 1;
  const base = {
    margin: { l: 48, r: 16, t: 12, b: 40 },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: style.fontFamily, color: ink, size: 12 },
    showlegend: legend,
    legend: { orientation: 'h', y: -0.18 },
    autosize: true,
  };
  if (spec.is3d) {
    return { ...base, margin: { l: 0, r: 0, t: 0, b: 0 },
      scene: { xaxis: axis('x'), yaxis: axis('y'), zaxis: axis('z'), aspectmode: 'cube' } };
  }
  // Une constellation ou une courbe paramétrée se lit avec la même échelle sur les deux axes
  const equal = spec.kind === 'points' || spec.kind === 'param_curve';
  return { ...base, xaxis: axis('x'), yaxis: { ...axis('y'), ...(equal ? { scaleanchor: 'x', scaleratio: 1 } : {}) } };
}
