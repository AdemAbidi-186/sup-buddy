import { Component, inject, signal } from '@angular/core';
import { StudyService } from '../../../../core/services/study';

@Component({
  selector: 'app-quiz-qcm',
  standalone: true,
  template: `
    <div class="quiz-card">
      @if (currentIndex() < questions().length) {
        <div class="header">
          <span class="progress">Question {{ currentIndex() + 1 }} / {{ questions().length }}</span>
          <span class="source-badge">📄 {{ currentQuestion.sourceDoc }} (p. {{ currentQuestion.sourcePage }})</span>
        </div>

        <h3 class="question-text">{{ currentQuestion.question }}</h3>

        <div class="options-list">
          @for (option of currentQuestion.options; track $index) {
            <button 
              class="option-btn"
              [class.selected]="selectedAnswer() === $index"
              [class.correct]="submitted() && $index === currentQuestion.correctAnswerIndex"
              [class.wrong]="submitted() && selectedAnswer() === $index && $index !== currentQuestion.correctAnswerIndex"
              [disabled]="submitted()"
              (click)="selectOption($index)">
              {{ option }}
            </button>
          }
        </div>

        @if (submitted()) {
          <div class="explanation-box" [class.is-correct]="selectedAnswer() === currentQuestion.correctAnswerIndex">
            <strong>{{ selectedAnswer() === currentQuestion.correctAnswerIndex ? '✅ Explication :' : '❌ Explication :' }}</strong>
            <p>{{ currentQuestion.explanation }}</p>
          </div>
        }

        <div class="actions">
          @if (!submitted()) {
            <button class="btn btn-primary" [disabled]="selectedAnswer() === null" (click)="submit()">Valider</button>
          } @else {
            <button class="btn btn-primary" (click)="next()">Question suivante ➔</button>
          }
        </div>
      } @else {
        <div class="completed-state">
          <h3>🎉 Quiz Terminé !</h3>
          <p>Score final : <strong>{{ score() }} / {{ questions().length }}</strong></p>
          <button class="btn btn-primary" (click)="reset()">Recommencer</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .quiz-card {
      background: white;
      padding: 1.75rem;
      border-radius: 0.75rem;
      border: 1px solid #e2e8f0;

      .header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 1rem;
        font-size: 0.85rem;
        .progress { color: #64748b; font-weight: 600; }
        .source-badge { background: #f1f5f9; padding: 0.25rem 0.5rem; border-radius: 0.25rem; color: #4f46e5; }
      }

      .question-text { margin-top: 0; font-size: 1.15rem; color: #0f172a; }

      .options-list {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        margin: 1.5rem 0;

        .option-btn {
          text-align: left;
          padding: 0.85rem 1rem;
          border: 1px solid #cbd5e1;
          border-radius: 0.5rem;
          background: white;
          cursor: pointer;
          font-size: 0.95rem;
          transition: all 0.2s;

          &:hover:not([disabled]) { border-color: #4f46e5; background: #f8fafc; }
          &.selected { border-color: #4f46e5; background: #e0e7ff; color: #4f46e5; font-weight: 600; }
          &.correct { background: #d1fae5 !important; border-color: #10b981 !important; color: #065f46 !important; }
          &.wrong { background: #fee2e2 !important; border-color: #ef4444 !important; color: #991b1b !important; }
        }
      }

      .explanation-box {
        padding: 1rem;
        border-radius: 0.5rem;
        background: #f8fafc;
        border-left: 4px solid #64748b;
        margin-bottom: 1.5rem;

        &.is-correct { border-left-color: #10b981; background: #ecfdf5; }
        p { margin: 0.25rem 0 0 0; font-size: 0.9rem; }
      }

      .actions { display: flex; justify-content: flex-end; }
      .btn-primary { background: #4f46e5; color: white; border: none; padding: 0.75rem 1.5rem; border-radius: 0.5rem; cursor: pointer; font-weight: 600; }
      .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }

      .completed-state { text-align: center; padding: 2rem 0; }
    }
  `]
})
export class QuizQcm {
  studyService = inject(StudyService);
  questions = this.studyService.quizQuestions;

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