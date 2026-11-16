import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroCheckCircle, heroExclamationTriangle, heroInformationCircle, heroXMark } from '@ng-icons/heroicons/outline';
import { ToastService } from '../../../core/services/toast';

const ICONS = { success: 'heroCheckCircle', error: 'heroExclamationTriangle', info: 'heroInformationCircle' };

@Component({
  selector: 'app-toaster',
  standalone: true,
  imports: [NgIconComponent],
  providers: [provideIcons({ heroCheckCircle, heroExclamationTriangle, heroInformationCircle, heroXMark })],
  template: `
    <div class="toaster" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast" [class]="t.kind" [attr.role]="t.kind === 'error' ? 'alert' : 'status'">
          <ng-icon [name]="icons[t.kind]" class="icon" />
          <p>{{ t.text }}</p>
          <span class="timer" [style.animation-duration.ms]="t.kind === 'error' ? 6000 : 4000" aria-hidden="true"></span>
          <button type="button" (click)="toast.dismiss(t.id)" aria-label="Fermer la notification">
            <ng-icon name="heroXMark" />
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    .toaster {
      position: fixed;
      right: 1rem;
      bottom: 1rem;
      z-index: 1000;
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
      width: min(380px, calc(100vw - 2rem));
    }

    .toast {
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: flex-start;
      gap: 0.65rem;
      padding: 0.8rem 0.8rem 0.8rem 1rem;
      background: var(--sheet);
      color: var(--ink);
      border: 1.5px solid var(--ink);
      border-left-width: 5px;
      border-radius: var(--radius-md);
      box-shadow: 4px 4px 0 var(--ink);
      animation: toast-in 0.35s var(--ease-out);

      &.success { border-left-color: var(--success); }
      &.error { border-left-color: var(--danger); }
      &.info { border-left-color: var(--pen); }

      .icon { display: flex; font-size: 1.2rem; flex-shrink: 0; margin-top: 0.05rem; }

      /* jauge qui se vide jusqu'à la fermeture automatique */
      .timer {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 3px;
        background: currentColor;
        opacity: 0.18;
        transform-origin: left;
        animation: toast-timer linear forwards;
      }
      &.success .timer { background: var(--success); opacity: 0.5; }
      &.error .timer { background: var(--danger); opacity: 0.5; }
      &.info .timer { background: var(--pen); opacity: 0.5; }
      &.success .icon { color: var(--success); }
      &.error .icon { color: var(--danger); }
      &.info .icon { color: var(--pen); }

      p { flex: 1; margin: 0; font-size: 0.92rem; line-height: 1.45; }

      button {
        display: flex;
        padding: 0.2rem;
        border: 0;
        background: none;
        color: var(--ink-faint);
        cursor: pointer;
        border-radius: var(--radius-sm);
        &:hover { color: var(--ink); }
      }
    }

    @keyframes toast-timer {
      to { transform: scaleX(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .toast .timer { display: none; }
    }

    @keyframes toast-in {
      from { opacity: 0; transform: translateY(12px); }
    }
  `],
})
export class Toaster {
  toast = inject(ToastService);
  icons = ICONS;
}
