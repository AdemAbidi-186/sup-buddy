import { Component, inject, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  heroChartBarSquare,
  heroCpuChip,
  heroFolderOpen,
  heroAcademicCap,
  heroArrowTrendingUp,
  heroShieldCheck,
  heroArrowRightOnRectangle,
  heroClock,
  heroXMark
} from '@ng-icons/heroicons/outline';
import { AuthService } from '../../../core/services/auth';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, NgIconComponent],
  providers: [
    provideIcons({
      heroChartBarSquare,
      heroCpuChip,
      heroFolderOpen,
      heroAcademicCap,
      heroArrowTrendingUp,
      heroShieldCheck,
      heroArrowRightOnRectangle,
      heroClock,
      heroXMark
    })
  ],
  template: `
    <aside class="app-sidebar">
      <button type="button" class="close-btn" data-sound="close" (click)="close.emit()" aria-label="Fermer le menu">
        <ng-icon name="heroXMark" />
      </button>

      <a routerLink="/" class="brand">
        <span class="logo-mark" aria-hidden="true">S</span>
        <span class="logo-text">Sup'Buddy</span>
      </a>

      <nav class="nav-menu" aria-label="Navigation principale">
        <span class="menu-label">Réviser</span>

        <a routerLink="/dashboard" routerLinkActive="active" data-sound="swipe">
          <ng-icon name="heroChartBarSquare" class="icon"></ng-icon>
          <span class="label">Tableau de bord</span>
        </a>

        <a routerLink="/assistant" routerLinkActive="active" data-sound="swipe">
          <ng-icon name="heroCpuChip" class="icon"></ng-icon>
          <span class="label">Poser une question</span>
        </a>

        <a routerLink="/documents" routerLinkActive="active" data-sound="swipe">
          <ng-icon name="heroFolderOpen" class="icon"></ng-icon>
          <span class="label">Mes cours</span>
        </a>

        <a routerLink="/study" routerLinkActive="active" data-sound="swipe">
          <ng-icon name="heroAcademicCap" class="icon"></ng-icon>
          <span class="label">Quiz et flashcards</span>
        </a>

        <a routerLink="/analytics" routerLinkActive="active" data-sound="swipe">
          <ng-icon name="heroArrowTrendingUp" class="icon"></ng-icon>
          <span class="label">Progression</span>
        </a>

        <a routerLink="/history" routerLinkActive="active" data-sound="swipe">
          <ng-icon name="heroClock" class="icon"></ng-icon>
          <span class="label">Historique</span>
        </a>

        @if (authService.isAdmin()) {
          <span class="menu-label admin-section">Gérer</span>
          <a routerLink="/admin" routerLinkActive="active" data-sound="swipe">
            <ng-icon name="heroShieldCheck" class="icon"></ng-icon>
            <span class="label">Administration</span>
          </a>
        }
      </nav>

      <div class="sidebar-footer">
        <a class="user-card" routerLink="/profile" routerLinkActive="current" data-sound="swipe" title="Mon profil">
          <div class="avatar-circle">
            {{ authService.currentUser()?.fullName?.charAt(0) || 'U' }}
          </div>
          <div class="user-details">
            <span class="name">{{ authService.currentUser()?.fullName }}</span>
            <span class="email">{{ authService.currentUser()?.email }}</span>
          </div>
        </a>
        <button class="logout-btn" (click)="authService.logout()" title="Se déconnecter" aria-label="Se déconnecter">
          <ng-icon name="heroArrowRightOnRectangle"></ng-icon>
        </button>
      </div>
    </aside>
  `,
  styles: [`
    :host { display: block; }

    .app-sidebar {
      height: 100%;
      background: #1d2b5e;
      color: #e8ecf8;
      display: flex;
      flex-direction: column;
      padding: 1.5rem 0.9rem 1.1rem;

      .brand {
        display: flex;
        align-items: center;
        gap: 0.65rem;
        padding: 0 0.5rem 1.75rem;
        text-decoration: none;
        color: inherit;

        .logo-mark {
          width: 34px;
          height: 34px;
          display: grid;
          place-items: center;
          border-radius: var(--radius-md);
          background: var(--highlight);
          color: #1d2b5e;
          font-family: var(--font-display);
          font-size: 1.25rem;
          transform: rotate(-4deg);
        }

        .logo-text { font-family: var(--font-display); font-size: 1.35rem; }
      }

      .nav-menu {
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
        flex: 1;

        .menu-label {
          font-size: 0.8rem;
          color: #8e9ac4;
          padding: 0.5rem 0.75rem 0.4rem;

          &.admin-section { margin-top: 1.25rem; }
        }

        a {
          position: relative;
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.62rem 0.75rem;
          color: #c3cbe6;
          text-decoration: none;
          font-size: 0.95rem;
          border-radius: var(--radius-sm);
          isolation: isolate;
          transition: color var(--transition-fast);

          .icon { font-size: 1.2rem; display: flex; }

          /* Coup de surligneur qui balaie l'élément actif */
          &::before {
            content: '';
            position: absolute;
            inset: 3px 0;
            z-index: -1;
            background: var(--highlight);
            border-radius: 3px 8px 4px 9px;
            transform: scaleX(0) skewX(-8deg);
            transform-origin: left center;
            transition: transform 0.38s var(--ease-ink);
          }

          &:hover { color: #ffffff; }

          &.active {
            color: #1d2b5e;
            font-weight: 700;
            &::before { transform: scaleX(1) skewX(-8deg); }
          }
        }
      }

      .sidebar-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        padding: 1rem 0.35rem 0;
        border-top: 1px dashed rgba(232, 236, 248, 0.2);

        .user-card {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          min-width: 0;
          flex: 1;
          padding: 0.35rem;
          border-radius: var(--radius-sm);
          color: inherit;
          text-decoration: none;
          transition: background-color var(--transition-fast);

          &:hover, &.current { background: rgba(232, 236, 248, 0.12); }

          .avatar-circle {
            width: 34px;
            height: 34px;
            border-radius: 50%;
            background: #e8ecf8;
            color: #1d2b5e;
            display: grid;
            place-items: center;
            font-family: var(--font-display);
            flex-shrink: 0;
          }

          .user-details {
            display: flex;
            flex-direction: column;
            min-width: 0;

            .name, .email { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .name { font-size: 0.85rem; font-weight: 700; }
            .email { font-size: 0.75rem; color: #8e9ac4; }
          }
        }

        .logout-btn {
          background: transparent;
          border: 1px solid rgba(232, 236, 248, 0.2);
          border-radius: var(--radius-sm);
          padding: 0.45rem;
          cursor: pointer;
          color: #c3cbe6;
          display: flex;
          font-size: 1.1rem;
          transition: color var(--transition-fast), border-color var(--transition-fast);

          &:hover { color: #ff9a94; border-color: #ff9a94; }
        }
      }
    }

    .close-btn {
      display: none;
      position: absolute;
      top: 1.2rem;
      right: 0.8rem;
      padding: 0.35rem;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: #c3cbe6;
      font-size: 1.3rem;
      cursor: pointer;
      &:hover { color: #fff; }
    }

    /* Mode sombre : la barre prend le bord du tableau noir au lieu du bleu encre */
    :host-context([data-theme="dark"]) .app-sidebar {
      background: #17211d;
      border-right: 1px solid var(--grid);
    }

    /* En tiroir (tablette et mobile), un bouton permet de le refermer */
    @media (max-width: 960px) {
      .app-sidebar { position: relative; overflow-y: auto; }
      .close-btn { display: flex; }
    }
  `]
})
export class Sidebar {
  authService = inject(AuthService);
  close = output<void>();
}