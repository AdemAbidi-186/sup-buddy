import { Component, ElementRef, HostListener, inject, output, signal, viewChild } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroBars3, heroFire, heroMagnifyingGlass } from '@ng-icons/heroicons/outline';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { SearchResults } from '../../../core/models/api.models';
import { AuthService } from '../../../core/services/auth';
import { PublicApiService } from '../../../core/services/public-api';

interface ResultLink {
  label: string;
  meta: string;
  url: string;
  query?: Record<string, string>;
}

@Component({
  selector: 'app-navbar-public',
  standalone: true,
  imports: [NgIconComponent],
  providers: [provideIcons({ heroBars3, heroFire, heroMagnifyingGlass })],
  templateUrl: './navbar-public.html',
  styleUrl: './navbar-public.scss',
})
export class NavbarPublic {
  authService = inject(AuthService);
  private api = inject(PublicApiService);
  private router = inject(Router);
  private host = inject(ElementRef<HTMLElement>);

  toggleMenu = output<void>();
  searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  query = signal('');
  open = signal(false);
  loading = signal(false);
  groups = signal<Array<{ title: string; items: ResultLink[] }>>([]);

  constructor() {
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

  onInput(value: string) {
    this.query.set(value);
    this.open.set(true);
  }

  go(item: ResultLink) {
    this.router.navigate([item.url], { queryParams: item.query });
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
      items: r.passages.map(p => ({ label: p.text.slice(0, 90) + (p.text.length > 90 ? '…' : ''), meta: `${p.documentName}, p. ${p.page}`, url: '/documents', query: { q: p.documentName } })),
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
