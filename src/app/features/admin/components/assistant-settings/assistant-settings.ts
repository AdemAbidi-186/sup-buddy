import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { apiErrorMessage } from '../../../../core/api';
import { AssistantSettings as Settings, AssistantSettingsView } from '../../../../core/models/api.models';
import { AdminService } from '../../../../core/services/admin';
import { ToastService } from '../../../../core/services/toast';

/** Réglages de l'assistant, comme la fenêtre Settings d'ASK ; valables pour tous les comptes. */
@Component({
  selector: 'app-assistant-settings',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './assistant-settings.html',
  styleUrl: './assistant-settings.scss',
})
export class AssistantSettings implements OnInit {
  private admin = inject(AdminService);
  private toast = inject(ToastService);

  view = signal<AssistantSettingsView | null>(null);
  /* Copie modifiée par le formulaire, enregistrée d'un coup */
  draft = signal<Settings | null>(null);
  saving = signal(false);

  ngOnInit() {
    this.admin.assistantSettings().subscribe(v => this.show(v));
  }

  private show(view: AssistantSettingsView) {
    this.view.set(view);
    this.draft.set({ ...view.settings });
  }

  set<K extends keyof Settings>(key: K, value: Settings[K]) {
    this.draft.update(d => (d ? { ...d, [key]: value } : d));
  }

  /* Les modèles installés, plus celui choisi s'il a été désinstallé depuis */
  models(): string[] {
    const chosen = this.draft()?.localModel;
    const installed = this.view()?.localModels ?? [];
    return chosen && !installed.includes(chosen) ? [chosen, ...installed] : installed;
  }

  save() {
    const draft = this.draft();
    if (!draft) return;
    this.saving.set(true);
    this.admin.saveAssistantSettings({ ...draft, pythonTimeout: Math.round(Number(draft.pythonTimeout)) }).subscribe({
      next: v => {
        this.show(v);
        this.saving.set(false);
        this.toast.success("Réglages de l'assistant enregistrés : ils s'appliquent dès la prochaine question.");
      },
      error: err => {
        this.saving.set(false);
        this.toast.error(apiErrorMessage(err, "Les réglages n'ont pas pu être enregistrés."));
      },
    });
  }

  reset() {
    const defaults = this.view()?.defaults;
    if (defaults) this.draft.set({ ...defaults });
  }
}
