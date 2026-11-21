import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../../core/services/auth';
import { ThemeToggle } from '../theme-toggle/theme-toggle';

/* Gabarit des pages publiques : en-tête, contenu projeté, pied de page */
@Component({
  selector: 'app-public-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, ThemeToggle],
  template: `
    <div class="shell grid-paper">
      <header class="nav">
        <a routerLink="/" class="brand">
          <span class="logo-mark" aria-hidden="true">S</span>
          <span class="brand-name">Sup'Buddy</span>
        </a>
        <nav class="links" aria-label="Navigation du site">
          <a routerLink="/" fragment="methode" class="text-link hide-sm">Comment ça marche</a>
          <a routerLink="/contact" routerLinkActive="current" class="text-link">Contact</a>
          @if (auth.isLoggedIn()) {
            <a routerLink="/dashboard" class="btn-ink">Mon espace</a>
          } @else {
            <a routerLink="/login" class="btn-paper hide-sm">Se connecter</a>
            <a routerLink="/register" class="btn-ink">Créer un compte</a>
          }
          <app-theme-toggle />
        </nav>
      </header>

      <main>
        <ng-content />
      </main>

      <footer class="footer">
        <span>Sup'Buddy — projet web, SUP'COM 2025/2026</span>
        <nav aria-label="Pied de page">
          <a routerLink="/contact">Nous écrire</a>
          <a routerLink="/login">Ouvrir mon espace</a>
        </nav>
      </footer>
    </div>
  `,
  styles: [`
    :host { display: block; }

    .shell {
      position: relative;
      min-height: 100vh;
      padding: 0 clamp(1rem, 5vw, 4.5rem);
      overflow-x: hidden;

      /* Marge rouge du cahier */
      &::before {
        content: '';
        position: absolute;
        inset: 0 auto 0 clamp(0.5rem, 3vw, 2.75rem);
        width: 1.5px;
        background: var(--margin);
        opacity: 0.6;
      }
    }

    .nav, .footer { max-width: 1180px; margin: 0 auto; }

    .nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 1.25rem 0;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      font-family: var(--font-display);
      font-size: 1.35rem;
      color: var(--ink);
      text-decoration: none;
    }

    .logo-mark {
      width: 34px;
      height: 34px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-md);
      background: var(--highlight);
      color: #1d2b5e;
      transform: rotate(-4deg);
    }

    .links {
      display: flex;
      align-items: center;
      gap: 1.25rem;

      .text-link { color: var(--ink-soft); text-decoration: none; font-weight: 700; font-size: 0.95rem; }
      .text-link:hover, .text-link.current { color: var(--pen); }
      .btn-ink, .btn-paper { padding: 0.55rem 1rem; white-space: nowrap; }
    }

    .footer {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem;
      padding: 1.5rem 0 2rem;
      border-top: 1px solid var(--grid);
      font-size: 0.88rem;
      color: var(--ink-faint);

      nav { display: flex; gap: 1.25rem; }
      a { color: var(--pen); font-weight: 700; }
    }

    @media (max-width: 720px) {
      .links { gap: 0.75rem; }
      .hide-sm { display: none; }
    }

    /* Sur téléphone, le logo seul laisse la place à la bascule jour/nuit */
    @media (max-width: 480px) {
      .brand-name { display: none; }
    }
  `],
})
export class PublicShell {
  auth = inject(AuthService);
}
