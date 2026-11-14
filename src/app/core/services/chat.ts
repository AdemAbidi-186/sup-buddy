import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, finalize, tap } from 'rxjs';
import { API_URL } from '../api';
import { ChatMessage, Citation, Conversation, ConversationSummary } from '../models/api.models';

const WELCOME: ChatMessage = {
  id: 'welcome',
  sender: 'assistant',
  content:
    "Bonjour ! Posez-moi une question sur vos cours indexés. Chaque réponse cite le document et la page d'où elle vient ; choisissez une matière ou un document pour restreindre la recherche.",
  timestamp: new Date().toISOString(),
};

@Injectable({ providedIn: 'root' })
export class ChatService {
  private http = inject(HttpClient);

  readonly conversations = signal<ConversationSummary[]>([]);
  readonly active = signal<Conversation | null>(null);
  readonly messages = signal<ChatMessage[]>([WELCOME]);
  readonly activeScope = signal('all');
  readonly selectedCitation = signal<Citation | null>(null);
  readonly isGenerating = signal(false);

  loadConversations(q?: string): Observable<ConversationSummary[]> {
    const params = q ? new HttpParams().set('q', q) : undefined;
    return this.http.get<ConversationSummary[]>(`${API_URL}/chats`, { params }).pipe(tap(list => this.conversations.set(list)));
  }

  open(id: string) {
    this.http.get<Conversation>(`${API_URL}/chats/${id}`).subscribe(c => this.setActive(c));
  }

  newConversation() {
    this.active.set(null);
    this.messages.set([WELCOME]);
    this.selectedCitation.set(null);
  }

  /* Affiche tout de suite la question, puis remplace par la conversation renvoyée par l'API */
  send(content: string): Observable<Conversation> {
    const pending: ChatMessage = { id: `pending-${Date.now()}`, sender: 'user', content, timestamp: new Date().toISOString() };
    this.messages.update(list => [...list, pending]);
    this.isGenerating.set(true);

    return this.http
      .post<Conversation>(`${API_URL}/chats/ask`, { content, scope: this.activeScope(), conversationId: this.active()?.id })
      .pipe(
        tap({
          next: c => {
            this.setActive(c);
            this.loadConversations().subscribe();
          },
          error: () => this.messages.update(list => list.filter(m => m.id !== pending.id)),
        }),
        finalize(() => this.isGenerating.set(false)),
      );
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${API_URL}/chats/${id}`).pipe(
      tap(() => {
        this.conversations.update(list => list.filter(c => c.id !== id));
        if (this.active()?.id === id) this.newConversation();
      }),
    );
  }

  exportMarkdown(id: string): Observable<string> {
    return this.http.get(`${API_URL}/chats/${id}/export`, { responseType: 'text' });
  }

  inspectCitation(citation: Citation) {
    this.selectedCitation.set(citation);
  }

  closeCitationDrawer() {
    this.selectedCitation.set(null);
  }

  private setActive(c: Conversation) {
    this.active.set(c);
    this.messages.set([WELCOME, ...c.messages]);
    this.activeScope.set(c.scope);
  }
}
