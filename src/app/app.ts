import { Component, afterNextRender, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, tap } from 'rxjs';
import { Sidebar } from './shared/components/sidebar/sidebar';
import { NavbarPublic } from './shared/components/navbar-public/navbar-public';
import { Toaster } from './shared/components/toaster/toaster';
import { CourseViewer } from './shared/components/course-viewer/course-viewer';
import { CourseViewerService } from './core/services/course-viewer';
import { UiSoundService } from './core/services/ui-sound';

/* Pages affichées sans la barre latérale ni la barre de recherche */
const PUBLIC_ROUTES = ['/', '/login', '/register', '/contact'];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, Sidebar, NavbarPublic, Toaster, CourseViewer],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private router = inject(Router);
  private sound = inject(UiSoundService);
  viewer = inject(CourseViewerService);

  /* Menu latéral replié en tiroir sur mobile */
  menuOpen = signal(false);

  isPublicPage = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      tap(() => this.menuOpen.set(false)),
      map(e => PUBLIC_ROUTES.includes(e.urlAfterRedirects.split(/[?#]/)[0])),
    ),
    { initialValue: true },
  );

  constructor() {
    /* Sons de l'interface : seulement dans l'espace connecté */
    effect(() => this.sound.active.set(!this.isPublicPage()));
    afterNextRender(() => this.sound.listen());
  }
}
