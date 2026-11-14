import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroArrowRight, heroMagnifyingGlass } from '@ng-icons/heroicons/outline';
import { combineLatest, debounceTime, switchMap } from 'rxjs';
import { ACTIVITY_LABELS, Activity, ActivityType } from '../../../../core/models/api.models';
import { ChatService } from '../../../../core/services/chat';
import { ProgressService } from '../../../../core/services/progress';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';

const FILTERS: Array<{ value: ActivityType | ''; label: string }> = [
  { value: '', label: 'Tout' },
  { value: 'chat', label: 'Questions' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'exam', label: 'Examens' },
  { value: 'flashcard', label: 'Flashcards' },
  { value: 'upload', label: 'Imports' },
];

@Component({
  selector: 'app-history-page',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterLink, NgIconComponent, EmptyState],
  providers: [provideIcons({ heroMagnifyingGlass, heroArrowRight })],
  template: `
    <header class="page-header">
      <div>
        <h1>Historique</h1>
        <p class="subtitle">Tout ce que vous avez fait sur Sup'Buddy, jour par jour.</p>
      </div>
    </header>

    <div class="layout">
      <section class="timeline-col">
        <div class="toolbar">
          <div class="tabs" role="group" aria-label="Type d'activité">
            @for (f of filters; track f.value) {
              <button type="button" [class.active]="type() === f.value" (click)="type.set(f.value)">{{ f.label }}</button>
            }
          </div>
          <label class="search">
            <ng-icon name="heroMagnifyingGlass" />
            <input type="search" placeholder="Rechercher" [ngModel]="query()" (ngModelChange)="query.set($event)" aria-label="Rechercher dans l'historique" />
          </label>
        </div>

        @for (day of days(); track day.date) {
          <section class="day">
            <h2>{{ day.date | date: 'EEEE d MMMM' }}</h2>
            <ul>
              @for (a of day.items; track a.id) {
                <li>
                  <time>{{ a.at | date: 'HH:mm' }}</time>
                  <span class="pill" [attr.data-type]="a.type">{{ labels[a.type] }}</span>
                  <span class="what">{{ a.label }}</span>
                  <span class="mins">{{ a.minutes }} min</span>
                </li>
              }
            </ul>
          </section>
        } @empty {
          <app-empty-state title="Rien pour l'instant" description="Aucune activité ne correspond à ces filtres." />
        }
      </section>

      <aside class="sheet conversations">
        <h2>Conversations</h2>
        <ul>
          @for (c of chat.conversations(); track c.id) {
            <li>
              <a [routerLink]="['/assistant']" [queryParams]="{ c: c.id }">
                <span class="title">{{ c.title }}</span>
                <span class="meta">{{ c.messageCount }} messages · {{ c.updatedAt | date: 'd MMM' }}</span>
              </a>
            </li>
          } @empty {
            <li class="none">Aucune conversation.</li>
          }
        </ul>
      </aside>
    </div>
  `,
  styles: [`
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 1.5rem; align-items: start; }

    .toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.75rem; margin-bottom: 1.25rem; }

    .search {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.45rem 0.75rem;
      border: 1.5px solid var(--grid);
      border-radius: var(--radius-md);
      background: var(--sheet);
      color: var(--ink-faint);
      &:focus-within { border-color: var(--ink); }
      input { border: 0; outline: none; background: none; color: var(--ink); min-width: 0; }
    }

    .day {
      margin-bottom: 1.5rem;
      h2 { margin: 0 0 0.5rem; font-size: 1.1rem; color: var(--margin); &::first-letter { text-transform: uppercase; } }
      ul { margin: 0; padding: 0; list-style: none; background: var(--sheet); border: 1px solid var(--grid); border-radius: var(--radius-lg); }
      li {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.7rem 1rem;
        border-bottom: 1px dashed var(--grid);
        &:last-child { border-bottom: 0; }
      }
      time { font-variant-numeric: tabular-nums; color: var(--ink-faint); font-size: 0.85rem; }
      .what { flex: 1; min-width: 0; color: var(--ink); }
      .mins { font-size: 0.82rem; color: var(--ink-soft); white-space: nowrap; }
      .pill[data-type='quiz'], .pill[data-type='exam'] { background: var(--primary-light); border-color: transparent; color: var(--pen); }
      .pill[data-type='flashcard'] { background: var(--highlight-soft); border-color: transparent; color: var(--warning-ink); }
    }

    .conversations {
      position: sticky;
      top: 5rem;
      h2 { margin: 0 0 0.75rem; font-size: 1.15rem; }
      ul { margin: 0; padding: 0; list-style: none; }
      a { display: flex; flex-direction: column; padding: 0.55rem 0.4rem; border-radius: var(--radius-sm); text-decoration: none; }
      a:hover { background: var(--highlight-soft); }
      .title { color: var(--ink); font-size: 0.92rem; }
      .meta { color: var(--ink-faint); font-size: 0.78rem; }
      .none { color: var(--ink-faint); }
    }

    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; }
      .conversations { position: static; }
    }
    @media (max-width: 520px) {
      .day .mins { display: none; }
      .search { width: 100%; }
    }
  `],
})
export class HistoryPage {
  private progress = inject(ProgressService);
  chat = inject(ChatService);

  filters = FILTERS;
  labels = ACTIVITY_LABELS;
  type = signal<ActivityType | ''>('');
  query = signal('');

  /* Recharge l'historique quand le filtre ou la recherche changent */
  private activity = toSignal(
    combineLatest([toObservable(this.type), toObservable(this.query).pipe(debounceTime(250))]).pipe(
      switchMap(([type, q]) => this.progress.history(type, q)),
    ),
    { initialValue: [] as Activity[] },
  );

  /* Regroupe par jour pour l'affichage chronologique */
  days = computed(() => {
    const groups = new Map<string, Activity[]>();
    for (const a of this.activity()) {
      const key = a.at.slice(0, 10);
      groups.set(key, [...(groups.get(key) ?? []), a]);
    }
    return [...groups].map(([date, items]) => ({ date, items }));
  });

  constructor() {
    this.chat.loadConversations().subscribe();
  }
}
