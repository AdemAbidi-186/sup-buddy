import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { apiErrorMessage } from '../../../../core/api';
import { Flashcard } from '../../../../core/models/api.models';
import { DocumentService } from '../../../../core/services/document';
import { ExerciseGenerationService } from '../../../../core/services/exercise-generation';
import { StudyService } from '../../../../core/services/study';
import { ToastService } from '../../../../core/services/toast';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { RichText } from '../../../../shared/components/rich-text/rich-text';
import { SourceLink } from '../../../../shared/components/source-link/source-link';
import { ExerciseGenerator } from '../exercise-generator/exercise-generator';

/* Notes SM-2 proposées après avoir retourné la carte */
const GRADES = [
  { grade: 1, label: 'Oublié', tone: 'bad' },
  { grade: 3, label: 'Difficile', tone: 'warn' },
  { grade: 4, label: 'Bien', tone: 'ok' },
  { grade: 5, label: 'Facile', tone: 'ok' },
];

@Component({
  selector: 'app-flashcards',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, EmptyState, ExerciseGenerator, RichText, SourceLink],
  template: `
    <div class="flashcards-wrapper">
      <app-exercise-generator kind="flashcards" [subject]="subject()" />

      <div class="toolbar">
        <div class="tabs" role="group" aria-label="Cartes affichées">
          <button type="button" [class.active]="dueOnly()" (click)="dueOnly.set(true)">À réviser ({{ dueCount() }})</button>
          <button type="button" [class.active]="!dueOnly()" (click)="dueOnly.set(false)">Toutes</button>
        </div>
        <button type="button" class="btn-paper btn-sm" (click)="showForm.set(!showForm())" [attr.aria-expanded]="showForm()">
          {{ showForm() ? 'Fermer' : '+ Nouvelle carte' }}
        </button>
      </div>

      @if (showForm()) {
        <form class="sheet new-card" [formGroup]="form" (ngSubmit)="create()" novalidate>
          <div class="form-field">
            <label for="fc-subject">Matière</label>
            <select id="fc-subject" class="select" formControlName="subject">
              @for (s of docs.subjects(); track s.id) {
                <option [value]="s.name">{{ s.name }}</option>
              }
            </select>
          </div>
          <div class="form-field">
            <label for="fc-front">Question (recto)</label>
            <input id="fc-front" class="input" formControlName="front" maxlength="300" />
          </div>
          <div class="form-field">
            <label for="fc-back">Réponse (verso)</label>
            <textarea id="fc-back" class="textarea" rows="3" formControlName="back" maxlength="1000"></textarea>
          </div>
          <button type="submit" class="btn-ink btn-sm" [disabled]="form.invalid">Ajouter la carte</button>
        </form>
      }

      @if (loading()) {
        <p class="muted">Chargement des cartes…</p>
      } @else if (currentCard(); as card) {
        <button type="button" class="card-container" data-sound="flick" (click)="flip()" [attr.aria-label]="isFlipped() ? 'Voir la question' : 'Voir la réponse'">
          <div class="card-inner" [class.flipped]="isFlipped()">
            <div class="card-face card-front">
              <span class="badge">{{ card.subject }}</span>
              <app-rich-text class="card-text" [class.long]="card.front.length > 150" [text]="card.front" [inline]="true" />
              <span class="hint">Cliquez pour voir la réponse</span>
            </div>
            <div class="card-face card-back">
              <span class="badge">Réponse</span>
              <app-rich-text class="card-text" [class.long]="card.back.length > 150" [text]="card.back" [inline]="true" />
              <span class="hint">Révision prévue le {{ card.dueDate | date: 'd MMM' }}</span>
            </div>
          </div>
        </button>

        @if (isFlipped() && dueOnly()) {
          <div class="grades" role="group" aria-label="Comment vous en êtes-vous souvenu ?">
            @for (g of grades; track g.grade) {
              <button type="button" class="btn-paper btn-sm" [class]="g.tone" (click)="review(card, g.grade)">{{ g.label }}</button>
            }
          </div>
        } @else {
          <div class="controls">
            <button type="button" class="btn-paper" data-sound="flick" (click)="prev()">Précédente</button>
            <span class="count">{{ currentIndex() + 1 }} / {{ cards().length }}</span>
            <button type="button" class="btn-paper" data-sound="flick" (click)="next()">Suivante</button>
          </div>
        }
        @if (isFlipped()) {
          <div class="card-links">
            @if (card.sourceDoc) {
              <app-source-link [documentId]="card.documentId" [name]="card.sourceDoc" [page]="card.sourcePage!" />
            }
            <button type="button" class="btn-link danger" (click)="remove(card)">Supprimer cette carte</button>
          </div>
        }
      } @else {
        <app-empty-state
          [title]="dueOnly() ? 'Tout est révisé' : 'Aucune carte'"
          [description]="dueOnly() ? emptyDue : emptyAll"
        />
      }
    </div>
  `,
  styles: [`
    .flashcards-wrapper {
      display: flex;
      flex-direction: column;
      align-items: center;
    }

    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
      width: 100%;
      margin-bottom: 1.5rem;
    }

    .new-card {
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
      width: 100%;
      margin-bottom: 1.5rem;
      .btn-ink { align-self: flex-start; }
    }

    .card-links { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 0.5rem 1.25rem; margin-top: 1rem; font-size: 0.88rem; }
    .muted { color: var(--ink-soft); }
    app-empty-state { width: 100%; }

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
    .card-text { margin: 0; font-family: var(--font-display); font-size: clamp(1.05rem, 3.5vw, 1.35rem); line-height: 1.4; text-align: center; }
    /* Une réponse longue tient sur la fiche, ou défile au-delà */
    .card-text.long { font-family: var(--font-body); font-size: 1rem; overflow-y: auto; }
    .hint { font-size: 0.8rem; color: #8a93b2; text-align: center; }

    .controls {
      display: flex;
      align-items: center;
      gap: 1.5rem;
      margin-top: 2rem;
      .count { font-weight: 700; color: var(--ink-soft); min-width: 3.5rem; text-align: center; }
      .btn-paper { padding: 0.55rem 1rem; }
    }

    .grades {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.5rem;
      margin-top: 2rem;
      .bad:hover { background: var(--danger-light); }
      .warn:hover { background: var(--highlight-soft); }
      .ok:hover { background: var(--success-light); }
    }
  `]
})
export class Flashcards {
  private study = inject(StudyService);
  private toast = inject(ToastService);
  docs = inject(DocumentService);
  private generation = inject(ExerciseGenerationService);

