import { Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { ChatService } from '../../../../core/services/chat';

/** Image d'une conversation : aperçu local (data:…) ou fichier enregistré, chargé avec le jeton. */
@Component({
  selector: 'app-chat-image',
  standalone: true,
  template: `
    @if (src(); as s) {
      <a [href]="s" target="_blank" rel="noopener"><img [src]="s" [alt]="alt()" loading="lazy" /></a>
    } @else if (failed()) {
      <span class="missing">Image indisponible</span>
    } @else {
      <span class="loading" aria-hidden="true"></span>
    }
  `,
  styles: [`
    :host { display: block; margin: 0.5rem 0; }
    img { display: block; max-width: min(100%, 22rem); max-height: 18rem; border-radius: var(--radius-md); border: 1px solid var(--line); background: #fff; }
    .loading { display: block; width: 10rem; height: 6rem; border-radius: var(--radius-md); background: var(--surface-sunken); }
    .missing { font-size: 0.85rem; color: var(--ink-soft); }
  `],
})
export class ChatImage implements OnInit {
  private chat = inject(ChatService);
  private destroyRef = inject(DestroyRef);

  conversationId = input<string>();
  name = input.required<string>();
  alt = input('Image jointe');

  src = signal<string | null>(null);
  failed = signal(false);

  ngOnInit() {
    const name = this.name();
    const conversation = this.conversationId();
    if (name.startsWith('data:')) {
      this.src.set(name);
      return;
    }
    if (!conversation) {
      this.failed.set(true);
      return;
    }
    const sub = this.chat.image(conversation, name).subscribe({
      next: url => {
        this.src.set(url);
        this.destroyRef.onDestroy(() => URL.revokeObjectURL(url));
      },
      error: () => this.failed.set(true),
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }
}
