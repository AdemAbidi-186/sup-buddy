import { Component, ElementRef, afterRenderEffect, input, model, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, SubjectChoice } from '../../../../core/models/api.models';

/* Valeur de l'option « Nouvelle matière… » : aucune matière ne peut porter ce nom */
export const NEW_SUBJECT = '\u0000new';

/** Choix d'une matière existante, d'une nouvelle, ou (à l'import) détection automatique. */
@Component({
  selector: 'app-subject-picker',
  standalone: true,
  imports: [FormsModule],
  template: `
    <select class="select" [id]="inputId()" [attr.aria-label]="label() || null" [ngModel]="selected()" (ngModelChange)="select($event)">
      @if (auto()) {
        <option value="">Détecter automatiquement</option>
      } @else {
        <option value="" disabled>Choisir…</option>
      }
      @for (s of subjects(); track s.id) {
        <option [value]="s.name">{{ s.name }}</option>
      }
      <option [value]="newSubject">Nouvelle matière…</option>
    </select>
    @if (choice().newSubject !== undefined) {
      <input
        #name
        class="input"
        maxlength="60"
        placeholder="Ex. Traitement du signal"
        aria-label="Nom de la nouvelle matière"
        [ngModel]="choice().newSubject"
        (ngModelChange)="choice.set({ newSubject: $event })"
      />
    }
  `,
  styles: `:host { display: grid; gap: 0.5rem; }`,
})
export class SubjectPicker {
  readonly newSubject = NEW_SUBJECT;
  subjects = input.required<Subject[]>();
  choice = model.required<SubjectChoice>();
  auto = input(false);
  inputId = input('');
  label = input('');
  private name = viewChild<ElementRef<HTMLInputElement>>('name');

  constructor() {
    /* Le champ qui vient d'apparaître attend le nom */
    afterRenderEffect(() => this.name()?.nativeElement.focus());
  }

  selected() {
    return this.choice().newSubject !== undefined ? NEW_SUBJECT : (this.choice().subject ?? '');
  }

  select(value: string) {
    this.choice.set(value === NEW_SUBJECT ? { newSubject: '' } : value ? { subject: value } : {});
  }
}
