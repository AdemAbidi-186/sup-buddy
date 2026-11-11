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
      background: white;
      padding: 1.5rem;
      border-radius: 0.75rem;
      border: 1px solid #e2e8f0;

      table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;

        th, td {
          padding: 0.75rem 1rem;
          border-bottom: 1px solid #f1f5f9;
        }

        th { background: #f8fafc; font-size: 0.85rem; color: #64748b; }
      }

      .badge {
        background: #e0e7ff;
        color: #4f46e5;
        padding: 0.2rem 0.5rem;
        border-radius: 0.25rem;
        font-size: 0.75rem;
      }

      .status-pill {
        font-size: 0.75rem;
        padding: 0.25rem 0.5rem;
        border-radius: 999px;
        background: #fef3c7;
        color: #d97706;

        &.indexed {
          background: #d1fae5;
          color: #059669;
        }
      }

      .btn-delete {
        background: transparent;
        color: #ef4444;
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