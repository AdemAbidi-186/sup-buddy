import { Injectable, signal } from '@angular/core';

export interface CoursePageTarget {
  documentId: string;
  page: number;
  /* Passage à surligner dans la page */
  text?: string;
}

/* Ouvre un cours à la page citée, par-dessus l'écran courant : un quiz en cours n'est pas perdu */
@Injectable({ providedIn: 'root' })
export class CourseViewerService {
  readonly target = signal<CoursePageTarget | null>(null);

  open(target: CoursePageTarget) {
    this.target.set(target);
  }

  close() {
    this.target.set(null);
  }
}
