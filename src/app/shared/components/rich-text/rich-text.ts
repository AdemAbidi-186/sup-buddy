import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { Block, isPython, parseBlocks, parseInline } from '../../../core/rich-text';
import { Plot } from '../plot/plot';
import { Formula } from './formula';

/* Texte avec formules, gras, listes et titres. `inline` : une seule phrase, sans blocs */
@Component({
  selector: 'app-rich-text',
  standalone: true,
  imports: [Formula, NgTemplateOutlet, Plot],
  template: `
    <ng-template #pieces let-list>
      @for (s of list; track $index) {
        @switch (s.kind) {
          @case ('math') {<span class="math" [class.display]="s.display" [appFormula]="s.text" [display]="s.display"></span>}
          @case ('bold') {<strong><ng-container *ngTemplateOutlet="pieces; context: { $implicit: s.children }" /></strong>}
          @case ('italic') {<em><ng-container *ngTemplateOutlet="pieces; context: { $implicit: s.children }" /></em>}
          @case ('code') {<code>{{ s.text }}</code>}
          @default {<span [textContent]="s.text"></span>}
        }
      }
    </ng-template>

    @for (b of blocks(); track $index) {
      @switch (b.kind) {
        @case ('math') {
          <div class="math display" [appFormula]="b.text" [display]="true"></div>
        }
        @case ('code') {
          @if (b.lang === 'plot') {
            <!-- Graphique dessiné dans la page, une fois le bloc entier reçu -->
            @if (b.closed) {<app-plot [source]="b.text" />} @else {<p class="plot-wait">Graphique en préparation…</p>}
          } @else {
          <div class="code-block">
            @if (b.lang) {<span class="code-lang">{{ b.lang }}</span>}
            <pre><code [textContent]="b.text"></code></pre>
            @if (runnable() && pythonIndex()[$index] >= 0) {
              <button type="button" class="btn-paper btn-sm run" (click)="run.emit(pythonIndex()[$index])">Exécuter…</button>
            }
          </div>
          }
        }
        @case ('heading') {
          <p class="heading"><ng-container *ngTemplateOutlet="pieces; context: { $implicit: b.children }" /></p>
        }
        @case ('item') {
          <div class="item" [style.--level]="b.level">
            <span class="item-marker">{{ b.marker }}</span>
            <div><ng-container *ngTemplateOutlet="pieces; context: { $implicit: b.children }" /></div>
          </div>
        }
        @default {
          <p><ng-container *ngTemplateOutlet="pieces; context: { $implicit: b.children }" /></p>
        }
      }
    }
  `,
  styles: [`
    :host { display: block; overflow-wrap: anywhere; }
    p { margin: 0 0 0.7rem; }
    p > span, .item > div > span { white-space: pre-wrap; }
    .heading { margin-top: 1rem; font-weight: 700; color: var(--ink); }
    .item { display: flex; gap: 0.5rem; margin: 0 0 0.35rem calc(var(--level) * 1.2rem); }
    .item > div { min-width: 0; }
    .item-marker { flex-shrink: 0; color: var(--pen); font-weight: 700; }
    .item + p { margin-top: 0.7rem; }
    :host > :first-child { margin-top: 0; }
    :host > :last-child { margin-bottom: 0; }
    /* Une formule plus large que l'écran défile seule, sans élargir la page */
    .math.display { display: block; margin: 0.6rem 0; padding: 0.15rem 0; overflow-x: auto; overflow-y: hidden; }
    .code-block { position: relative; margin: 0.6rem 0 0.8rem; }
    .code-block pre { margin: 0; padding: 0.75rem 0.9rem; max-height: 26rem; overflow: auto; border-radius: var(--radius-md); background: var(--surface-sunken); }
    .code-block pre code { padding: 0; background: none; font-size: 0.85rem; white-space: pre; }
    .code-lang { position: absolute; top: 0.3rem; right: 0.6rem; font-size: 0.72rem; color: var(--ink-soft); }
    .code-block .run { margin-top: 0.4rem; }
    .plot-wait { color: var(--ink-soft); font-style: italic; }
    code { padding: 0.1rem 0.3rem; border-radius: var(--radius-sm); background: var(--surface-sunken); font-size: 0.9em; }

    /* Curseur de rédaction, à la suite du dernier mot */
    :host(.streaming) > :last-child::after {
      content: '';
      display: inline-block;
      width: 0.55ch;
      height: 1em;
      margin-left: 0.15rem;
      vertical-align: text-bottom;
      background: var(--pen);
      animation: caret 1s steps(2) infinite;
    }
    @keyframes caret { 50% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) {
      :host(.streaming) > :last-child::after { animation: none; }
    }
  `],
})
export class RichText {
  text = input.required<string>();
  inline = input(false);

  /* Affiche « Exécuter… » sous les blocs Python (administrateur, exécution permise) */
  runnable = input(false);
  /* Numéro du bloc Python dans le message, comme l'API les compte */
  run = output<number>();

  blocks = computed<Block[]>(() =>
    this.inline() ? [{ kind: 'paragraph', children: parseInline(this.text()) }] : parseBlocks(this.text()),
  );

  /* Pour chaque bloc : son rang parmi les blocs Python, ou -1 */
  pythonIndex = computed(() => {
    let n = 0;
    return this.blocks().map(b => (isPython(b) ? n++ : -1));
  });
}
