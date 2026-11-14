import { Component, inject } from '@angular/core';
import { DocumentService } from '../../../../core/services/document';

@Component({
  selector: 'app-doc-list',
  standalone: true,
  template: `
    <div class="doc-list-card">
      <h3>Mes Documents Indexés ({{ docService.documents().length }})</h3>
      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>Titre</th>
              <th>Matière</th>
              <th>Pages</th>
              <th>Statut</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            @for (doc of docService.documents(); track doc.id) {
              <tr>
                <td><strong>{{ doc.title }}</strong></td>
                <td><span class="badge">{{ doc.subject }}</span></td>
                <td>{{ doc.pageCount }}</td>
                <td>
                  <span class="status-pill" [class.indexed]="doc.status === 'indexed'">
                    {{ doc.status === 'indexed' ? 'Ready (RAG)' : 'Indexing...' }}
                  </span>
                </td>
                <td>
                  <button class="btn-delete" (click)="docService.deleteDocument(doc.id)">Supprimer</button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: [`
    .doc-list-card {
      background: var(--surface-card);
      padding: 1.5rem;
      border-radius: 0.75rem;
      border: 1px solid var(--border-subtle);

      table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;

        th, td {
          padding: 0.75rem 1rem;
          border-bottom: 1px solid var(--surface-sunken);
        }

        th { background: var(--bg-main); font-size: 0.85rem; color: var(--text-muted); }
      }

      .badge {
        background: var(--primary-light);
        color: var(--primary);
        padding: 0.2rem 0.5rem;
        border-radius: 0.25rem;
        font-size: 0.75rem;
      }

      .status-pill {
        font-size: 0.75rem;
        padding: 0.25rem 0.5rem;
        border-radius: 999px;
        background: var(--highlight-soft);
        color: var(--warning);

        &.indexed {
          background: var(--success-light);
          color: var(--success);
        }
      }

      .btn-delete {
        background: transparent;
        color: var(--danger);
        border: none;
        cursor: pointer;
        font-size: 0.85rem;
      }
    }
  `]
})
export class DocList {
  docService = inject(DocumentService);
}