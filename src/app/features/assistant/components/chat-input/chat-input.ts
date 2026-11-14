import { Component, EventEmitter, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-chat-input',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="input-container">
      <input 
        type="text" 
        [(ngModel)]="prompt" 
        (keyup.enter)="send()" 
        placeholder="Posez une question sur vos cours..." 
      />
      <button (click)="send()">Envoyer</button>
    </div>
  `,
  styles: [`
    .input-container {
      display: flex;
      gap: 0.5rem;
      padding: 1rem;
      background: var(--surface-card);
      border-top: 1px solid var(--border-subtle);
      
      input {
        flex: 1;
        padding: 0.75rem 1rem;
        border: 1px solid var(--border-strong);
        border-radius: 0.5rem;
        outline: none;
      }

      button {
        padding: 0.75rem 1.5rem;
        background: var(--primary);
        color: white;
        border: none;
        border-radius: 0.5rem;
        cursor: pointer;
        font-weight: 600;
      }
    }
  `]
})
export class ChatInput {
  prompt = '';
  @Output() onSubmit = new EventEmitter<string>();

  send() {
    if (this.prompt.trim()) {
      this.onSubmit.emit(this.prompt);
      this.prompt = '';
    }
  }
}