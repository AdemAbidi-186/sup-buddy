import { Component, computed, inject, input } from '@angular/core';
import { CourseViewerService } from '../../../core/services/course-viewer';

/* « cours.pdf, p. 7 » : ouvre le cours à cette page. Simple texte si le cours a été supprimé */
@Component({
  selector: 'app-source-link',
  standalone: true,
  template: `
    @if (documentId(); as id) {
      <button type="button" data-sound="open" title="Voir cette page du cours" (click)="viewer.open({ documentId: id, page: page(), text: passage() })">
        {{ label() }}
      </button>
    } @else {
      <span>{{ label() }}</span>
    }
  `,
  styles: [`
    button {
      padding: 0;
      border: 0;
      background: none;
      font-weight: inherit;
      color: var(--pen);
      text-align: left;
      text-decoration: underline;
      text-decoration-thickness: 1px;
      text-underline-offset: 3px;
      overflow-wrap: anywhere;
      cursor: pointer;
      &:hover { color: var(--pen-deep); text-decoration-thickness: 2px; }
    }
  `],
})
export class SourceLink {
  viewer = inject(CourseViewerService);

  documentId = input<string>();
  /* Absent : seul le numéro de page est affiché */
  name = input('');
  page = input.required<number>();
  passage = input<string>();

  label = computed(() => `${this.name() ? `${this.name()}, ` : ''}p. ${this.page()}`);
}
