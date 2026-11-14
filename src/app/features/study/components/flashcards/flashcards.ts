import { Component, inject, signal } from '@angular/core';
import { StudyService } from '../../../../core/services/study';

@Component({
  selector: 'app-flashcards',
  standalone: true,
  template: `
    <div class="flashcards-wrapper">
      @if (cards().length > 0) {
        <button type="button" class="card-container" (click)="flip()" [attr.aria-label]="isFlipped() ? 'Voir la question' : 'Voir la réponse'">
          <div class="card-inner" [class.flipped]="isFlipped()">
            <div class="card-face card-front">
              <span class="badge">{{ currentCard.subject }}</span>
              <p class="card-text">{{ currentCard.front }}</p>
              <span class="hint">Cliquez pour voir la réponse</span>
            </div>
            <div class="card-face card-back">
              <span class="badge">Réponse</span>
              <p class="card-text">{{ currentCard.back }}</p>
              <span class="hint">Cliquez pour revenir à la question</span>
            </div>
          </div>
        </button>

        <div class="controls">
          <button class="btn-paper" (click)="prev()">Précédente</button>
          <span class="count">{{ currentIndex() + 1 }} / {{ cards().length }}</span>
          <button class="btn-paper" (click)="next()">Suivante</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .flashcards-wrapper {
      display: flex;
      flex-direction: column;
      align-items: center;
    }

    /* Fiche bristol : bandeau rouge, lignes bleues */
    .card-container {
      width: 100%;
      max-width: 520px;
      height: 300px;
      padding: 0;
      border: 0;
      background: none;
      perspective: 1200px;
      cursor: pointer;
      color: inherit;
      text-align: inherit;
    }

    .card-inner {
      position: relative;
      width: 100%;
      height: 100%;
      transition: transform 0.7s var(--ease-ink);
      transform-style: preserve-3d;

      &.flipped { transform: rotateY(180deg); }
    }

    .card-container:hover .card-inner:not(.flipped) { transform: rotateY(-6deg) rotateX(3deg); }
    .card-container:hover .card-inner.flipped { transform: rotateY(186deg) rotateX(3deg); }

    .card-face {
      position: absolute;
      inset: 0;
      backface-visibility: hidden;
      border-radius: var(--radius-sm);
      border: 1px solid var(--grid);
      padding: 1.25rem 1.5rem;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      color: #1d2b5e;
      background:
        linear-gradient(var(--margin), var(--margin)) 0 3.2rem / 100% 1.5px no-repeat,
        repeating-linear-gradient(transparent 0 calc(1.9rem - 1px), #c9d6f2 calc(1.9rem - 1px) 1.9rem) 0 3.2rem / 100% 100% no-repeat,
        #ffffff;
      box-shadow: 5px 5px 0 var(--ink);
    }

    .card-back {
      transform: rotateY(180deg);
      background:
        linear-gradient(var(--margin), var(--margin)) 0 3.2rem / 100% 1.5px no-repeat,
        repeating-linear-gradient(transparent 0 calc(1.9rem - 1px), #e8d97a calc(1.9rem - 1px) 1.9rem) 0 3.2rem / 100% 100% no-repeat,
        #fff8cf;
    }

    .badge { align-self: flex-start; font-size: 0.85rem; font-weight: 700; color: var(--margin); }
    .card-text { margin: 0; font-family: var(--font-display); font-size: 1.35rem; line-height: 1.4; text-align: center; }
    .hint { font-size: 0.8rem; color: #8a93b2; text-align: center; }

    .controls {
      display: flex;
      align-items: center;
      gap: 1.5rem;
      margin-top: 2rem;
      .count { font-weight: 700; color: var(--ink-soft); min-width: 3.5rem; text-align: center; }
      .btn-paper { padding: 0.55rem 1rem; }
    }
  `]
})
export class Flashcards {
  studyService = inject(StudyService);
  cards = this.studyService.flashcards;

  currentIndex = signal(0);
  isFlipped = signal(false);

  get currentCard() {
    return this.cards()[this.currentIndex()];
  }

  flip() {
    this.isFlipped.update(f => !f);
  }

  next() {
    this.isFlipped.set(false);
    this.currentIndex.update(i => (i + 1) % this.cards().length);
  }

  prev() {
    this.isFlipped.set(false);
    this.currentIndex.update(i => (i - 1 + this.cards().length) % this.cards().length);
  }
}