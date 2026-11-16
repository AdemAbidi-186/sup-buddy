import { Injectable, inject, signal } from '@angular/core';
import { UiSoundService } from './ui-sound';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

/* Notifications éphémères affichées en bas de l'écran (composant Toaster) */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private sound = inject(UiSoundService);
  private nextId = 1;

  success(text: string) {
    this.push('success', text);
  }

  error(text: string) {
    this.push('error', text);
  }

  info(text: string) {
    this.push('info', text);
  }

  dismiss(id: number) {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }

  private push(kind: Toast['kind'], text: string) {
    this.sound.play(kind);
    const id = this.nextId++;
    this.toasts.update(list => [...list.slice(-3), { id, kind, text }]);
    setTimeout(() => this.dismiss(id), kind === 'error' ? 6000 : 4000);
  }
}
