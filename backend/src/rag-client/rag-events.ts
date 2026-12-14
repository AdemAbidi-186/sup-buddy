import { Citation } from '../storage/db.types';

/* Contrat d'événements entre le service IA, l'API NestJS et le site.
   Les mêmes noms sont utilisés côté Python (ai-service/app/schemas/ask.py)
   et côté Angular (src/app/core/models/api.models.ts). */

export type RagMode = 'live' | 'mock';

export type RagPhase = 'searching' | 'reranking' | 'writing';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface RagEventPayloads {
  status: { phase: RagPhase; label: string; mode: RagMode };
  sources: { sources: Citation[]; mode: RagMode };
  token: { text: string };
  done: { mode: RagMode; usedMs: number; note?: string };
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
}
