import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  template: `
    <div class="empty-state-container">
      <div class="icon">{{ icon }}</div>
      <h3>{{ title }}</h3>
      <p>{{ description }}</p>
      @if (actionLabel) {
        <button (click)="action.emit()">{{ actionLabel }}</button>
      }
    </div>
  `,
  styles: [`
    .empty-state-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 3rem 1.5rem;
      text-align: center;
      background: white;
      border-radius: 0.75rem;
      border: 2px dashed #cbd5e1;
      margin: 1rem 0;

      .icon { font-size: 2.5rem; margin-bottom: 0.75rem; }
      h3 { margin: 0 0 0.5rem 0; font-size: 1.1rem; color: #0f172a; }
      p { margin: 0 0 1.25rem 0; font-size: 0.9rem; color: #64748b; max-width: 400px; }

      button {
        background: #4f46e5;
        color: white;
        border: none;
        padding: 0.6rem 1.25rem;
        border-radius: 0.5rem;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.2s;

        &:hover { background: #4338ca; }
      }
    }
  `]
})
export class EmptyState {
  @Input() icon = '📁';
  @Input() title = 'Aucune donnée disponible';
  @Input() description = 'Il n\'y a aucun élément à afficher pour le moment.';
  @Input() actionLabel?: string;
  @Output() action = new EventEmitter<void>();
}