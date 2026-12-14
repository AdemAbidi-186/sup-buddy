import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorMessage } from '../../../../core/api';
import { ExamResult, MockExam as Exam } from '../../../../core/models/api.models';
import { StudyService } from '../../../../core/services/study';
import { ToastService } from '../../../../core/services/toast';
import { SourceLink } from '../../../../shared/components/source-link/source-link';
import { ExerciseGenerator } from '../exercise-generator/exercise-generator';

type Phase = 'setup' | 'running' | 'done';

@Component({
  selector: 'app-mock-exam',
  standalone: true,
  imports: [FormsModule, ExerciseGenerator, SourceLink],
  template: `
    @switch (phase()) {
      @case ('setup') {
        <app-exercise-generator kind="quiz" [subject]="subject()" />
        <section class="sheet setup">
          <h2>Examen blanc</h2>
          <p>Des questions tirées au hasard, dont celles générées depuis vos cours,{{ subject() ? ' en ' + subject() : ' dans toutes les matières' }}, 2 minutes par question. La copie est ramassée automatiquement à la fin du temps.</p>
          <label class="form-field count">
            <span>Nombre de questions</span>
            <select class="select" [(ngModel)]="count">
              @for (n of [5, 8, 12]; track n) {
                <option [ngValue]="n">{{ n }} questions · {{ n * 2 }} min</option>
              }
            </select>
          </label>
          <button type="button" class="btn-ink" (click)="start()" [disabled]="starting()">Commencer l'examen</button>
        </section>
      }

      @case ('running') {
        @if (exam(); as e) {
          <div class="timer" [class.urgent]="remaining() < 60" role="timer" [attr.aria-label]="'Temps restant ' + clock()">
            <span>{{ e.subject }}</span>
            <strong>{{ clock() }}</strong>
            <span>{{ answeredCount() }} / {{ e.questions.length }} répondues</span>
          </div>

          <ol class="questions">
            @for (q of e.questions; track q.id; let qi = $index) {
              <li class="sheet">
                <fieldset>
                  <legend>{{ qi + 1 }}. {{ q.question }}</legend>
                  @for (opt of q.options; track $index) {
                    <label class="option" [class.checked]="answers()[q.id] === $index">
                      <input type="radio" [name]="q.id" [checked]="answers()[q.id] === $index" (change)="choose(q.id, $index)" />
                      {{ opt }}
                    </label>
                  }
                </fieldset>
              </li>
            }
          </ol>

          <div class="submit-bar">
            <button type="button" class="btn-ink" (click)="submit()" [disabled]="submitting()">Rendre ma copie</button>
          </div>
        }
      }

      @case ('done') {
        @if (result(); as r) {
          <section class="sheet result">
            <p class="grade"><span class="marker">{{ r.grade }} / 20</span></p>
            <p>{{ r.score }} bonne{{ r.score > 1 ? 's' : '' }} réponse{{ r.score > 1 ? 's' : '' }} sur {{ r.total }}.</p>
            <button type="button" class="btn-paper" (click)="phase.set('setup')">Nouvel examen</button>
          </section>

          <ol class="questions corrections">
            @for (d of r.details; track d.questionId; let i = $index) {
              <li class="sheet" [class.ok]="d.correct" [class.ko]="!d.correct">
                <p class="q">{{ i + 1 }}. {{ d.question }}</p>
                <p>
                  @if (d.answerIndex === null) {
                    <span class="pill bad">Sans réponse</span>
                  } @else if (d.correct) {
                    <span class="pill ok">Juste</span> {{ d.options[d.answerIndex] }}
                  } @else {
                    <span class="pill bad">Faux</span> <s>{{ d.options[d.answerIndex] }}</s>
                  }
                </p>
                @if (!d.correct) {
                  <p>Bonne réponse : <strong>{{ d.options[d.correctAnswerIndex] }}</strong></p>
                }
                <p class="expl">{{ d.explanation }} <app-source-link [documentId]="d.documentId" [name]="d.sourceDoc" [page]="d.sourcePage" /></p>
              </li>
            }
          </ol>
        }
      }
    }
  `,
  styles: [`
    .setup {
      h2 { margin: 0 0 0.5rem; }
      p { color: var(--ink-soft); max-width: 60ch; }
      .count { max-width: 260px; margin: 1.25rem 0; span { font-weight: 700; font-size: 0.9rem; } }
    }

    .timer {
      position: sticky;
      top: 4.5rem;
      z-index: 5;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      padding: 0.6rem 1rem;
      margin-bottom: 1rem;
      background: var(--ink);
      color: var(--paper);
      border-radius: var(--radius-md);
      font-size: 0.88rem;

      strong { font-family: var(--font-display); font-size: 1.5rem; font-weight: 400; font-variant-numeric: tabular-nums; }
      &.urgent strong { color: var(--highlight); animation: pulse 1s infinite; }
    }

    @keyframes pulse { 50% { opacity: 0.5; } }

    .questions {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    fieldset { margin: 0; padding: 0; border: 0; display: flex; flex-direction: column; gap: 0.4rem; }
    legend { margin-bottom: 0.75rem; font-weight: 700; color: var(--ink); line-height: 1.45; }

    .option {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.55rem 0.75rem;
      border: 1.5px solid var(--grid);
      border-radius: var(--radius-md);
      cursor: pointer;

      input { accent-color: var(--pen); }
      &:hover { border-color: var(--ink-faint); }
      &.checked { border-color: var(--ink); background: var(--highlight-soft); }
    }

    .submit-bar { display: flex; justify-content: flex-end; margin-top: 1.25rem; }

    .result {
      text-align: center;
      margin-bottom: 1.25rem;
      .grade { margin: 0; font-family: var(--font-display); font-size: 3.2rem; }
      p { color: var(--ink-soft); }
    }

    .corrections li {
      border-left: 4px solid var(--grid);
      &.ok { border-left-color: var(--success); }
      &.ko { border-left-color: var(--danger); }
      p { margin: 0.35rem 0; }
      .q { font-weight: 700; color: var(--ink); }
      .expl { color: var(--ink-soft); font-size: 0.9rem; }
    }
  `],
})
export class MockExam {
  private study = inject(StudyService);
  private toast = inject(ToastService);

