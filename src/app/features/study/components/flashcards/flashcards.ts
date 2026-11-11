import { Component, inject, signal } from '@angular/core';
import { StudyService } from '../../../../core/services/study';

@Component({
  selector: 'app-flashcards',
  standalone: true,
  template: `
    <div class="flashcards-wrapper">
      @if (cards().length > 0) {
        <div class="card-container" (click)="flip()">
          <div class="card-inner" [class.flipped]="isFlipped()">
            <div class="card-front">
              <span class="badge">{{ currentCard.subject }}</span>
              <p class="card-text">{{ currentCard.front }}</p>
              <span class="hint">Cliquez pour retourner 🔄</span>
            </div>
            <div class="card-back">
              <span class="badge response">Réponse</span>
              <p class="card-text">{{ currentCard.back }}</p>
            </div>
          </div>
        </div>

        <div class="controls">
          <button class="btn" (click)="prev()">◄ Précédent</button>
          <span>{{ currentIndex() + 1 }} / {{ cards().length }}</span>
          <button class="btn" (click)="next()">Suivant ►</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .flashcards-wrapper {
      display: flex;
      flex-direction: column;
      align-items: center;

      .card-container {
        width: 100%;
        max-width: 480px;
        height: 260px;
        perspective: 1000px;
        cursor: pointer;

        .card-inner {
          position: relative;
          width: 100%;
          height: 100%;
          transition: transform 0.6s;
          transform-style: preserve-3d;

          &.flipped { transform: rotateY(180deg); }

          .card-front, .card-back {
            position: absolute;
            width: 100%;
            height: 100%;
            backface-visibility: hidden;
            border-radius: 0.75rem;
            border: 1px solid #e2e8f0;
            background: white;
            padding: 1.5rem;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            box-sizing: border-box;
          }

          .card-back {
            background: #4f46e5;
            color: white;
            transform: rotateY(180deg);
          }
        }

        .badge {
          align-self: flex-start;
          font-size: 0.75rem;
          padding: 0.25rem 0.5rem;
          background: #e0e7ff;
          color: #4f46e5;
          border-radius: 0.25rem;
          font-weight: 600;

          &.response { background: rgba(255,255,255,0.2); color: white; }
        }

        .card-text { font-size: 1.15rem; text-align: center; font-weight: 500; }
        .hint { font-size: 0.75rem; color: #94a3b8; text-align: center; }
      }

      .controls {
        display: flex;
        align-items: center;
        gap: 1.5rem;
        margin-top: 1.5rem;

        .btn {
          padding: 0.5rem 1rem;
          border: 1px solid #cbd5e1;
          background: white;
          border-radius: 0.375rem;
          cursor: pointer;
          font-weight: 500;

          &:hover { background: #f8fafc; }
        }
      }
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