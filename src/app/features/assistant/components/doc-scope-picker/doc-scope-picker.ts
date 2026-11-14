import { Component, inject } from '@angular/core';
import { DocumentService } from '../../../../core/services/document';
import { ChatService } from '../../../../core/services/chat';

@Component({
  selector: 'app-doc-scope-picker',
  standalone: true,
  template: `
    <div class="scope-picker">
      <span class="label">🎯 Périmètre RAG :</span>
      <select [value]="chatService.activeScope()" (change)="onScopeChange($event)">
        <option value="all">🌐 Tous les documents (Base globale)</option>
        @for (doc of docService.documents(); track doc.id) {
          <option [value]="doc.id">📄 {{ doc.title }} ({{ doc.subject }})</option>
        }
      </select>
    </div>
  `,
  styles: [`
    .scope-picker {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1.25rem;
      background: var(--bg-main);
      border-bottom: 1px solid var(--border-subtle);

      .label { font-size: 0.85rem; font-weight: 600; color: var(--text-muted); }

      select {
        padding: 0.4rem 0.75rem;
        border-radius: 0.375rem;
        border: 1px solid var(--border-strong);
        background: var(--surface-card);
        font-size: 0.85rem;
        outline: none;
        cursor: pointer;

        &:focus { border-color: var(--primary); }
      }
    }
  `]
})
export class DocScopePicker {
  docService = inject(DocumentService);
  chatService = inject(ChatService);

  onScopeChange(event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    this.chatService.activeScope.set(val);
  }
}