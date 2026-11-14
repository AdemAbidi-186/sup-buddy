import { Component, inject, signal } from '@angular/core';
import { StudyService } from '../../../../core/services/study';

@Component({
  selector: 'app-quiz-qcm',
  standalone: true,
  template: `
    <div class="quiz-card">
      @if (currentIndex() < questions().length) {
        <div class="header">
          <span class="progress">Question {{ currentIndex() + 1 }} sur {{ questions().length }}</span>
          <span class="source-badge">{{ currentQuestion.sourceDoc }}, p. {{ currentQuestion.sourcePage }}</span>
        </div>
        <div class="track" aria-hidden="true">
          <span class="track-fill" [style.width.%]="(currentIndex() + (submitted() ? 1 : 0)) / questions().length * 100"></span>
        </div>

        @for (q of [currentQuestion]; track currentIndex()) {
          <div class="question-block">
            <h2 class="question-text">{{ q.question }}</h2>

            <div class="options-list">
              @for (option of q.options; track $index) {
                <button
                  class="option-btn"
                  [class.selected]="selectedAnswer() === $index"
                  [class.correct]="submitted() && $index === q.correctAnswerIndex"
                  [class.wrong]="submitted() && selectedAnswer() === $index && $index !== q.correctAnswerIndex"
                  [disabled]="submitted()"
                  (click)="selectOption($index)">
                  <span class="letter">{{ letters[$index] }}</span>
                  <span class="option-text">{{ option }}</span>
                </button>
              }
            </div>

            @if (submitted()) {
              <div class="explanation-box" [class.is-correct]="selectedAnswer() === q.correctAnswerIndex">
                <strong>{{ selectedAnswer() === q.correctAnswerIndex ? 'Bonne réponse.' : 'Pas tout à fait.' }}</strong>
                <p>{{ q.explanation }}</p>
              </div>
            }
          </div>
        }

        <div class="actions">
          @if (!submitted()) {
            <button class="btn-ink" [disabled]="selectedAnswer() === null" (click)="submit()">Valider ma réponse</button>
          } @else {
            <button class="btn-ink" (click)="next()">Question suivante</button>
          }
        </div>
      } @else {
        <div class="completed-state">
          <p class="score"><span class="marker">{{ score() }} / {{ questions().length }}</span></p>
          <h2>Quiz terminé</h2>
          <p>Les questions ratées reviendront dans votre prochaine session.</p>
          <button class="btn-paper" (click)="reset()">Refaire le quiz</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .quiz-card {
      background: var(--sheet);
      padding: 1.75rem 2rem 2rem;
      border-radius: var(--radius-lg);
      border: 1px solid var(--grid);
      box-shadow: var(--shadow-md);
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
      font-size: 0.88rem;
      .progress { color: var(--ink-soft); font-weight: 700; }
      .source-badge { color: var(--pen); }
    }

    .track {
      height: 4px;
      margin: 0.75rem 0 1.75rem;
      background: var(--surface-sunken);
      border-radius: 2px;
      overflow: hidden;
    }
    .track-fill { display: block; height: 100%; background: var(--pen); transition: width 0.5s var(--ease-ink); }

    .question-block { animation: q-in 0.45s var(--ease-out); }
    @keyframes q-in { from { opacity: 0; transform: translateX(16px); } }

    .question-text { margin: 0; font-size: 1.45rem; color: var(--ink); }

    .options-list {
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
      margin: 1.5rem 0;
    }

    .option-btn {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.9rem;
      text-align: left;
      padding: 0.8rem 1rem;
      border: 1.5px solid var(--grid);
      border-radius: var(--radius-md);
      background: var(--sheet);
      color: var(--ink);
      cursor: pointer;
      isolation: isolate;
      overflow: hidden;
      transition: border-color var(--transition-fast);

      .letter {
        flex-shrink: 0;
        width: 1.8rem;
        height: 1.8rem;
        display: grid;
        place-items: center;
        border-radius: 50%;
        border: 1.5px solid currentColor;
        font-size: 0.82rem;
        font-weight: 700;
        transition: background-color var(--transition-fast), color var(--transition-fast);
      }

      /* Surligneur posé sur la réponse choisie */
      &::before {
        content: '';
        position: absolute;
        inset: 0;
        z-index: -1;
        background: var(--highlight-soft);
        transform: scaleX(0);
        transform-origin: left;
        transition: transform 0.35s var(--ease-ink);
      }

      &:hover:not([disabled]) { border-color: var(--ink-faint); }
      &[disabled] { cursor: default; }

      &.selected {
        border-color: var(--ink);
        &::before { transform: scaleX(1); }
      }

      &.correct {
        border-color: var(--success);
        color: var(--success-ink);
        &::before { background: var(--success-light); transform: scaleX(1); }
        .letter { background: var(--success); border-color: var(--success); color: #fff; }
      }

      &.wrong {
        border-color: var(--danger);
        color: var(--danger-ink);
        animation: shake 0.4s;
        &::before { background: var(--danger-light); }
        .option-text { text-decoration: line-through; text-decoration-color: var(--danger); }
        .letter { background: var(--danger); border-color: var(--danger); color: #fff; }
      }
    }

    @keyframes shake {
      20%, 60% { transform: translateX(-5px); }
      40%, 80% { transform: translateX(5px); }
    }

    .explanation-box {
      padding: 1rem 1.15rem;
      border-radius: var(--radius-sm);
      background: var(--surface-sunken);
      border-left: 3px solid var(--margin);
      margin-bottom: 1.5rem;
      animation: q-in 0.35s var(--ease-out);

      &.is-correct { border-left-color: var(--success); }
      strong { color: var(--ink); }
      p { margin: 0.3rem 0 0; color: var(--ink-soft); line-height: 1.55; }
    }

    .actions { display: flex; justify-content: flex-end; }
    .btn-ink:disabled { opacity: 0.4; cursor: not-allowed; box-shadow: none; }

    .completed-state {
      text-align: center;
      padding: 1.5rem 0 0.5rem;
      .score { margin: 0; font-family: var(--font-display); font-size: 3.5rem; }
      h2 { margin: 0.5rem 0; color: var(--ink); }
      p { color: var(--ink-soft); }
    }
  `]
})
export class QuizQcm {
  studyService = inject(StudyService);
  questions = this.studyService.quizQuestions;
  letters = 'ABCDEF';

  currentIndex = signal(0);
  selectedAnswer = signal<number | null>(null);
  submitted = signal(false);
  score = signal(0);

  get currentQuestion() {
    return this.questions()[this.currentIndex()];
  }

  selectOption(index: number) {
    this.selectedAnswer.set(index);
  }

  submit() {
    if (this.selectedAnswer() === null) return;
    this.submitted.set(true);
    if (this.selectedAnswer() === this.currentQuestion.correctAnswerIndex) {
      this.score.update(s => s + 1);
    }
  }

  next() {
    this.selectedAnswer.set(null);
    this.submitted.set(false);
    this.currentIndex.update(i => i + 1);
  }

  reset() {
    this.currentIndex.set(0);
    this.selectedAnswer.set(null);
    this.submitted.set(false);
    this.score.set(0);
  }
}