  subject = input('');
  count = 8;

  phase = signal<Phase>('setup');
  exam = signal<Exam | null>(null);
  answers = signal<Record<string, number>>({});
  remaining = signal(0);
  starting = signal(false);
  submitting = signal(false);
  result = signal<ExamResult | null>(null);

  answeredCount = computed(() => Object.keys(this.answers()).length);
  clock = computed(() => {
    const s = Math.max(0, this.remaining());
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  });

  private timer?: ReturnType<typeof setInterval>;
  private startedAt = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  start() {
    this.starting.set(true);
    this.study.exam(this.subject(), this.count).subscribe({
      next: exam => {
        this.starting.set(false);
        if (!exam.questions.length) {
          this.toast.info("Pas encore de questions pour cette matière.");
          return;
        }
        this.exam.set(exam);
        this.answers.set({});
        this.remaining.set(exam.durationMinutes * 60);
        this.startedAt = Date.now();
        this.phase.set('running');
        clearInterval(this.timer);
        this.timer = setInterval(() => {
          this.remaining.update(s => s - 1);
          if (this.remaining() <= 0) {
            this.toast.info('Temps écoulé : votre copie a été ramassée.');
            this.submit();
          }
        }, 1000);
      },
      error: err => {
        this.starting.set(false);
        this.toast.error(apiErrorMessage(err));
      },
    });
  }

  choose(questionId: string, index: number) {
    this.answers.update(a => ({ ...a, [questionId]: index }));
  }

  submit() {
    const exam = this.exam();
    if (!exam || this.submitting()) return;
    const unanswered = exam.questions.length - this.answeredCount();
    if (this.remaining() > 0 && unanswered > 0 && !confirm(`${unanswered} question(s) sans réponse. Rendre la copie quand même ?`)) return;

    clearInterval(this.timer);
    this.submitting.set(true);
    const answers = exam.questions.map(q => ({ questionId: q.id, answerIndex: this.answers()[q.id] ?? null }));
    const minutes = (Date.now() - this.startedAt) / 60_000;
    this.study.submitExam(exam.subject, minutes, answers).subscribe({
      next: r => {
        this.submitting.set(false);
        this.result.set(r);
        this.phase.set('done');
      },
      error: err => {
        this.submitting.set(false);
        this.toast.error(apiErrorMessage(err));
      },
    });
  }
}
