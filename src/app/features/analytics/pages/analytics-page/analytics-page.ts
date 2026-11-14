import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroArrowTrendingUp, 
  heroAcademicCap, 
  heroClock, 
  heroFire,
  heroCheckBadge
} from '@ng-icons/heroicons/outline';
import { AnalyticsService } from '../../../../core/services/analytics';
import { ConceptMap } from '../../components/concept-map/concept-map';

@Component({
  selector: 'app-analytics-page',
  standalone: true,
  imports: [NgIconComponent, ConceptMap],
  providers: [
    provideIcons({
      heroArrowTrendingUp,
      heroAcademicCap,
      heroClock,
      heroFire,
      heroCheckBadge
    })
  ],
  template: `
    <div class="analytics-container">
      <div class="page-header">
        <h2>Tableau de Progression & Analytics</h2>
        <p class="subtitle">Suivez vos performances, vos taux de maîtrise et identifiez vos points à réviser.</p>
      </div>

      <div class="stats-grid">
        <div class="stat-card glass-card">
          <div class="stat-icon-wrapper indigo">
            <ng-icon name="heroArrowTrendingUp"></ng-icon>
          </div>
          <div class="stat-content">
            <span class="value">84%</span>
            <span class="label">Maîtrise Globale</span>
          </div>
        </div>

        <div class="stat-card glass-card">
          <div class="stat-icon-wrapper green">
            <ng-icon name="heroCheckBadge"></ng-icon>
          </div>
          <div class="stat-content">
            <span class="value">142</span>
            <span class="label">Questions Répondues</span>
          </div>
        </div>

        <div class="stat-card glass-card">
          <div class="stat-icon-wrapper orange">
            <ng-icon name="heroFire"></ng-icon>
          </div>
          <div class="stat-content">
            <span class="value">5 Jours</span>
            <span class="label">Série Actuelle</span>
          </div>
        </div>

        <div class="stat-card glass-card">
          <div class="stat-icon-wrapper purple">
            <ng-icon name="heroClock"></ng-icon>
          </div>
          <div class="stat-content">
            <span class="value">12.5h</span>
            <span class="label">Temps d'Étude</span>
          </div>
        </div>
      </div>

      <app-concept-map></app-concept-map>
    </div>
  `,
  styles: [`
    .analytics-container {
      max-width: 1050px;
      margin: 0 auto;

      .page-header {
        margin-bottom: 2rem;
        h2 { margin: 0; font-size: 1.5rem; color: var(--text-main); }
        .subtitle { margin: 0.3rem 0 0 0; color: var(--text-muted); font-size: 0.9rem; }
      }

      .stats-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 1.25rem;

        .stat-card {
          padding: 1.25rem;
          display: flex;
          align-items: center;
          gap: 1rem;

          .stat-icon-wrapper {
            width: 44px;
            height: 44px;
            border-radius: var(--radius-md);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1.3rem;

            &.indigo { background: var(--primary-light); color: var(--primary); }
            &.green { background: var(--success-light); color: var(--success); }
            &.orange { background: var(--highlight-soft); color: var(--warning-ink); }
            &.purple { background: var(--primary-light); color: var(--primary); }
          }

          .stat-content {
            display: flex;
            flex-direction: column;
            .value { font-size: 1.35rem; font-weight: 800; color: var(--text-main); }
            .label { font-size: 0.82rem; color: var(--text-muted); }
          }
        }
      }
    }
  `]
})
export class AnalyticsPage {
  analyticsService = inject(AnalyticsService);
}