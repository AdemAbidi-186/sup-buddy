import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroCpuChip, 
  heroPaperAirplane, 
  heroBookOpen, 
  heroSparkles, 
  heroUser
} from '@ng-icons/heroicons/outline';
import { ChatService } from '../../../../core/services/chat';
import { SourceDrawer } from '../../components/source-drawer/source-drawer';

@Component({
  selector: 'app-assistant-page',
  standalone: true,
  imports: [NgIconComponent, SourceDrawer],
  providers: [
    provideIcons({
      heroCpuChip,
      heroPaperAirplane,
      heroBookOpen,
      heroSparkles,
      heroUser
    })
  ],
  template: `
    <div class="assistant-layout">
      <div class="chat-container glass-card">
        <header class="chat-header">
          <div class="bot-info">
            <div class="bot-avatar">
              <ng-icon name="heroCpuChip"></ng-icon>
            </div>
            <div>
              <h3>Assistant Sup'Buddy</h3>
              <span class="status-indicator">
                <span class="dot"></span> Connecté aux cours indexés
              </span>
            </div>
          </div>
        </header>

        <div class="messages-list">
          @for (msg of chatService.messages(); track msg.id) {
            <div class="message-wrapper" [class.user]="msg.sender === 'user'">
              <div class="avatar">
                @if (msg.sender === 'user') {
                  <ng-icon name="heroUser"></ng-icon>
                } @else {
                  <ng-icon name="heroSparkles"></ng-icon>
                }
              </div>

              <div class="message-bubble">
                <div class="content">{{ getMsgText(msg) }}</div>

                @if (getCitations(msg).length > 0) {
                  <div class="citations-box">
                    <span class="citations-label">Sources utilisées :</span>
                    <div class="citations-chips">
                      @for (cite of getCitations(msg); track $index) {
                        <button class="citation-chip" (click)="selectSource(cite)">
                          <ng-icon name="heroBookOpen" class="chip-icon"></ng-icon>
                          <span>{{ getCiteTitle(cite) }} (p.{{ getCitePage(cite) }})</span>
                        </button>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>
          }
        </div>

        <div class="input-area">
          <input 
            type="text" 
            #msgInput 
            placeholder="Posez une question sur vos cours..." 
            (keyup.enter)="sendMessage(msgInput)"
          />
          <button class="btn-send primary-gradient" (click)="sendMessage(msgInput)">
            <ng-icon name="heroPaperAirplane" class="send-icon"></ng-icon>
          </button>
        </div>
      </div>

      <app-source-drawer></app-source-drawer>
    </div>
  `,
  styles: [`
    .assistant-layout {
      display: flex;
      gap: 1.5rem;
      height: calc(100vh - 120px);
      max-width: 1200px;
      margin: 0 auto;

      .chat-container {
        flex: 1;
        display: flex;
        flex-direction: column;
        overflow: hidden;

        .chat-header {
          padding: 1.25rem;
          border-bottom: 1px solid var(--border-subtle);

          .bot-info {
            display: flex;
            align-items: center;
            gap: 0.85rem;

            .bot-avatar {
              width: 40px;
              height: 40px;
              border-radius: var(--radius-md);
              background: var(--primary-gradient);
              color: white;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 1.3rem;
            }

            h3 { margin: 0; font-size: 1.1rem; color: var(--text-main); }
            .status-indicator {
              display: flex;
              align-items: center;
              gap: 0.35rem;
              font-size: 0.78rem;
              color: var(--text-muted);

              .dot {
                width: 6px;
                height: 6px;
                border-radius: 50%;
                background: var(--success);
              }
            }
          }
        }

        .messages-list {
          flex: 1;
          padding: 1.5rem;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 1.25rem;

          .message-wrapper {
            display: flex;
            gap: 0.85rem;
            max-width: 80%;

            &.user {
              align-self: flex-end;
              flex-direction: row-reverse;

              .avatar {
                background: var(--primary-light);
                color: var(--primary);
              }

              .message-bubble {
                background: var(--primary);
                color: white;
                border-radius: var(--radius-lg) 0 var(--radius-lg) var(--radius-lg);
              }
            }

            &:not(.user) {
              align-self: flex-start;

              .avatar {
                background: color-mix(in srgb, var(--primary) 15%, transparent);
                color: var(--primary);
              }

              .message-bubble {
                background: var(--surface-card);
                border: 1px solid var(--border-subtle);
                color: var(--text-main);
                border-radius: 0 var(--radius-lg) var(--radius-lg) var(--radius-lg);
              }
            }

            .avatar {
              width: 36px;
              height: 36px;
              border-radius: 50%;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 1.1rem;
              flex-shrink: 0;
            }

            .message-bubble {
              padding: 1rem 1.25rem;
              box-shadow: var(--shadow-sm);
              line-height: 1.5;
              font-size: 0.92rem;

              .citations-box {
                margin-top: 0.85rem;
                padding-top: 0.65rem;
                border-top: 1px solid var(--border-subtle);

                .citations-label {
                  font-size: 0.75rem;
                  font-weight: 600;
                  color: var(--text-muted);
                  display: block;
                  margin-bottom: 0.4rem;
                }

                .citations-chips {
                  display: flex;
                  flex-wrap: wrap;
                  gap: 0.4rem;

                  .citation-chip {
                    display: flex;
                    align-items: center;
                    gap: 0.35rem;
                    background: var(--highlight-soft);
                    color: #1d2b5e;
                    border: 0;
                    padding: 0.35rem 0.65rem;
                    border-radius: var(--radius-sm);
                    font-size: 0.8rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: background-color var(--transition-fast), transform 0.12s var(--ease-out);

                    &:hover { background: var(--highlight); }
                    &:active { transform: scale(0.96); }
                    .chip-icon { font-size: 0.9rem; }
                  }
                }
              }
            }
          }
        }

        .input-area {
          padding: 1rem 1.25rem;
          border-top: 1px solid var(--border-subtle);
          display: flex;
          gap: 0.75rem;

          input {
            flex: 1;
            padding: 0.75rem 1rem;
            border-radius: var(--radius-md);
            border: 1px solid var(--border-subtle);
            background: var(--bg-main);
            color: var(--text-main);
            outline: none;
            font-size: 0.9rem;
            transition: border-color 0.2s, box-shadow 0.2s;

            &:focus {
              border-color: var(--primary);
              box-shadow: 0 0 0 3px var(--primary-light);
            }
          }

          .btn-send {
            width: 44px;
            height: 44px;
            border-radius: var(--radius-md);
            border: none;
            color: white;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: opacity 0.2s;

            &:hover { opacity: 0.9; }
            .send-icon { font-size: 1.2rem; }
          }
        }
      }
    }
  `]
})
export class AssistantPage {
  chatService = inject(ChatService);

  getMsgText(msg: any): string {
    return msg.content || msg.text || '';
  }

  getCitations(msg: any): any[] {
    return msg.citations || msg.sources || [];
  }

  getCiteTitle(cite: any): string {
    return cite.documentName || cite.documentTitle || 'Document';
  }

  getCitePage(cite: any): number {
    return cite.pageNumber || cite.page || 1;
  }

  selectSource(cite: any): void {
    const fn = (this.chatService as any).selectCitation || (this.chatService as any).openCitationDrawer;
    if (typeof fn === 'function') {
      fn.call(this.chatService, cite);
    }
  }

  sendMessage(input: HTMLInputElement): void {
    if (input.value.trim()) {
      this.chatService.sendMessage(input.value);
      input.value = '';
    }
  }
}