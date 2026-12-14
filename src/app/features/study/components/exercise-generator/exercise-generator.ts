import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GenerationKind } from '../../../../core/models/api.models';
import { DocumentService } from '../../../../core/services/document';
import { ExerciseGenerationService } from '../../../../core/services/exercise-generation';

/* Panneau « Créer depuis mes cours », commun au QCM, à l'examen blanc et aux flashcards */
@Component({
  selector: 'app-exercise-generator',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="sheet generator">
      <div class="head">
        <p>
          <strong>{{ kind() === 'quiz' ? 'De nouvelles questions' : 'De nouvelles flashcards' }} à partir de vos cours</strong>
          <span>L'IA les rédige et les relit, chacune avec sa page source.</span>
        </p>
        @if (!generation.running()) {
          <button type="button" class="btn-paper btn-sm" (click)="open.set(!open())" [attr.aria-expanded]="open()">
            {{ open() ? 'Fermer' : 'Générer' }}
          </button>
        }
      </div>

      @if (generation.running(); as running) {
        <p class="status" role="status">
          <span class="dot" aria-hidden="true"></span>
          {{ running === 'quiz' ? 'Rédaction des questions' : 'Rédaction des flashcards' }}… Comptez une à deux minutes ; vous pouvez continuer à réviser.
        </p>
      } @else if (open()) {
        @if (courses().length === 0) {
          <p class="status">Aucun cours lu{{ subject() ? ' en ' + subject() : '' }}. Importez-en un dans « Mes cours ».</p>
        } @else {
          <form (ngSubmit)="generate()">
            <div class="form-field course">
              <label for="gen-course">Cours</label>
              <select id="gen-course" class="select" name="course" [ngModel]="course()" (ngModelChange)="course.set($event)">
                @if (subject()) {
                  <option value="">Toute la matière</option>
                }
                @for (d of courses(); track d.id) {
                  <option [value]="d.id">{{ d.title }}</option>
                }
              </select>
            </div>
            <div class="form-field topic">
              <label for="gen-topic">Notion (facultatif)</label>
              <input id="gen-topic" class="input" name="topic" maxlength="120" placeholder="ex. photodiode" [(ngModel)]="topic" />
            </div>
            <div class="form-field count">
              <label for="gen-count">Nombre</label>
              <select id="gen-count" class="select" name="count" [(ngModel)]="count">
                @for (n of [5, 8, 12]; track n) {
                  <option [ngValue]="n">{{ n }}</option>
                }
              </select>
            </div>
            <button type="submit" class="btn-ink btn-sm">Lancer</button>
          </form>
        }
      }

      @if (generation.error(); as message) {
        <p class="form-alert" role="alert">{{ message }}</p>
      }
      <ng-content />
    </section>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    .generator { display: flex; flex-direction: column; gap: 1rem; width: 100%; padding: 1rem 1.25rem; margin-bottom: 1.25rem; box-shadow: none; }

    .head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem 1rem;
      flex-wrap: wrap;
      p { margin: 0; display: flex; flex-direction: column; }
      strong { color: var(--ink); }
      span { color: var(--ink-soft); font-size: 0.88rem; }
    }

    form { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 0.75rem; }
    .course { flex: 2 1 14rem; min-width: 0; }
    .topic { flex: 1 1 11rem; }
    .count { flex: 0 0 5.5rem; }
    .select, .input, form .btn-ink { height: 3rem; }

    .status { display: flex; align-items: center; gap: 0.6rem; margin: 0; color: var(--ink-soft); }
    .dot { flex-shrink: 0; width: 0.6rem; height: 0.6rem; border-radius: 50%; background: var(--pen); animation: blink 1.2s infinite; }
    @keyframes blink { 50% { opacity: 0.25; } }
    @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
    .form-alert { margin: 0; }
  `],
})
export class ExerciseGenerator {
  private docs = inject(DocumentService);
  generation = inject(ExerciseGenerationService);

  kind = input.required<GenerationKind>();
  subject = input('');

  open = signal(false);
  course = signal('');
  topic = '';
  count = 5;

  courses = computed(() => this.docs.documents().filter(d => d.status === 'indexed' && (!this.subject() || d.subject === this.subject())));

  constructor() {
    /* Le cours choisi doit rester dans la liste ; sans matière, il en faut toujours un */
    effect(() => {
      const courses = this.courses();
      if (!courses.some(d => d.id === this.course())) this.course.set(this.subject() ? '' : (courses[0]?.id ?? ''));
    });
  }

  generate() {
    const documentId = this.course() || undefined;
    const subject = this.subject() || this.courses().find(d => d.id === documentId)?.subject;
    if (!subject) return;
    this.generation.start({ kind: this.kind(), count: this.count, subject, documentId, topic: this.topic.trim() });
    this.open.set(false);
  }
}
