import { Injectable, Logger } from '@nestjs/common';
import { DbService } from '../storage/db.service';
import { Citation } from '../storage/db.types';
import { glossary } from './glossary';
import { ChatTurn, RagAskBody, RagEvent, RagMode } from './rag-events';
import { readSse } from './sse';

/* Cours lu par le service IA (ai-service/app/schemas/documents.py) */
export interface ExtractedDocument {
  pageCount: number;
  passages: Array<{ page: number; text: string }>;
  scannedPages: number[];
}

/* Génération d'exercices (ai-service/app/schemas/study.py) */
export interface SourcePassage {
  documentId: string;
  documentName: string;
  pageNumber: number;
  text: string;
}

export interface GenerateBody {
  kind: 'quiz' | 'flashcards';
  count: number;
  passages: SourcePassage[];
  topic: string;
  knownTopics: string[];
  avoid: string[];
}

type ItemSource = Omit<SourcePassage, 'text'>;

export interface GeneratedItems {
  questions: Array<ItemSource & { topic: string; question: string; options: string[]; correctAnswerIndex: number; explanation: string }>;
  cards: Array<ItemSource & { front: string; back: string }>;
}

/** Échec du service IA ; le message est destiné à l'étudiant. */
export class AiServiceError extends Error {}

export interface RagAnswer {
  content: string;
  sources: Citation[];
  mode: RagMode;
}

/* Candidats envoyés au service IA : il en faut plus que MAX_PASSAGES pour que le reclassement puisse trier */
const RERANK_CANDIDATES = 20;

/* Sans modèle pour juger, un passage ne répond que s'il contient l'essentiel de la question (mots rares surtout) */
const MIN_COVERAGE = 0.35;

/* Un cours de 25 Mo se lit en quelques secondes ; au-delà, le service est bloqué */
const EXTRACT_TIMEOUT_MS = 120_000;
/* 12 questions demandent environ deux minutes sur un PC portable avec carte graphique */
const GENERATE_TIMEOUT_MS = 280_000;

/* Événements qu'un service IA a le droit d'émettre */
const UPSTREAM_EVENTS = new Set(['status', 'sources', 'token', 'done', 'error']);

/* Mots trop fréquents (ou propres à la formulation d'une question) pour aider au classement.
   Comparés après suppression des accents. */
const STOP_WORDS = new Set(
  (
    'le la les un une des de du d l et ou en au aux a est sont etre ete que qui quoi quel quelle quels quelles ' +
    'comment pourquoi quand dont dans sur sous pour par avec sans entre vers selon apres avant chez ' +
    'ce cet cette ces se sa son ses leur leurs on il elle ils elles je tu nous vous me te moi lui eux y ne pas plus ' +
    'mais donc car alors ainsi aussi tres bien tout tous toute toutes peut faut faire fait avoir cela ca ' +
    'difference differences definition definir expliquer explique donner donne calculer calcule dire dit cours ' +
    'fonctionne fonctionnent sert servent signifie'
  ).split(' '),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(t => t.length > 1 && !STOP_WORDS.has(t));
}

