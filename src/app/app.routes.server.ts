import { RenderMode, ServerRoute } from '@angular/ssr';

/*
 * Les pages publiques sont pré-rendues. L'espace étudiant dépend du jeton stocké
 * dans le navigateur : il est rendu côté client uniquement.
 */
export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Prerender },
  { path: 'contact', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Client },
];
