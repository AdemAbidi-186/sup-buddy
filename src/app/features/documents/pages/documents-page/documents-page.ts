import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroDocumentPlus, 
  heroFolderOpen, 
  heroCheckCircle, 
  heroArrowPath,
  heroTrash,
  heroDocumentText
} from '@ng-icons/heroicons/outline';
import { DocumentService } from '../../../../core/services/document';

@Component({
  selector: 'app-documents-page',
  standalone: true,
  imports: [NgIconComponent],
  providers: [
    provideIcons({
      heroDocumentPlus,
      heroFolderOpen,
      heroCheckCircle,
      heroArrowPath,
      heroTrash,
      heroDocumentText
    })
  ],
  template: `
    <div class="docs-container">
      <div class="page-header">
        <div>
          <h2>Gestion des Cours & Documents</h2>
          <p class="subtitle">Indexez vos supports au format PDF pour les rendre accessibles à l'Assistant AI.</p>
        </div>

        <button class="btn-upload primary-gradient" (click)="triggerFileInput()">
          <ng-icon name="heroDocumentPlus" class="btn-icon"></ng-icon>
          Ajouter un Document
        </button>
        <input type="file" #fileInput (change)="onFileSelected($event)" accept=".pdf,.txt,.docx" hidden />
      </div>

      <div class="docs-grid">
        @for (doc of docService.documents(); track doc.id) {
          <div class="doc-card glass-card">
            <div class="doc-header">
              <div class="doc-type-icon">
                <ng-icon name="heroDocumentText"></ng-icon>
              </div>
              <button class="btn-delete" (click)="docService.deleteDocument(doc.id)" title="Supprimer">
                <ng-icon name="heroTrash"></ng-icon>
              </button>
            </div>

            <div class="doc-body">
              <h4 class="doc-title">{{ doc.title }}</h4>
              <span class="subject-badge">{{ doc.subject }}</span>
            </div>

            <div class="doc-footer">
              <span class="file-size">{{ getDocSize(doc) }}</span>
              <span class="status-pill" [class.indexed]="doc.status === 'indexed'">
                @if (doc.status === 'indexed') {
                  <ng-icon name="heroCheckCircle"></ng-icon> Indexé
                } @else {
                  <ng-icon name="heroArrowPath" class="spin"></ng-icon> Indexation...
                }
              </span>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .docs-container {
      max-width: 1050px;
      margin: 0 auto;

      .page-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 2rem;

        h2 { margin: 0; font-size: 1.5rem; color: var(--text-main); }
        .subtitle { margin: 0.3rem 0 0 0; color: var(--text-muted); font-size: 0.9rem; }

        .btn-upload {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.65rem 1.25rem;
          border: none;
          border-radius: var(--radius-md);
          color: white;
          font-weight: 600;
          cursor: pointer;
          box-shadow: var(--shadow-glow);
          transition: opacity 0.2s ease, box-shadow 0.2s ease;

          &:hover { opacity: 0.95; box-shadow: var(--shadow-lg); }
          .btn-icon { font-size: 1.2rem; display: flex; }
        }
      }

      .docs-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 1.25rem;

        .doc-card {
          padding: 1.25rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          min-height: 160px;

          .doc-header {
            display: flex;
            justify-content: space-between;
            align-items: center;

            .doc-type-icon {
              width: 38px;
              height: 38px;
              border-radius: var(--radius-md);
              background: var(--primary-light);
              color: var(--primary);
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 1.2rem;
            }

            .btn-delete {
              background: transparent;
              border: none;
              color: var(--text-light);
              cursor: pointer;
              font-size: 1.1rem;
              display: flex;
              padding: 0.3rem;
              border-radius: var(--radius-sm);
              transition: color 0.2s, background-color 0.2s;

              &:hover { color: var(--danger); background: color-mix(in srgb, var(--danger) 10%, transparent); }
            }
          }

          .doc-body {
            margin: 1rem 0;

            .doc-title {
              margin: 0 0 0.4rem 0;
              font-size: 0.98rem;
              font-weight: 700;
              color: var(--text-main);
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }

            .subject-badge {
              font-size: 0.75rem;
              background: var(--bg-main);
              color: var(--text-muted);
              padding: 0.2rem 0.5rem;
              border-radius: var(--radius-sm);
              border: 1px solid var(--border-subtle);
            }
          }

          .doc-footer {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 0.78rem;

            .file-size { color: var(--text-light); }

            .status-pill {
              display: flex;
              align-items: center;
              gap: 0.3rem;
              font-weight: 600;
              color: var(--warning);

              &.indexed { color: var(--success); }
              .spin { animation: spin 1.5s linear infinite; }
            }
          }
        }
      }
    }

    @keyframes spin {
      100% { transform: rotate(360deg); }
    }
  `]
})
export class DocumentsPage {
  docService = inject(DocumentService);

  getDocSize(doc: any): string {
    return doc.size || doc.fileSize || 'PDF';
  }

  triggerFileInput(): void {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    if (input) input.click();
  }

  onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      this.docService.uploadDocument(file, 'Général');
    }
  }
}