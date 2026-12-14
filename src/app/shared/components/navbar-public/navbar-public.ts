import { Component, ElementRef, HostListener, effect, inject, output, signal, untracked, viewChild } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroBars3, heroFire, heroMagnifyingGlass } from '@ng-icons/heroicons/outline';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { SearchResults } from '../../../core/models/api.models';
import { AuthService } from '../../../core/services/auth';
import { CoursePageTarget, CourseViewerService } from '../../../core/services/course-viewer';
import { PublicApiService } from '../../../core/services/public-api';
import { UiSoundService } from '../../../core/services/ui-sound';
import { ThemeToggle } from '../theme-toggle/theme-toggle';

interface ResultLink {
  label: string;
  meta: string;
  url?: string;
  query?: Record<string, string>;
  /* Passage de cours : ouvre la page au lieu d'un écran */
  course?: CoursePageTarget;
}

@Component({
  selector: 'app-navbar-public',
  standalone: true,
  imports: [NgIconComponent, ThemeToggle],
  providers: [provideIcons({ heroBars3, heroFire, heroMagnifyingGlass })],
  templateUrl: './navbar-public.html',
  styleUrl: './navbar-public.scss',
})
export class NavbarPublic {
  authService = inject(AuthService);
  private api = inject(PublicApiService);
  private router = inject(Router);
  private viewer = inject(CourseViewerService);
  private host = inject(ElementRef<HTMLElement>);
  sound = inject(UiSoundService);
  private soundBars = viewChild<ElementRef<HTMLElement>>('soundBars');

  toggleMenu = output<void>();
  searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  query = signal('');
  open = signal(false);
  loading = signal(false);
  groups = signal<Array<{ title: string; items: ResultLink[] }>>([]);

  constructor() {
    // Chaque son joué fait sauter les barres de l'interrupteur, une fois
    effect(() => {
      if (!this.sound.beat()) return;
      untracked(() => this.bump());
    });

    toObservable(this.query)
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap(q => {
          if (q.trim().length < 2) return of(null);
          this.loading.set(true);
          return this.api.search(q.trim()).pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe(results => {
        this.loading.set(false);
        this.groups.set(results ? toGroups(results) : []);
      });
  }

  private bump() {
    const bars = this.soundBars()?.nativeElement;
    if (!bars || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    Array.from(bars.children).forEach((bar, i) => {
      const peak = [0.55, 1, 0.75, 0.4][i];
      (bar as HTMLElement).animate(
        [{ transform: 'scaleY(0.35)' }, { transform: `scaleY(${peak})`, offset: 0.25 }, { transform: 'scaleY(0.35)' }],
        { duration: 320 + i * 60, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    });
  }

  onInput(value: string) {
    this.query.set(value);
    this.open.set(true);
  }

  go(item: ResultLink) {
    if (item.course) this.viewer.open(item.course);
    else this.router.navigate([item.url], { queryParams: item.query });
    this.open.set(false);
    this.query.set('');
    const input = this.searchInput()?.nativeElement;
    if (input) input.value = '';
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      this.searchInput()?.nativeElement.focus();
    } else if (e.key === 'Escape') {
      this.open.set(false);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent) {
    if (!this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }
}

function toGroups(r: SearchResults) {
  return [
    {
      title: 'Cours',
      items: r.documents.map(d => ({ label: d.title, meta: d.subject, url: '/documents', query: { q: d.title } })),
    },
    {
      title: 'Passages de cours',
      items: r.passages.map(p => ({ label: p.text.slice(0, 90) + (p.text.length > 90 ? '…' : ''), meta: `${p.documentName}, p. ${p.page}`, course: { documentId: p.documentId, page: p.page, text: p.text } })),
    },
    {
      title: 'Conversations',
      items: r.conversations.map(c => ({ label: c.title, meta: 'Assistant', url: '/assistant', query: { c: c.id } })),
    },
    {
      title: 'Flashcards',
      items: r.flashcards.map(f => ({ label: f.front, meta: f.subject, url: '/study', query: { tab: 'flashcards' } })),
    },
  ].filter(g => g.items.length);
}
