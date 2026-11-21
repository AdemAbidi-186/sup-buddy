import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  DestroyRef,
  Injectable,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';

const STORAGE_KEY = 'supbuddy.theme';

export type ThemeMode = 'light' | 'dark' | 'system';

/* Le script d'index.html a déjà posé l'attribut ; on relit la même source de vérité */
function readStoredMode(): ThemeMode | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : null;
  } catch {
    // Node expose parfois localStorage sans stockage utilisable : on ignore
    return null;
  }
}

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /* Suit le réglage de l'OS quand le mode choisi est « system » */
  private readonly systemDark = signal(systemPrefersDark());

  /* Sans choix enregistré, on suit l'OS (et on continue de le suivre s'il change) */
  readonly mode = signal<ThemeMode>(readStoredMode() ?? 'system');

  readonly isDark = computed(() => {
    const mode = this.mode();
    return mode === 'system' ? this.systemDark() : mode === 'dark';
  });

  constructor() {
    // Applique le thème au <html> et garde la préférence ; sans effet côté serveur
    effect(() => {
      const dark = this.isDark();
      if (!this.isBrowser) return;

      this.document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';

      const meta = this.document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.content = dark ? '#1f2b27' : '#fbfcfe';

      const mode = this.mode();
      try {
        localStorage.setItem(STORAGE_KEY, mode);
      } catch {
        // Navigation privée : le thème reste appliqué pour la session
      }
    });

    if (this.isBrowser) {
      const query = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = (event: MediaQueryListEvent) => this.systemDark.set(event.matches);
      query.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => query.removeEventListener('change', onChange));
    }
  }

  toggle(): void {
    this.mode.set(this.isDark() ? 'light' : 'dark');
  }

  setMode(mode: ThemeMode): void {
    this.mode.set(mode);
  }
}
