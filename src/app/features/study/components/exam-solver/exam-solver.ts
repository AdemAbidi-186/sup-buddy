import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorMessage } from '../../../../core/api';
import { RagAnswer } from '../../../../core/models/api.models';
import { StudyService } from '../../../../core/services/study';
import { RichText } from '../../../../shared/components/rich-text/rich-text';
import { SourceLink } from '../../../../shared/components/source-link/source-link';

const EXAMPLE = 'Une fibre a n₁ = 1,48 et n₂ = 1,46. Calculer son ouverture numérique et son angle d’acceptance.';

/* Collez un énoncé d'exercice : l'assistant retrouve les passages de cours utiles */
@Component({
  selector: 'app-exam-solver',
  standalone: true,
  imports: [FormsModule, RichText, SourceLink],
  template: `
    <form class="sheet" (ngSubmit)="solve()">
      <div class="form-field">
        <label for="statement">Énoncé de l'exercice</label>
        <textarea id="statement" class="textarea" rows="5" name="statement" [(ngModel)]="statement" maxlength="3000" [placeholder]="example"></textarea>
        <span class="hint">L'assistant cherche les notions et formules utiles{{ subject() ? ' en ' + subject() : ' dans tous vos cours' }}, avec leurs pages.</span>
      </div>
      <div class="actions">
        <button type="button" class="btn-link" (click)="statement = example">Essayer avec un exemple</button>
        <button type="submit" class="btn-ink" [disabled]="statement.trim().length < 5 || loading()">
          {{ loading() ? 'Recherche…' : 'Trouver la méthode' }}
        </button>
      </div>
    </form>

    @if (error()) {
      <p class="form-alert" role="alert">{{ error() }}</p>
    }

    @if (answer(); as a) {
      <article class="sheet answer" aria-live="polite">
        <h2>Pistes de résolution</h2>
        <app-rich-text [text]="a.content" />
        @if (a.sources.length) {
          <h3>À relire dans vos cours</h3>
          <ul>
            @for (s of a.sources; track $index) {
              <li><app-source-link [documentId]="s.documentId" [name]="s.documentName" [page]="s.pageNumber" [passage]="s.highlightedText" /></li>
            }
          </ul>
        }
      </article>
    }
  `,
  styles: [`
    .actions { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; margin-top: 1rem; flex-wrap: wrap; }
    .form-alert { margin-top: 1rem; }

    .answer {
      margin-top: 1.25rem;
      border-left: 4px solid var(--pen);
      h2 { margin: 0 0 0.75rem; }
      h3 { margin: 1.25rem 0 0.5rem; font-family: var(--font-body); font-size: 0.95rem; color: var(--ink); }
      app-rich-text { line-height: 1.6; }
      ul { margin: 0; padding-left: 1.2rem; color: var(--ink-soft); }
    }
  `],
})
export class ExamSolver {
  private study = inject(StudyService);

  subject = input('');
  example = EXAMPLE;
  statement = '';
  loading = signal(false);
  error = signal('');
  answer = signal<RagAnswer | null>(null);

  solve() {
    this.loading.set(true);
    this.error.set('');
    this.study.solve(this.statement.trim(), this.subject() || 'all').subscribe({
      next: a => {
        this.answer.set(a);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(apiErrorMessage(err, 'La recherche a échoué.'));
        this.loading.set(false);
      },
    });
  }
}
