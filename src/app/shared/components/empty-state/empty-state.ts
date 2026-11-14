import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  template: `
    <div class="empty">
      <h3>{{ title() }}</h3>
      <p>{{ description() }}</p>
      @if (actionLabel()) {
        <button type="button" class="btn-paper btn-sm" (click)="action.emit()">{{ actionLabel() }}</button>
      }
    </div>
  `,
  styles: [`
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 2.5rem 1.5rem;
      text-align: center;
      background: var(--sheet);
      border: 2px dashed var(--border-strong);
      border-radius: var(--radius-lg);

      h3 { margin: 0 0 0.4rem; font-size: 1.2rem; color: var(--ink); }
      p { margin: 0 0 1.1rem; color: var(--ink-soft); max-width: 42ch; }
    }
  `],
})
export class EmptyState {
  title = input('Rien à afficher');
  description = input('');
  actionLabel = input<string>();
  action = output<void>();
}
