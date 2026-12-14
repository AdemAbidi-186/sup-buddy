import { DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroAcademicCap, heroCheckBadge, heroClock, heroFire } from '@ng-icons/heroicons/outline';
import { CourseMapSubject } from '../../../../core/models/api.models';
import { ProgressService } from '../../../../core/services/progress';
import { ConceptMap } from '../../components/concept-map/concept-map';

@Component({
  selector: 'app-analytics-page',
  standalone: true,
  imports: [ConceptMap, DecimalPipe, NgIconComponent],
  providers: [provideIcons({ heroAcademicCap, heroClock, heroFire, heroCheckBadge })],
  template: `
    <header class="page-header">
      <div>
        <h1>Progression</h1>
        <p class="subtitle">Votre maîtrise par notion, calculée à partir de vos réponses aux QCM et examens blancs.</p>
      </div>
    </header>

    @if (progress.stats(); as s) {
      <section class="stats" aria-label="Indicateurs">
        <div class="stat">
          <ng-icon name="heroCheckBadge" class="icon" />
          <span class="value">{{ s.averageScore }} %</span>
          <span class="label">de bonnes réponses</span>
        </div>
        <div class="stat">
          <ng-icon name="heroAcademicCap" class="icon" />
          <span class="value">{{ s.questionsAnswered }}</span>
          <span class="label">questions répondues · {{ s.completedQuizzes }} quiz et examens</span>
        </div>
        <div class="stat">
          <ng-icon name="heroFire" class="icon" />
          <span class="value">{{ s.streakDays }} j</span>
          <span class="label">de révision d'affilée</span>
        </div>
        <div class="stat">
          <ng-icon name="heroClock" class="icon" />
          <span class="value">{{ s.studyTimeHours | number }} h</span>
          <span class="label">d'étude sur 30 jours</span>
        </div>
      </section>
    }

    <app-concept-map [subjects]="courseMap()" />
  `,
  styles: [`
    .stats {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1rem;
      margin-bottom: 1.75rem;
    }

    .stat {
      display: flex;
      flex-direction: column;
      padding: 1.1rem 1.25rem;
      background: var(--sheet);
      border: 1px solid var(--grid);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-md);

      .icon { display: flex; font-size: 1.3rem; color: var(--pen); margin-bottom: 0.6rem; }
      .value { font-family: var(--font-display); font-size: 1.9rem; line-height: 1.1; color: var(--ink); }
      .label { font-size: 0.85rem; color: var(--ink-soft); }
    }

    @media (max-width: 900px) { .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `],
})
export class AnalyticsPage implements OnInit {
  progress = inject(ProgressService);
  courseMap = signal<CourseMapSubject[]>([]);

  ngOnInit() {
    this.progress.loadStats();
    this.progress.courseMap().subscribe(m => this.courseMap.set(m));
  }
}