/** Découpe un texte en morceaux de `size` mots, en conservant les espaces et sauts de ligne. */
export function chunkWords(text: string, size = 4): string[] {
  const parts = text.split(/(\s+)/);
  const chunks: string[] = [];
  let current = '';
  let words = 0;

  for (const part of parts) {
    if (!part) continue;
    current += part;
    if (!/^\s+$/.test(part)) words++;
    if (words >= size) {
      chunks.push(current);
      current = '';
      words = 0;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Client du service IA.
 *
 * - Mode « live » (RAG_MODE=live) : la question et les passages retrouvés par l'API
 *   sont transmis au service FastAPI (ai-service), qui reclasse, rédige et renvoie
 *   la réponse en flux SSE (un événement par mot).
 * - Mode « mock » (par défaut) : réponse extractive à partir des passages indexés,
 *   diffusée sur le même contrat d'événements, pour que le site se comporte à
 *   l'identique sans modèle.
 *
 * Le mode mock sert aussi de repli si le service IA ne répond pas.
 */
@Injectable()
export class RagClientService {
  private readonly logger = new Logger(RagClientService.name);
  private readonly aiUrl = process.env.AI_SERVICE_URL ?? 'http://localhost:8000';
  readonly mode: RagMode = process.env.RAG_MODE === 'live' ? 'live' : 'mock';

  constructor(private readonly db: DbService) {}

  /* ----------------------------- Réponse en une fois ----------------------------- */

  async ask(question: string, scope: string): Promise<RagAnswer> {
    if (this.mode === 'live') {
      try {
        const res = await fetch(`${this.aiUrl}/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(this.askBody(question, scope, [], false)),
          signal: AbortSignal.timeout(60_000),
        });
        if (res.ok) return { ...((await res.json()) as Omit<RagAnswer, 'mode'>), mode: 'live' };
        this.logger.warn(`Service IA : HTTP ${res.status}, repli sur le mode mock`);
      } catch (err) {
        this.logger.warn(`Service IA injoignable (${(err as Error).message}), repli sur le mode mock`);
      }
    }
    return this.mockAnswer(question, scope);
  }

  /* ------------------------------ Réponse en flux ------------------------------- */

  /**
   * Diffuse la réponse sous forme d'événements (`status`, `sources`, `token`, `done`).
   * La journalisation et l'enregistrement restent à la charge de l'appelant.
   */
  async *askStream(question: string, scope: string, history: ChatTurn[] = [], signal?: AbortSignal): AsyncGenerator<RagEvent> {
    const started = Date.now();

    yield { event: 'status', data: { phase: 'searching', label: 'Recherche dans vos cours…', mode: this.mode } };

    if (this.mode !== 'live') {
      yield* this.mockStream(question, scope, started, signal);
      return;
    }

    let received = false;

    try {
      const res = await fetch(`${this.aiUrl}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify(this.askBody(question, scope, history, true)),
        signal,
      });

      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      for await (const message of readSse(res.body)) {
        if (signal?.aborted) return;
        if (!UPSTREAM_EVENTS.has(message.event)) continue;

        const data = JSON.parse(message.data) as unknown;
        if (message.event === 'token') received = true;
        yield { event: message.event, data } as RagEvent;
      }

      if (!received) throw new Error('le service IA a renvoyé une réponse vide');
    } catch (err) {
      if (signal?.aborted) return;

      const reason = err instanceof Error ? err.message : String(err);

      if (!received) {
        this.logger.warn(`Service IA indisponible (${reason}), repli sur le mode mock`);
        yield {
          event: 'status',
          data: { phase: 'writing', label: 'Service IA indisponible — recherche locale.', mode: 'mock' },
        };
        yield* this.mockStream(question, scope, started, signal);
        return;
      }

      this.logger.warn(`Flux du service IA interrompu (${reason})`);
      yield { event: 'done', data: { mode: 'live', usedMs: Date.now() - started, note: 'Génération interrompue.' } };
    }
  }

  /* ----------------------------- Lecture des cours ------------------------------ */

  /** Texte d'un PDF, DOCX ou PPTX, découpé en passages. Ne dépend ni d'Ollama ni de RAG_MODE. */
  extract(file: Buffer, extension: string): Promise<ExtractedDocument> {
    return this.call(`/documents/extract?extension=${encodeURIComponent(extension)}`, {
      body: new Uint8Array(file),
      contentType: 'application/octet-stream',
      timeoutMs: EXTRACT_TIMEOUT_MS,
      down: "Le service de lecture des cours n'est pas démarré. Relancez la lecture une fois qu'il l'est.",
      failed: 'La lecture de ce document a échoué.',
    });
  }

  /** QCM ou flashcards rédigés par le modèle à partir des passages fournis. Peut durer plusieurs minutes. */
  generate(body: GenerateBody): Promise<GeneratedItems> {
    return this.call('/study/generate', {
      body: JSON.stringify(body),
      contentType: 'application/json',
      timeoutMs: GENERATE_TIMEOUT_MS,
      down: "Le service IA n'est pas disponible : la génération en a besoin.",
      failed: 'La génération a échoué. Réessayez.',
    });
  }

  private async call<T>(
    path: string,
    options: { body: BodyInit; contentType: string; timeoutMs: number; down: string; failed: string },
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.aiUrl + path, {
        method: 'POST',
        headers: { 'Content-Type': options.contentType },
        body: options.body,
        signal: AbortSignal.timeout(options.timeoutMs),
      });
    } catch (err) {
      this.logger.warn(`Service IA injoignable (${(err as Error).message})`);
      throw new AiServiceError(options.down);
    }
    if (res.ok) return (await res.json()) as T;

    /* 422 et 503 portent une explication rédigée pour l'étudiant */
    const detail = ((await res.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
    if ((res.status === 422 || res.status === 503) && typeof detail === 'string') throw new AiServiceError(detail);
    this.logger.warn(`Service IA : HTTP ${res.status} sur ${path.split('?')[0]}`);
    throw new AiServiceError(options.failed);
  }

  async isAiServiceUp(): Promise<boolean> {
    try {
      const res = await fetch(`${this.aiUrl}/health`, { signal: AbortSignal.timeout(1500) });
      return res.ok;
    } catch {
      return false;
    }
  }

  /* --------------------------------- Recherche ---------------------------------- */

  /** Classe les passages par score BM25 simplifié. scope = 'all', un nom de matière ou un id de document. */
  search(question: string, scope = 'all', limit = 3) {
    const { documents, passages } = this.db.data;
    const docs = new Map(documents.filter(d => d.status === 'indexed').map(d => [d.id, d]));
    const pool = passages.filter(p => {
      const d = docs.get(p.documentId);
      return d && (scope === 'all' || d.id === scope || d.subject === scope);
    });
    const terms = [...new Set(tokenize(question))];
    if (!terms.length || !pool.length) return [];

    const tokenized = pool.map(p => tokenize(p.text));
    const avgLen = tokenized.reduce((n, t) => n + t.length, 0) / tokenized.length;
    const idf = new Map(
      terms.map(t => {
        const df = tokenized.filter(tok => tok.includes(t)).length;
        return [t, Math.log(1 + (pool.length - df + 0.5) / (df + 0.5))];
      }),
    );
    const totalIdf = [...idf.values()].reduce((sum, v) => sum + v, 0);
    const k1 = 1.4;
    const b = 0.75;

    return pool
      .map((passage, i) => {
        const tokens = tokenized[i];
        let score = 0;
        let covered = 0;
        for (const term of terms) {
          const tf = tokens.filter(t => t === term).length;
          if (!tf) continue;
          covered += idf.get(term)!;
          score += (idf.get(term)! * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * tokens.length) / avgLen));
        }
        /* coverage : part de la question présente dans le passage, chaque mot comptant selon sa rareté */
        return { passage, document: docs.get(passage.documentId)!, score, coverage: covered / totalIdf };
      })
      .filter(r => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  /**
   * Candidats envoyés au service IA. Une question de suivi (« et ses avantages ? ») ne dit pas de quoi elle parle :
   * la moitié des passages vient alors des questions précédentes, et le service IA fait le tri.
   */
  private candidates(question: string, scope: string, history: ChatTurn[]): SourcePassage[] {
    const asked = history.filter(t => t.role === 'user').map(t => t.content);
    const half = RERANK_CANDIDATES / 2;
    const hits = asked.length
      ? [...this.search(question, scope, half), ...this.search([...asked, question].join(' '), scope, half)]
      : this.search(question, scope, RERANK_CANDIDATES);
    return [...new Map(hits.map(h => [h.passage, h])).values()].map(h => ({
      documentId: h.document.id,
      documentName: h.document.title,
      pageNumber: h.passage.page,
      text: h.passage.text,
    }));
  }

  /* ---------------------------------- Interne ----------------------------------- */

  private askBody(question: string, scope: string, history: ChatTurn[], stream: boolean): RagAskBody {
    const passages = this.candidates(question, scope, history);
    const courses = [...new Set(passages.map(p => p.documentId))];
    const textOf = (id: string) => this.db.data.passages.filter(p => p.documentId === id).map(p => p.text);
    const acronyms = Object.fromEntries(courses.map(id => [id, glossary(textOf(id))]));
    return { question, scope, passages, acronyms, history, stream };
  }

  /** Repli local : réponse extractive, diffusée mot à mot sur le même contrat. */
  private async *mockStream(question: string, scope: string, started: number, signal?: AbortSignal): AsyncGenerator<RagEvent> {
    yield { event: 'status', data: { phase: 'writing', label: 'Rédaction de la réponse…', mode: 'mock' } };

    const answer = this.mockAnswer(question, scope);
    yield { event: 'sources', data: { sources: answer.sources, mode: 'mock' } };
    for (const text of chunkWords(answer.content, 4)) {
      if (signal?.aborted) return;
      yield { event: 'token', data: { text } };
    }

    yield { event: 'done', data: { mode: 'mock', usedMs: Date.now() - started } };
  }

  private mockAnswer(question: string, scope: string): RagAnswer {
    const hits = this.search(question, scope, 2).filter(h => h.coverage >= MIN_COVERAGE);
    if (!hits.length) {
      return {
        content:
          "Je n'ai trouvé aucun passage pertinent dans les cours sélectionnés. Essayez de reformuler la question avec les termes du cours, ou élargissez la portée à « Tous les cours ».",
        sources: [],
        mode: 'mock',
      };
    }
    const [best, second] = hits;
    let content = `D'après « ${best.document.title} » (p. ${best.passage.page}) : ${best.passage.text}`;
    if (second && second.score > best.score * 0.5) {
      content += `\n\nÀ compléter avec « ${second.document.title} » (p. ${second.passage.page}) : ${second.passage.text}`;
    }
    return {
      content,
      sources: hits.map(h => ({
        documentId: h.document.id,
        documentName: h.document.title,
        pageNumber: h.passage.page,
        highlightedText: h.passage.text,
      })),
      mode: 'mock',
    };
  }
}
