import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroBookOpen, heroXMark, heroSparkles } from '@ng-icons/heroicons/outline';
import { ChatService } from '../../../../core/services/chat';

@Component({
  selector: 'app-source-drawer',
  standalone: true,
  imports: [NgIconComponent],
  providers: [
    provideIcons({ heroBookOpen, heroXMark, heroSparkles })
  ],
  template: `
    @if (chatService.selectedCitation(); as source) {
      <div class="drawer glass-drawer">
        <div class="drawer-header">
          <div class="title-with-icon">
            <ng-icon name="heroBookOpen" class="header-icon"></ng-icon>
            <h4>Source Indexée (RAG)</h4>
          </div>
          <button class="close-btn" (click)="chatService.closeCitationDrawer()">
            <ng-icon name="heroXMark"></ng-icon>
          </button>
        </div>

        <div class="drawer-content">
          <div class="meta-tag">
            <span class="doc-name">{{ source.documentName }}</span>
            <span class="page-pill">Page {{ source.pageNumber }}</span>
          </div>

          <div class="highlight-box">
            <p>"{{ source.highlightedText }}"</p>
          </div>

          <div class="vector-info">
            <ng-icon name="heroSparkles" class="sparkle-icon"></ng-icon>
            <p>Extrait vectorisé avec succès et utilisé pour contextualiser la réponse générée.</p>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .glass-drawer {
      width: 320px;
      background: var(--glass-bg);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border-left: 1px solid var(--border-subtle);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-lg);
      display: flex;
      flex-direction: column;
      animation: slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1);

      .drawer-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 1.25rem;
        border-bottom: 1px solid var(--border-subtle);

        .title-with-icon {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          color: var(--primary);
          .header-icon { font-size: 1.1rem; }
          h4 { margin: 0; font-size: 0.95rem; font-weight: 700; color: var(--text-main); }
        }

        .close-btn { 
          background: var(--bg-main); 
          border: 1px solid var(--border-subtle); 
          border-radius: 50%;
          width: 28px;
          height: 28px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer; 
          color: var(--text-muted); 
          transition: background-color 0.2s, color 0.2s;
          &:hover { background: var(--border-subtle); color: var(--text-main); }
        }
      }

      .drawer-content {
        padding: 1.25rem;

        .meta-tag {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 0.8rem;
          font-weight: 600;
          color: var(--primary);
          margin-bottom: 1rem;
          background: var(--primary-light);
          padding: 0.6rem 0.85rem;
          border-radius: var(--radius-md);

          .page-pill {
            background: var(--primary);
            color: white;
            padding: 0.15rem 0.45rem;
            border-radius: var(--radius-sm);
            font-size: 0.7rem;
          }
        }

        .highlight-box {
          background: var(--surface-card);
          border-left: 4px solid var(--primary);
          padding: 1rem;
          border-radius: var(--radius-md);
          font-style: italic;
          color: var(--text-main);
          font-size: 0.88rem;
          line-height: 1.6;
          box-shadow: var(--shadow-sm);
        }

        .vector-info {
          display: flex;
          gap: 0.6rem;
          margin-top: 1.5rem;
          padding: 0.85rem;
          background: var(--bg-main);
          border-radius: var(--radius-md);
          font-size: 0.78rem;
          color: var(--text-muted);

          .sparkle-icon { font-size: 1.1rem; color: var(--primary); flex-shrink: 0; }
          p { margin: 0; line-height: 1.4; }
        }
      }
    }

    @keyframes slideInRight {
      from { transform: translateX(100%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
  `]
})
export class SourceDrawer {
  chatService = inject(ChatService);
}