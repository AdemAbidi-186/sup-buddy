import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroShieldCheck, 
  heroUsers, 
  heroDocumentText, 
  heroServerStack,
  heroCheckCircle
} from '@ng-icons/heroicons/outline';
import { AuthService } from '../../../../core/services/auth';

@Component({
  selector: 'app-admin-page',
  standalone: true,
  imports: [NgIconComponent],
  providers: [
    provideIcons({
      heroShieldCheck,
      heroUsers,
      heroDocumentText,
      heroServerStack,
      heroCheckCircle
    })
  ],
  template: `
    <div class="admin-container">
      <div class="page-header">
        <div>
          <h2>Administration système</h2>
          <p class="subtitle">Surveillez le statut du vecteur d'indexation RAG et gérez les utilisateurs.</p>
        </div>

        <div class="system-status-pill">
          <ng-icon name="heroCheckCircle" class="check-icon"></ng-icon>
          <span>Base Vectorielle Opérationnelle</span>
        </div>
      </div>

      <div class="admin-grid">
        <div class="admin-card glass-card">
          <div class="card-header">
            <ng-icon name="heroUsers" class="card-icon"></ng-icon>
            <h3>Utilisateurs Inscrits</h3>
          </div>
          <div class="big-number">1,248</div>
          <p class="card-desc">Comptes étudiants et enseignants actifs sur Sup'Buddy.</p>
        </div>

        <div class="admin-card glass-card">
          <div class="card-header">
            <ng-icon name="heroDocumentText" class="card-icon"></ng-icon>
            <h3>Documents Indexés</h3>
          </div>
          <div class="big-number">4,890</div>
          <p class="card-desc">Fichiers traités et découpés en chunks vectoriels.</p>
        </div>

        <div class="admin-card glass-card">
          <div class="card-header">
            <ng-icon name="heroServerStack" class="card-icon"></ng-icon>
            <h3>Index Vectoriel (Embedding)</h3>
          </div>
          <div class="big-number">99.8%</div>
          <p class="card-desc">Taux de précision RAG & disponibilité du pipeline AI.</p>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .admin-container {
      max-width: 1050px;
      margin: 0 auto;

      .page-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 2rem;

        h2 { margin: 0; font-size: 1.5rem; color: var(--text-main); }
        .subtitle { margin: 0.3rem 0 0 0; color: var(--text-muted); font-size: 0.9rem; }

        .system-status-pill {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          background: var(--success-light);
          border: 1px solid var(--success-light);
          color: var(--success-ink);
          padding: 0.5rem 0.9rem;
          border-radius: var(--radius-full);
          font-weight: 600;
          font-size: 0.85rem;

          .check-icon { font-size: 1.1rem; color: var(--success); }
        }
      }

      .admin-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
        gap: 1.5rem;

        .admin-card {
          padding: 1.5rem;

          .card-header {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            margin-bottom: 1rem;

            .card-icon {
              font-size: 1.3rem;
              color: var(--primary);
            }

            h3 { margin: 0; font-size: 1.05rem; color: var(--text-main); }
          }

          .big-number {
            font-size: 2.2rem;
            font-weight: 800;
            color: var(--text-main);
            margin-bottom: 0.5rem;
          }

          .card-desc {
            margin: 0;
            font-size: 0.85rem;
            color: var(--text-muted);
            line-height: 1.4;
          }
        }
      }
    }
  `]
})
export class AdminPage {
  authService = inject(AuthService);
}