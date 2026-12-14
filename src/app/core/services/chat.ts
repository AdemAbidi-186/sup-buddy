import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { API_URL } from '../api';
import { ChatMessage, ChatStreamEvent, Citation, Conversation, ConversationSummary } from '../models/api.models';
import { readSse } from '../sse';
import { AuthService } from './auth';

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
  private auth = inject(AuthService);

  readonly conversations = signal<ConversationSummary[]>([]);
  readonly active = signal<Conversation | null>(null);
  readonly messages = signal<ChatMessage[]>([WELCOME]);
  readonly activeScope = signal('all');
  readonly selectedCitation = signal<Citation | null>(null);

  /* Génération en cours : l'interface affiche la réponse au fil de l'eau */
  readonly isGenerating = signal(false);
  readonly streamingText = signal('');
  readonly streamingSources = signal<Citation[]>([]);
  readonly streamingStatus = signal<string | null>(null);
  readonly streamMode = signal<'live' | 'mock' | null>(null);

  private controller: AbortController | null = null;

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
    this.resetStream();
  }

  /**
   * Envoie la question et lit la réponse en flux (SSE).
   * Lève une erreur si l'API refuse la requête ; l'appelant décide du message à afficher.
   */
  async send(content: string): Promise<void> {
    const pending: ChatMessage = { id: `pending-${Date.now()}`, sender: 'user', content, timestamp: new Date().toISOString() };
    this.messages.update(list => [...list, pending]);

    this.isGenerating.set(true);
    this.streamingText.set('');
    this.streamingSources.set([]);
    this.streamingStatus.set('Connexion à l’assistant…');
    this.streamMode.set(null);
    this.controller = new AbortController();

    let text = '';
    let sources: Citation[] = [];
    let mode: 'live' | 'mock' | null = null;
    let interrupted = false;
    let conversationId = this.active()?.id ?? '';

    try {
      const token = this.auth.getToken();
      const response = await fetch(`${API_URL}/chats/ask/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ content, scope: this.activeScope(), conversationId: conversationId || undefined }),
        signal: this.controller.signal,
      });

      if (!response.ok) throw new Error(await errorMessage(response));

      for await (const message of readSse(response.body)) {
        let event: ChatStreamEvent;
        try {
          event = { event: message.event, data: JSON.parse(message.data) } as ChatStreamEvent;
        } catch {
          continue;
        }

        switch (event.event) {
          case 'status':
            this.streamingStatus.set(event.data.label);
            this.streamMode.set(event.data.mode);
            break;
          case 'sources':
            sources = event.data.sources;
            this.streamingSources.set(sources);
            break;
          case 'token':
            text += event.data.text;
            this.streamingText.set(text);
            break;
          case 'done':
            mode = event.data.mode;
            this.streamMode.set(mode);
            break;
          case 'conversation':
            conversationId = event.data.conversationId;
            interrupted = event.data.interrupted;
            break;
          case 'error':
            this.streamingStatus.set(event.data.message);
            break;
        }
      }
    } catch (error) {
      if (!isAbort(error)) {
        /* La question n'a pas été acceptée : on retire la bulle optimiste */
        this.messages.update(list => list.filter(m => m.id !== pending.id));
        this.finish();
        throw error;
      }
      interrupted = true;
    } finally {
      this.controller = null;
    }

    /* Arrêt avant le premier mot : l'API a supprimé la conversation vide */
    if (!text.trim()) conversationId = '';

    this.messages.update(list => {
      /* La question reste affichée même si l'arrêt a eu lieu avant le premier mot */
      const kept = list.filter(m => m.id !== pending.id || text.trim().length > 0);

      if (!text.trim()) return kept;

      const reply: ChatMessage = {
        id: `local-${Date.now()}`,
        sender: 'assistant',
        content: text,
        sources,
        timestamp: new Date().toISOString(),
        mode: mode ?? undefined,
        interrupted,
      };
      return [...kept, reply];
    });

    this.finish();

    /* Recharge la conversation enregistrée : identifiants, mode et sources définitifs */
    if (conversationId) this.open(conversationId);
    this.loadConversations().subscribe();
  }

  /** Arrête la génération en cours ; la réponse partielle est conservée côté API. */
  abort() {
    this.controller?.abort();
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

  private finish() {
    this.isGenerating.set(false);
    this.streamingText.set('');
    this.streamingSources.set([]);
    this.streamingStatus.set(null);
  }

  private resetStream() {
    this.controller?.abort();
    this.controller = null;
    this.finish();
    this.streamMode.set(null);
  }

  private setActive(c: Conversation) {
    this.active.set(c);
    this.messages.set([WELCOME, ...c.messages]);
    this.activeScope.set(c.scope);
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Le message d'erreur de l'API, ou un texte générique. */
async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message[0];
    if (typeof body.message === 'string') return body.message;
  } catch {
    /* corps non JSON */
  }

  if (response.status === 401) return 'Votre session a expiré, reconnectez-vous.';
  if (response.status === 0) return "Le serveur est injoignable. Vérifiez que l'API est démarrée.";
  return "L'assistant n'a pas pu répondre.";
}
