import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { API_URL } from '../api';
import { AnswerKind, ChatFeatures, ChatMessage, ChatStreamEvent, Citation, Conversation, ConversationSummary, WebSource } from '../models/api.models';
import { readSse } from '../sse';
import { AuthService } from './auth';

const WELCOME: ChatMessage = {
  id: 'welcome',
  sender: 'assistant',
  content:
    "Bonjour ! Posez-moi une question sur vos cours indexés, ou joignez l'image d'un exercice. Chaque réponse cite le document et la page d'où elle vient ; une réponse hors de vos cours est signalée comme telle.",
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
  /* Exécution de code Python : administrateur, et permise dans l'administration */
  readonly features = signal<ChatFeatures>({ python: false, pythonAutoFix: false, pythonTimeout: 30 });

  private controller: AbortController | null = null;

  loadFeatures() {
    this.http.get<ChatFeatures>(`${API_URL}/chats/features`).subscribe({ next: f => this.features.set(f), error: () => undefined });
  }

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
  async send(content: string, image?: string): Promise<void> {
    const pending: ChatMessage = {
      id: `pending-${Date.now()}`,
      sender: 'user',
      content,
      timestamp: new Date().toISOString(),
      /* Aperçu local (data:…) en attendant la conversation enregistrée */
      ...(image ? { images: [image] } : {}),
    };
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
    let fallback: string | undefined;
    let kind: AnswerKind | undefined;
    let web: WebSource[] | undefined;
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
        body: JSON.stringify({ content, scope: this.activeScope(), conversationId: conversationId || undefined, images: image ? [image] : undefined }),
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
            fallback = event.data.fallback;
            kind = event.data.kind;
            web = event.data.web;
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
        fallback,
        kind,
        web,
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

  /** Image d'une conversation, chargée avec le jeton (une balise <img> ne l'enverrait pas). */
  image(conversationId: string, name: string): Observable<string> {
    return this.http
      .get(`${API_URL}/chats/${conversationId}/images/${encodeURIComponent(name)}`, { responseType: 'blob' })
      .pipe(map(blob => URL.createObjectURL(blob)));
  }

  /** Exécute un bloc Python d'une réponse, une fois que l'administrateur l'a relu et confirmé. */
  runCode(messageId: string, block: number): Observable<ChatMessage> {
    return this.afterwards(this.http.post<ChatMessage>(`${API_URL}/chats/${this.active()!.id}/messages/${messageId}/run`, { block }));
  }

  /** Demande au modèle une version corrigée du code d'une exécution échouée. */
  fixCode(runMessageId: string): Observable<ChatMessage> {
    return this.afterwards(this.http.post<ChatMessage>(`${API_URL}/chats/${this.active()!.id}/messages/${runMessageId}/fix`, {}));
  }

  private afterwards(request: Observable<ChatMessage>) {
    return request.pipe(tap(message => this.messages.update(list => [...list, message])));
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
