import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorMessage } from '../../../../core/api';
import { AiSettings as Settings } from '../../../../core/models/api.models';
import { AdminService } from '../../../../core/services/admin';
import { ToastService } from '../../../../core/services/toast';

const LOCAL = 'local';

/** Choix de l'IA : modèle local (Ollama), ou fournisseur en ligne avec une clé API. */
@Component({
  selector: 'app-ai-settings',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './ai-settings.html',
  styleUrl: './ai-settings.scss',
})
export class AiSettings implements OnInit {
  private admin = inject(AdminService);
  private toast = inject(ToastService);

  /* Les indicateurs de la page dépendent de ce choix */
  changed = output<void>();

  settings = signal<Settings | null>(null);
  provider = signal(LOCAL);
  apiKey = signal('');
  model = signal('');
  models = signal<string[]>([]);
  busy = signal<'' | 'models' | 'save'>('');
  error = signal('');

  chosen = computed(() => this.settings()?.providers.find(p => p.id === this.provider()));
  /* La clé enregistrée sert encore tant qu'on garde le même fournisseur */
  savedKey = computed(() => (this.settings()?.provider === this.provider() ? this.settings()!.keyHint : ''));
  hasKey = computed(() => !!this.apiKey().trim() || !!this.savedKey());

  ngOnInit() {
    this.admin.aiSettings().subscribe(s => this.show(s));
  }

  private show(settings: Settings) {
    this.settings.set(settings);
    this.provider.set(settings.provider);
    this.model.set(settings.model);
    this.apiKey.set('');
    this.models.set([]);
    this.error.set('');
  }

  selectProvider(id: string) {
    this.provider.set(id);
    this.apiKey.set('');
    this.models.set([]);
    this.error.set('');
    this.model.set(id === this.settings()?.provider ? this.settings()!.model : '');
  }

  loadModels() {
    this.busy.set('models');
    this.error.set('');
    this.admin.aiModels(this.provider(), this.apiKey().trim()).subscribe({
      next: ({ models }) => {
        this.models.set(models);
        this.busy.set('');
      },
      error: err => this.fail(err),
    });
  }

  save() {
    if (this.provider() === LOCAL) {
      this.busy.set('save');
      this.admin.useLocalAi().subscribe({ next: s => this.saved(s, s.localUp ? 'Modèle local utilisé. La clé API est effacée.' : 'Clé API effacée. Lancez Ollama pour obtenir des réponses rédigées.'), error: err => this.fail(err) });
      return;
    }
    if (!this.hasKey() || !this.model().trim()) {
      this.error.set('Saisissez la clé API et le nom du modèle.');
      return;
    }
    this.busy.set('save');
    this.error.set('');
    this.admin.saveAiSettings(this.provider(), this.apiKey().trim(), this.model().trim()).subscribe({
      next: s => this.saved(s, `${this.chosen()?.name} répond : il rédige maintenant les réponses.`),
      error: err => this.fail(err),
    });
  }

  private saved(settings: Settings, message: string) {
    this.busy.set('');
    this.show(settings);
    this.toast.success(message);
    this.changed.emit();
  }

  private fail(err: unknown) {
    this.busy.set('');
    this.error.set(apiErrorMessage(err));
  }
}
