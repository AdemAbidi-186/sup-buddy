import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CourseMapSubject, MasteryStatus } from '../../../../core/models/api.models';

const STATUS_LABELS: Record<MasteryStatus, string> = {
  mastered: 'Maîtrisé',
  review_needed: 'À revoir',
  critical: 'Fragile',
  not_started: 'Pas encore travaillé',
};

/* Carte du cours : chaque matière, ses notions et le niveau de maîtrise de chacune */
@Component({
  selector: 'app-concept-map',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="legend" aria-hidden="true">
      @for (s of legend; track s) {
        <span><i [class]="s"></i>{{ labels[s] }}</span>
      }
    </div>

    <div class="subjects">
      @for (subject of subjects(); track subject.subject) {
        <section class="sheet subject" [style.--accent]="subject.color">
          <header>
            <h2>{{ subject.subject }}</h2>
            <a routerLink="/study" [queryParams]="{ subject: subject.subject }" class="btn-link">S'entraîner</a>
          </header>
          <ul>
            @for (t of subject.topics; track t.topic) {
              <li>
                <span class="topic">{{ t.topic }}</span>
                <span class="bar" role="img" [attr.aria-label]="t.topic + ' : ' + labels[t.status] + (t.attempts ? ', ' + t.masteryPercentage + ' %' : '')">
                  <span class="fill" [class]="t.status" [style.width.%]="t.attempts ? t.masteryPercentage : 0"></span>
                </span>
                <span class="pct">{{ t.attempts ? t.masteryPercentage + ' %' : '–' }}</span>
              </li>
            } @empty {
              <li class="none">Aucune question pour cette matière pour l'instant.</li>
            }
          </ul>
        </section>
      }
    </div>
  `,
  styles: [`
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 1rem;
      font-size: 0.82rem;
      color: var(--ink-soft);

      span { display: flex; align-items: center; gap: 0.35rem; }
      i { width: 12px; height: 12px; border-radius: 3px; }
    }

    .subjects {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
      gap: 1.25rem;
    }

    .subject {
      border-top: 4px solid var(--accent);
      header { display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; margin-bottom: 0.75rem; }
      h2 { margin: 0; font-size: 1.15rem; color: var(--ink); }
      .btn-link { text-decoration: none; font-weight: 700; color: var(--pen); }
      ul { margin: 0; padding: 0; list-style: none; }
    }

    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 110px 3rem;
      align-items: center;
      gap: 0.75rem;
      padding: 0.5rem 0;
      border-bottom: 1px dashed var(--grid);
      &:last-child { border-bottom: 0; }
      &.none { display: block; color: var(--ink-faint); font-size: 0.9rem; }
    }

    .topic { font-size: 0.92rem; color: var(--ink); }
    .pct { text-align: right; font-weight: 700; font-size: 0.88rem; color: var(--ink-soft); }

    .bar { height: 8px; border-radius: 4px; background: var(--surface-sunken); overflow: hidden; }
    .fill { display: block; height: 100%; border-radius: 4px; transition: width 0.8s var(--ease-ink); }

    .mastered { background: var(--success); }
    .review_needed { background: var(--warning); }
    .critical { background: var(--danger); }
    .not_started { background: var(--border-strong); }

    @media (max-width: 520px) {
      .subjects { grid-template-columns: 1fr; }
      li { grid-template-columns: minmax(0, 1fr) 70px 2.6rem; }
    }
  `],
})
export class ConceptMap {
  subjects = input<CourseMapSubject[]>([]);
  labels = STATUS_LABELS;
  legend: MasteryStatus[] = ['mastered', 'review_needed', 'critical', 'not_started'];
}
