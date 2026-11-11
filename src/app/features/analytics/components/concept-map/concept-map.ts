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
      background: white;
      padding: 1.5rem;
      border-radius: 0.75rem;
      border: 1px solid #e2e8f0;

      h3 { margin-top: 0; margin-bottom: 0.25rem; font-size: 1.1rem; }
      .subtitle { color: #64748b; font-size: 0.85rem; margin-bottom: 1.5rem; }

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
              background: #e0e7ff;
              color: #4f46e5;
              border-radius: 0.25rem;
              font-weight: 600;
            }

            .topic-title { font-weight: 600; color: #0f172a; font-size: 0.95rem; }
          }

          .progress-bar-wrapper {
            display: flex;
            align-items: center;
            gap: 1rem;

            .progress-bar {
              flex: 1;
              height: 10px;
              background: #f1f5f9;
              border-radius: 999px;
              overflow: hidden;

              .progress-fill {
                height: 100%;
                border-radius: 999px;
                transition: width 0.4s ease;

                &.mastered { background: #10b981; }
                &.review { background: #f59e0b; }
                &.critical { background: #ef4444; }
              }
            }

            .percentage {
              font-size: 0.85rem;
              font-weight: 700;
              min-width: 40px;
              text-align: right;
              color: #475569;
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