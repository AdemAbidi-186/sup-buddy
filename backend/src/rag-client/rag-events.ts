import { Citation } from '../storage/db.types';

/* Contrat d'événements entre le service IA, l'API NestJS et le site.
   Les mêmes noms sont utilisés côté Python (ai-service/app/schemas/ask.py)
   et côté Angular (src/app/core/models/api.models.ts). */

export type RagMode = 'live' | 'mock';

export type RagPhase = 'searching' | 'reranking' | 'writing';

/* course : d'après les cours ; general : culture générale ; web : sites trouvés ; chat : salutation, sans recherche */
export type AnswerKind = 'course' | 'general' | 'web' | 'chat';

export interface WebSource {
  title: string;
  url: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface RagEventPayloads {
  status: { phase: RagPhase; label: string; mode: RagMode };
  sources: { sources: Citation[]; mode: RagMode };
  token: { text: string };
  /* fallback : pourquoi la recherche locale a répondu à la place du modèle */
  done: { mode: RagMode; usedMs: number; note?: string; fallback?: string; kind?: AnswerKind; web?: WebSource[] };
  error: { message: string };
  /* Émis par NestJS : d'abord l'identifiant de la conversation (messageId vide),
     puis une fois la réponse enregistrée avec son identifiant de message. */
  conversation: { conversationId: string; messageId: string; interrupted: boolean };
}

export type RagEvent = {
  [K in keyof RagEventPayloads]: { event: K; data: RagEventPayloads[K] };
}[keyof RagEventPayloads];

/* Corps accepté par POST /ask du service IA */
export interface RagAskBody {
  question: string;
  scope: string;
  passages: Array<{ documentId: string; documentName: string; pageNumber: number; text: string }>;
  /* Par cours (documentId) : sigle → signification */
  acronyms: Record<string, Record<string, string>>;
  history: ChatTurn[];
  stream: boolean;
  /* Réglages de l'assistant (ai-service/app/schemas/ask.py, AskOptions) */
  options: AskOptions;
  /* Image jointe à la question, JPEG en base64 */
  images: string[];
}

export interface AskOptions {
  generalKnowledge: boolean;
  webSearch: boolean;
  thinking: boolean;
  rewriteFollowUps: boolean;
  python: boolean;
}
