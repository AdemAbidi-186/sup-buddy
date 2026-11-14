import { Component, inject } from '@angular/core';
import { AnalyticsService } from '../../../../core/services/analytics';

@Component({
  selector: 'app-concept-map',
  standalone: true,
  template: `
    <div class="concept-card">
      <h3>Maîtrise des Notions & Points Faibles</h3>
      <p class="subtitle">Analyse basée sur vos réponses aux QCMs et vos interactions avec l'Assistant AI.</p>

      <div class="concepts-list">
        @for (concept of analyticsService.conceptsMastery(); track concept.topic) {
          <div class="concept-row">
            <div class="concept-info">
              <span class="subject-tag">{{ concept.subject }}</span>
              <span class="topic-title">{{ concept.topic }}</span>
            </div>

            <div class="progress-bar-wrapper">
              <div class="progress-bar">
                <div 
                  class="progress-fill"
                  [style.width.%]="concept.masteryPercentage"
                  [class.mastered]="concept.status === 'mastered'"
                  [class.review]="concept.status === 'review_needed'"
                  [class.critical]="concept.status === 'critical'">
                </div>
              </div>
              <span class="percentage">{{ concept.masteryPercentage }}%</span>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .concept-card {
      background: var(--surface-card);
      padding: 1.5rem;
      border-radius: 0.75rem;
      border: 1px solid var(--border-subtle);

      h3 { margin-top: 0; margin-bottom: 0.25rem; font-size: 1.1rem; }
      .subtitle { color: var(--text-muted); font-size: 0.85rem; margin-bottom: 1.5rem; }

      .concepts-list {
        display: flex;
        flex-direction: column;
        gap: 1.25rem;

        .concept-row {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;

          .concept-info {
            display: flex;
            align-items: center;
            gap: 0.75rem;

            .subject-tag {
              font-size: 0.75rem;
              padding: 0.2rem 0.5rem;
              background: var(--primary-light);
              color: var(--primary);
              border-radius: 0.25rem;
              font-weight: 600;
            }

            .topic-title { font-weight: 600; color: var(--text-main); font-size: 0.95rem; }
          }

          .progress-bar-wrapper {
            display: flex;
            align-items: center;
            gap: 1rem;

            .progress-bar {
              flex: 1;
              height: 10px;
              background: var(--surface-sunken);
              border-radius: 999px;
              overflow: hidden;

              .progress-fill {
                height: 100%;
                border-radius: 999px;
                transition: width 0.4s ease;

                &.mastered { background: var(--success); }
                &.review { background: var(--warning); }
                &.critical { background: var(--danger); }
              }
            }

            .percentage {
              font-size: 0.85rem;
              font-weight: 700;
              min-width: 40px;
              text-align: right;
              color: var(--text-muted);
            }
          }
        }
      }
    }
  `]
})
export class ConceptMap {
  analyticsService = inject(AnalyticsService);
}