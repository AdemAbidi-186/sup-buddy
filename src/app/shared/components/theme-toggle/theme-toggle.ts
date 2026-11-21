import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroMoon, heroSun } from '@ng-icons/heroicons/outline';
import { ThemeService } from '../../../core/services/theme';

/* Bascule jour/nuit réutilisée par l'en-tête public et la barre de l'espace étudiant */
@Component({
  selector: 'app-theme-toggle',
  standalone: true,
  imports: [NgIconComponent],
  providers: [provideIcons({ heroMoon, heroSun })],
  template: `
    <button
      type="button"
      class="theme-toggle"
      (click)="theme.toggle()"
      [attr.aria-label]="label()"
      [title]="label()">
      <!-- L'icône montre le mode vers lequel on bascule -->
      @if (theme.isDark()) {
        <ng-icon name="heroSun" class="icon" />
      } @else {
        <ng-icon name="heroMoon" class="icon" />
      }
    </button>
  `,
  styles: [`
    :host { display: inline-flex; }

    .theme-toggle {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      padding: 0;
      border: 1px solid var(--grid);
      border-radius: var(--radius-full);
      background: var(--sheet);
      color: var(--ink-soft);
      cursor: pointer;
      transition: border-color var(--transition-fast), color var(--transition-fast), background-color var(--transition-fast);

      &:hover { border-color: var(--ink-faint); color: var(--ink); background: var(--highlight-soft); }
      &:active { transform: translateY(1px); }
    }

    /* Petit quart de tour à chaque changement d'icône */
    .icon {
      display: flex;
      font-size: 1.1rem;
      animation: turn 0.35s var(--ease-out);
    }

    @keyframes turn {
      from { opacity: 0; transform: rotate(-90deg) scale(0.6); }
    }
  `],
})
export class ThemeToggle {
  theme = inject(ThemeService);

  label() {
    return this.theme.isDark() ? 'Passer en mode jour' : 'Passer en mode sombre';
  }
}
