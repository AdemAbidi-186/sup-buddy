import { Component, inject } from '@angular/core';
import { AnalyticsService } from '../../../../core/services/analytics';

@Component({
  selector: 'app-progress-stats',
  standalone: true,
  template: `
    <div class="stats-grid">
      <div class="stat-card">
        <span class="icon">⏱️</span>
        <div class="info">
          <span class="label">Temps d'étude total</span>
          <span class="value">{{ analyticsService.studyTimeHours() }}h</span>
        </div>
      </div>

      <div class="stat-card">
        <span class="icon">🎯</span>
        <div class="info">
          <span class="label">Quiz Réalisés</span>
          <span class="value">{{ analyticsService.completedQuizzesCount() }}</span>
        </div>
      </div>

      <div class="stat-card">
        <span class="icon">📊</span>
        <div class="info">
          <span class="label">Moyenne Générale</span>
          <span class="value">{{ analyticsService.averageQuizScore() }}%</span>
        </div>
      </div>

      <div class="stat-card">
        <span class="icon">🔥</span>
        <div class="info">
          <span class="label">Régularité</span>
          <span class="value">5 Jours d'affilée</span>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 1.25rem;
      margin-bottom: 2rem;

      .stat-card {
        background: var(--surface-card);
        padding: 1.25rem;
        border-radius: 0.75rem;
        border: 1px solid var(--border-subtle);
        display: flex;
        align-items: center;
        gap: 1rem;

        .icon {
          font-size: 2rem;
          background: var(--bg-main);
          padding: 0.75rem;
          border-radius: 0.5rem;
        }

        .info {
          display: flex;
          flex-direction: column;

          .label { font-size: 0.85rem; color: var(--text-muted); }
          .value { font-size: 1.4rem; font-weight: 700; color: var(--text-main); margin-top: 0.2rem; }
        }
      }
    }
  `]
})
export class ProgressStats {
  analyticsService = inject(AnalyticsService);
}