import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroBookOpen, heroXMark } from '@ng-icons/heroicons/outline';
import { ChatService } from '../../../../core/services/chat';
import { CourseViewerService } from '../../../../core/services/course-viewer';

/* Panneau latéral affichant le passage de cours cité par une réponse */
@Component({
  selector: 'app-source-drawer',
  standalone: true,
  imports: [NgIconComponent],
  providers: [provideIcons({ heroBookOpen, heroXMark })],
  template: `
    @if (chatService.selectedCitation(); as source) {
      <aside class="drawer" aria-label="Source citée">
        <header>
          <ng-icon name="heroBookOpen" class="icon" />
          <h2>Source citée</h2>
          <button type="button" class="btn-link" (click)="chatService.closeCitationDrawer()" aria-label="Fermer">
            <ng-icon name="heroXMark" />
          </button>
        </header>

        <p class="doc">{{ source.documentName }}</p>
        <span class="pill">Page {{ source.pageNumber }}</span>

        <blockquote>
          <span class="marker">{{ source.highlightedText }}</span>
        </blockquote>

        <p class="note">Passage retrouvé dans vos cours et utilisé pour construire la réponse.</p>
        <button type="button" class="btn-paper btn-sm" data-sound="open" (click)="viewer.open({ documentId: source.documentId, page: source.pageNumber, text: source.highlightedText })">Ouvrir le cours à cette page</button>
      </aside>
    }
  `,
  styles: [`
    .drawer {
      width: 320px;
      flex-shrink: 0;
      align-self: flex-start;
      padding: 1.25rem;
      background: var(--sheet);
      border: 1.5px solid var(--ink);
      border-radius: var(--radius-md);
      box-shadow: 5px 5px 0 var(--ink);
      animation: slide 0.3s var(--ease-out);
    }

    header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-bottom: 1rem;

      .icon { display: flex; font-size: 1.2rem; color: var(--pen); }
      h2 { flex: 1; margin: 0; font-size: 1.15rem; color: var(--ink); }
    }

    .doc { margin: 0 0 0.4rem; font-weight: 700; color: var(--ink); word-break: break-word; }

    blockquote {
      margin: 1rem 0;
      padding: 0.25rem 0 0.25rem 0.9rem;
      border-left: 3px solid var(--margin);
      line-height: 1.7;
    }

    .note { margin: 0 0 1rem; font-size: 0.82rem; color: var(--ink-soft); }

    @keyframes slide { from { opacity: 0; transform: translateX(20px); } }

    /* Sur petit écran, le panneau passe par-dessus la conversation */
    @media (max-width: 1100px) {
      .drawer {
        position: fixed;
        right: 1rem;
        bottom: 1rem;
        z-index: 130;
        width: min(360px, calc(100vw - 2rem));
        max-height: 70vh;
        overflow-y: auto;
      }
    }
  `],
})
export class SourceDrawer {
  chatService = inject(ChatService);
  viewer = inject(CourseViewerService);
}
