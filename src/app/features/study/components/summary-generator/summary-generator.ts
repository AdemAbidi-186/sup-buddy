import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorMessage } from '../../../../core/api';
import { Summary } from '../../../../core/models/api.models';
import { DocumentService } from '../../../../core/services/document';
import { StudyService } from '../../../../core/services/study';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { SourceLink } from '../../../../shared/components/source-link/source-link';

/* Fiche de synthèse : les idées clés d'un cours, chacune avec sa page */
@Component({
  selector: 'app-summary-generator',
  standalone: true,
  imports: [FormsModule, EmptyState, SourceLink],
  template: `
    <section class="sheet picker">
      <label class="form-field">
        <span>Cours à résumer</span>
        <select class="select" [ngModel]="docId()" (ngModelChange)="pick($event)">
          <option value="" disabled>Choisir un document indexé…</option>
          @for (d of indexedDocs(); track d.id) {
            <option [value]="d.id">{{ d.title }} — {{ d.subject }}</option>
          }
        </select>
      </label>
    </section>

    @if (loading()) {
      <p class="muted">Rédaction de la fiche…</p>
    } @else if (error()) {
      <p class="form-alert" role="alert">{{ error() }}</p>
    } @else if (summary(); as s) {
      <article class="sheet card">
        <header>
          <span class="pill">{{ s.subject }}</span>
          <h2>{{ s.title }}</h2>
        </header>
        @if (s.points.length) {
          <ul>
            @for (p of s.points; track $index) {
              <li><app-source-link class="page" [documentId]="s.documentId" [page]="p.page" [passage]="p.text" /> {{ p.text }}</li>
            }
          </ul>
          <button type="button" class="btn-paper btn-sm" (click)="print()">Imprimer la fiche</button>
        } @else {
          <app-empty-state title="Fiche vide" description="Aucun passage indexé pour ce document." />
        }
      </article>
    }
  `,
  styles: [`
    .picker { margin-bottom: 1.25rem; span { font-weight: 700; font-size: 0.9rem; } }
    .muted { color: var(--ink-soft); }

    .card {
      border-top: 4px solid var(--margin);
      header { margin-bottom: 1rem; }
      h2 { margin: 0.5rem 0 0; font-size: 1.4rem; color: var(--ink); word-break: break-word; }
      ul { margin: 0 0 1.25rem; padding: 0; list-style: none; }
      li {
        display: flex;
        gap: 0.75rem;
        padding: 0.6rem 0;
        border-bottom: 1px dashed var(--grid);
        line-height: 1.55;
      }
      .page { flex-shrink: 0; min-width: 3.2rem; font-weight: 700; }
    }
  `],
})
export class SummaryGenerator implements OnInit {
  private study = inject(StudyService);
  private docs = inject(DocumentService);

  initialDoc = input('');
  docId = signal('');
  summary = signal<Summary | null>(null);
  loading = signal(false);
  error = signal('');

  indexedDocs = computed(() => this.docs.documents().filter(d => d.status === 'indexed'));

  ngOnInit() {
    if (this.initialDoc()) this.pick(this.initialDoc());
  }

  pick(id: string) {
    this.docId.set(id);
    this.loading.set(true);
    this.error.set('');
    this.study.summary(id).subscribe({
      next: s => {
        this.summary.set(s);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(apiErrorMessage(err, 'Impossible de générer la fiche.'));
        this.loading.set(false);
      },
    });
  }

  print() {
    window.print();
  }
}
