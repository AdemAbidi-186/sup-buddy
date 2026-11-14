import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Sidebar } from './shared/components/sidebar/sidebar';
import { NavbarPublic } from './shared/components/navbar-public/navbar-public';

/* Pages affichées sans la barre latérale ni la barre de recherche */
const PUBLIC_ROUTES = ['/', '/login'];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, Sidebar, NavbarPublic],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  title = 'supbuddy-frontend';

  private router = inject(Router);

  isPublicPage = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(e => PUBLIC_ROUTES.includes(e.urlAfterRedirects.split(/[?#]/)[0]))
    ),
    { initialValue: true }
  );
}