  subject = input('');
  grades = GRADES;
  emptyDue = "Aucune carte à revoir aujourd'hui pour cette matière. Revenez demain !";
  emptyAll = 'Ajoutez votre première carte avec le bouton ci-dessus.';

  private all = signal<Flashcard[]>([]);
  dueOnly = signal(true);
  loading = signal(true);
  showForm = signal(false);
  currentIndex = signal(0);
  isFlipped = signal(false);

  /* Relue à chaque changement de la liste : une carte générée à l'instant est déjà à réviser */
  private now = computed(() => (this.all(), new Date().toISOString()));
  private inSubject = computed(() => this.all().filter(c => !this.subject() || c.subject === this.subject()));
  dueCount = computed(() => this.inSubject().filter(c => c.dueDate <= this.now()).length);
  cards = computed(() => (this.dueOnly() ? this.inSubject().filter(c => c.dueDate <= this.now()) : this.inSubject()));
  currentCard = computed<Flashcard | undefined>(() => this.cards()[this.currentIndex()]);

  form = inject(FormBuilder).nonNullable.group({
    subject: ['', Validators.required],
    front: ['', [Validators.required, Validators.minLength(2)]],
    back: ['', Validators.required],
  });

  constructor() {
    this.study.flashcards(false).subscribe({
      next: cards => {
        this.all.set(cards);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    /* Cartes générées pendant que la page est ouverte : elles passent en premier */
    effect(() => {
      const cards = this.generation.result()?.cards ?? [];
      if (!cards.length) return;
      untracked(() => {
        const known = new Set(this.all().map(c => c.id));
        this.all.update(list => [...cards.filter(c => !known.has(c.id)), ...list]);
        this.currentIndex.set(0);
        this.isFlipped.set(false);
        this.generation.clearResult();
      });
    });
    /* Revenir à la première carte quand la liste affichée change */
    effect(() => {
      this.subject();
      this.dueOnly();
      this.currentIndex.set(0);
      this.isFlipped.set(false);
    });
    effect(() => {
      const first = this.subject() || this.docs.subjects()[0]?.name;
      if (first) this.form.controls.subject.setValue(first);
    });
  }

  remove(card: Flashcard) {
    if (!confirm('Supprimer cette carte ?')) return;
    this.study.removeFlashcard(card.id).subscribe({
      next: () => {
        this.all.update(list => list.filter(c => c.id !== card.id));
        this.isFlipped.set(false);
        if (this.currentIndex() >= this.cards().length) this.currentIndex.set(0);
      },
      error: err => this.toast.error(apiErrorMessage(err)),
    });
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

  /* SM-2 côté API : la carte revient dans 1, 6, puis n × facilité jours */
  review(card: Flashcard, grade: number) {
    this.study.review(card.id, grade).subscribe({
      next: updated => {
        this.all.update(list => list.map(c => (c.id === updated.id ? updated : c)));
        this.isFlipped.set(false);
        if (this.currentIndex() >= this.cards().length) this.currentIndex.set(0);
        const days = updated.interval;
        this.toast.info(`Prochaine révision dans ${days} jour${days > 1 ? 's' : ''}.`);
      },
      error: err => this.toast.error(apiErrorMessage(err)),
    });
  }

  create() {
    if (this.form.invalid) return;
    this.study.createFlashcard(this.form.getRawValue()).subscribe({
      next: card => {
        this.all.update(list => [card, ...list]);
        this.form.patchValue({ front: '', back: '' });
        this.form.markAsPristine();
        this.toast.success('Carte ajoutée à vos révisions du jour.');
      },
      error: err => this.toast.error(apiErrorMessage(err)),
    });
  }
}
