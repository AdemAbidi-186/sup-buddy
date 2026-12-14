import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { apiErrorMessage } from '../../../../core/api';
import { AnswerResult, QuizQuestion } from '../../../../core/models/api.models';
import { ExerciseGenerationService } from '../../../../core/services/exercise-generation';
import { StudyService } from '../../../../core/services/study';
import { ToastService } from '../../../../core/services/toast';
import { UiSoundService } from '../../../../core/services/ui-sound';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { SourceLink } from '../../../../shared/components/source-link/source-link';
import { ExerciseGenerator } from '../exercise-generator/exercise-generator';

const QUIZ_LENGTH = 5;

@Component({
  selector: 'app-quiz-qcm',
  standalone: true,
  imports: [EmptyState, ExerciseGenerator, SourceLink],
  template: `
    <app-exercise-generator kind="quiz" [subject]="subject()">
      @if (generated().length) {
        <button type="button" class="btn-ink btn-sm start" (click)="playGenerated()">Répondre aux nouvelles questions ({{ generated().length }})</button>
      }
    </app-exercise-generator>

    <div class="quiz-card">
      @if (loading()) {
        <p class="loading">Préparation du quiz…</p>
      } @else if (questions().length === 0) {
        <app-empty-state title="Aucune question" description="Il n'y a pas encore de question pour cette matière." />
      } @else if (currentIndex() < questions().length) {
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
                  [class.correct]="result()?.correctAnswerIndex === $index"
                  [class.wrong]="result() && selectedAnswer() === $index && !result()!.correct"
                  [disabled]="submitted()"
                  (click)="selectOption($index)">
                  <span class="letter">{{ letters[$index] }}</span>
                  <span class="option-text">{{ option }}</span>
                </button>
              }
            </div>

            @if (result(); as r) {
              <div class="explanation-box" [class.is-correct]="r.correct" role="status">
                <strong>{{ r.correct ? 'Bonne réponse.' : 'Pas tout à fait.' }}</strong>
                <p>{{ r.explanation }}</p>
                <p><app-source-link [documentId]="r.documentId" [name]="r.sourceDoc" [page]="r.sourcePage" /></p>
                @if (r.removable) {
                  <button type="button" class="btn-link danger" (click)="removeCurrent()" [disabled]="checking()">Question fausse ou mal posée ? La retirer</button>
                }
              </div>
            }
          </div>
        }

        <div class="actions">
          @if (!submitted()) {
            <button class="btn-ink" data-sound="none" [disabled]="selectedAnswer() === null || checking()" (click)="submit()">Valider ma réponse</button>
          } @else {
            <button class="btn-ink" [attr.data-sound]="currentIndex() + 1 < questions().length ? null : 'none'" (click)="next()">{{ currentIndex() + 1 < questions().length ? 'Question suivante' : 'Voir mon score' }}</button>
          }
        </div>
      } @else {
        <div class="completed-state">
          <p class="score"><span class="marker">{{ score() }} / {{ questions().length }}</span></p>
          <h2>Quiz terminé</h2>
          <p>Votre score est enregistré : les notions ratées remontent dans « À retravailler ».</p>
          <button class="btn-paper" (click)="load()">Nouveau quiz</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .start { align-self: flex-start; }
    .explanation-box .btn-link { margin: 0.5rem 0 0 -0.5rem; }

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

    @keyframes mark-in {
      from { background-size: 0% 100%; }
    }

    @media (prefers-reduced-motion: reduce) {
      .completed-state .marker { animation: none; }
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
    .loading { margin: 0; color: var(--ink-soft); }

    .completed-state {
      text-align: center;
      padding: 1.5rem 0 0.5rem;
      .score { margin: 0; font-family: var(--font-display); font-size: 3.5rem; }
      /* le score est surligné d'un trait, en même temps que le petit air de fin */
      .marker { animation: mark-in 0.6s 0.1s var(--ease-ink) backwards; }
      h2 { margin: 0.5rem 0; color: var(--ink); }
      p { color: var(--ink-soft); }
    }
  `]
})
export class QuizQcm {
  private study = inject(StudyService);
  private toast = inject(ToastService);
  private sound = inject(UiSoundService);
  private generation = inject(ExerciseGenerationService);

  subject = input('');
  letters = 'ABCDEF';

  questions = signal<QuizQuestion[]>([]);
  loading = signal(true);
  currentIndex = signal(0);
  selectedAnswer = signal<number | null>(null);
  result = signal<AnswerResult | null>(null);
  submitted = signal(false);
  checking = signal(false);
  score = signal(0);
  /* Questions qui viennent d'être générées, pas encore commencées */
  generated = computed(() => this.generation.result()?.questions ?? []);
  /* Matière du quiz affiché : celle des questions générées peut différer du filtre */
  private quizSubject = '';

  constructor() {
    /* Un nouveau quiz est tiré à chaque changement de matière */
    effect(() => {
      this.subject();
      this.load();
    });
  }

  get currentQuestion() {
    return this.questions()[this.currentIndex()];
  }

  load() {
    this.loading.set(true);
    this.study.quiz(this.subject(), QUIZ_LENGTH).subscribe({
      next: q => {
        this.questions.set(q);
        this.quizSubject = this.subject();
        this.reset();
        this.loading.set(false);
      },
      error: err => {
        this.loading.set(false);
        this.toast.error(apiErrorMessage(err, 'Impossible de charger le quiz.'));
      },
    });
  }

  playGenerated() {
    const questions = this.generated();
    this.questions.set(questions);
    this.quizSubject = questions[0].subject;
    this.reset();
    this.loading.set(false);
    this.generation.clearResult();
  }

  selectOption(index: number) {
    this.selectedAnswer.set(index);
  }

  /* La correction vient de l'API : la bonne réponse n'est jamais envoyée avant */
  submit() {
    const answer = this.selectedAnswer();
    if (answer === null) return;
    this.checking.set(true);
    this.study.answer(this.currentQuestion.id, answer).subscribe({
      next: r => {
        this.result.set(r);
        this.submitted.set(true);
        this.checking.set(false);
        if (r.correct) this.score.update(s => s + 1);
        this.sound.play(r.correct ? 'correct' : 'wrong');
      },
      error: err => {
        this.checking.set(false);
        this.toast.error(apiErrorMessage(err));
      },
    });
  }

  /* La question retirée ne compte pas dans le score */
  removeCurrent() {
    const { id } = this.currentQuestion;
    this.checking.set(true);
    this.study.removeQuestion(id).subscribe({
      next: () => {
        this.checking.set(false);
        if (this.result()?.correct) this.score.update(s => s - 1);
        this.questions.update(list => list.filter(q => q.id !== id));
        this.selectedAnswer.set(null);
        this.result.set(null);
        this.submitted.set(false);
        this.toast.info('Question retirée.');
        this.finishIfDone();
      },
      error: err => {
        this.checking.set(false);
        this.toast.error(apiErrorMessage(err));
      },
    });
  }

  next() {
    this.selectedAnswer.set(null);
    this.result.set(null);
    this.submitted.set(false);
    this.currentIndex.update(i => i + 1);
    this.finishIfDone();
  }

  private finishIfDone() {
    if (this.questions().length && this.currentIndex() === this.questions().length) {
      this.sound.play('complete');
      this.study.finishQuiz(this.quizSubject, this.score(), this.questions().length).subscribe();
    }
  }

  private reset() {
    this.currentIndex.set(0);
    this.selectedAnswer.set(null);
    this.result.set(null);
    this.submitted.set(false);
    this.score.set(0);
  }
}
