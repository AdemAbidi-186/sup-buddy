import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-system-status',
  standalone: true,
  template: `
    <div class="status-card">
      <h3>Statut du Système RAG & Vector Store</h3>
      
      <div class="metrics-grid">
        <div class="metric">
          <span class="label">Bases Vectorielles (ChromaDB)</span>
          <span class="status ok">🟢 Opérationnel</span>
        </div>
        <div class="metric">
          <span class="label">Modèle LLM (RAG Inference)</span>
          <span class="status ok">🟢 En ligne (24ms)</span>
        </div>
        <div class="metric">
          <span class="label">Documents en file d'attente</span>
          <span class="status">0 document</span>
        </div>
      </div>

      <div class="actions-area">
        <button class="btn-reindex" [disabled]="isReindexing()" (click)="triggerReindex()">
          {{ isReindexing() ? '⏳ Re-indexation globale en cours...' : '🔄 Forcer la re-indexation globale RAG' }}
        </button>
      </div>
    </div>
  `,
  styles: [`
    .status-card {
      background: white;
      padding: 1.5rem;
      border-radius: 0.75rem;
      border: 1px solid #e2e8f0;

      h3 { margin-top: 0; margin-bottom: 1rem; font-size: 1.1rem; }

      .metrics-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 1rem;
        margin-bottom: 1.5rem;

        .metric {
          background: #f8fafc;
          padding: 1rem;
          border-radius: 0.5rem;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;

          .label { font-size: 0.85rem; color: #64748b; }
          .status { font-weight: 600; font-size: 0.95rem; color: #334155; }
          .status.ok { color: #059669; }
        }
      }

      .btn-reindex {
        background: #4f46e5;
        color: white;
        border: none;
        padding: 0.75rem 1.25rem;
        border-radius: 0.5rem;
        font-weight: 600;
        cursor: pointer;
        &:disabled { opacity: 0.6; cursor: not-allowed; }
      }
    }
  `]
})
export class SystemStatus {
  isReindexing = signal(false);

  triggerReindex() {
    this.isReindexing.set(true);
    setTimeout(() => {
      this.isReindexing.set(false);
    }, 3000);
  }
}