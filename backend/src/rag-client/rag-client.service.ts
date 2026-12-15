import { Injectable, Logger } from '@nestjs/common';
import { DbService } from '../storage/db.service';
import { Citation } from '../storage/db.types';
import { AiSettingsService } from './ai-settings.service';
import { AssistantSettingsService } from './assistant-settings.service';
import { glossary } from './glossary';
import { AnswerKind, ChatTurn, RagAskBody, RagEvent, RagMode, WebSource } from './rag-events';
import { smallTalk } from './small-talk';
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

/** Service IA ou modèle absent : inutile d'insister avant qu'il ne soit revenu. */
export class AiUnavailableError extends AiServiceError {}

export interface RagAnswer {
  content: string;
  sources: Citation[];
  mode: RagMode;
  kind?: AnswerKind;
  web?: WebSource[];
}

export interface PythonRun {
  ok: boolean;
  output: string;
  error: string;
  timedOut: boolean;
  ms: number;
  /* Figures matplotlib, PNG en base64 */
  figures: string[];
}

/** Ce qui accompagne une question en plus du texte. */
export interface AskExtras {
  /* Image jointe, JPEG en base64 */
  images?: string[];
  /* L'auteur est administrateur : lui seul peut faire exécuter du code Python */
  admin?: boolean;
}

const NO_VISION_ONLINE =
  'Le modèle en ligne choisi ne lit pas les images. Décrivez la figure par écrit, ou choisissez un modèle qui les lit (Administration, Système).';
const NO_MODEL_FOR_IMAGES = "Le modèle d'IA n'est pas disponible : je ne peux pas lire l'image. Décrivez-la par écrit.";

/* Candidats envoyés au service IA : il en faut plus que MAX_PASSAGES pour que le reclassement puisse trier */
const RERANK_CANDIDATES = 20;

/* Sans modèle pour juger, un passage ne répond que s'il contient l'essentiel de la question (mots rares surtout) */
const MIN_COVERAGE = 0.35;

/* Un cours de 25 Mo se lit en quelques secondes ; au-delà, le service est bloqué */
const EXTRACT_TIMEOUT_MS = 120_000;
/* Une page scannée prend 10 à 40 s, plus le chargement du modèle et l'attente d'une réponse en cours */
const SCAN_TIMEOUT_MS = 240_000;
/* 12 questions demandent environ deux minutes sur un PC portable avec carte graphique */
const GENERATE_TIMEOUT_MS = 280_000;

/* Quelques secondes, plus le chargement du modèle et l'attente d'une page scannée en cours */
const CLASSIFY_TIMEOUT_MS = 180_000;
const KEY_CHECK_DOWN = "Le service IA n'est pas démarré : il est nécessaire pour vérifier la clé. Relancez Sup'Buddy avec run.bat.";
const KEY_CHECK_FAILED = 'La vérification de la clé a échoué.';

const NO_ANSWER = "Le modèle d'IA n'a pas répondu.";

/* Le modèle n'a rien écrit ; le message dit pourquoi, pour l'étudiant */
class NoAnswerError extends Error {}

async function explanation(res: Response): Promise<string | undefined> {
  const detail = ((await res.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
  return typeof detail === 'string' ? detail : undefined;
}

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
    'fonctionne fonctionnent sert servent signifie ' +
    'what is are the how does do of why which and to'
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
 * - Mode « live » (RAG_MODE=live, ou clé API enregistrée) : la question et les passages retrouvés par l'API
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
  private readonly localMode: RagMode = process.env.RAG_MODE === 'live' ? 'live' : 'mock';

  constructor(
    private readonly db: DbService,
    private readonly settings: AiSettingsService,
    private readonly assistant: AssistantSettingsService,
  ) {}

  /* Fournisseur en ligne (s'il y a une clé) et choix du modèle local, joints à chaque appel */
  private headers(): Record<string, string> {
    return { ...this.assistant.headers(), ...this.settings.headers() };
  }

  /* Une clé API enregistrée suffit à activer la rédaction, sans toucher au .env */
  get mode(): RagMode {
    return this.settings.online ? 'live' : this.localMode;
  }

  /* ----------------------------- Réponse en une fois ----------------------------- */

  async ask(question: string, scope: string, extras: AskExtras = {}): Promise<RagAnswer> {
    const greeting = extras.images?.length ? undefined : smallTalk(question);
    if (greeting) return { content: greeting, sources: [], mode: 'live', kind: 'chat' };
    const refused = this.refuseImages(extras);
    if (refused) return { content: refused, sources: [], mode: this.mode, kind: 'chat' };

    if (this.mode === 'live') {
      try {
        const res = await fetch(`${this.aiUrl}/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...this.headers() },
          body: JSON.stringify(this.askBody(question, scope, [], false, extras)),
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
  async *askStream(question: string, scope: string, history: ChatTurn[] = [], signal?: AbortSignal, extras: AskExtras = {}): AsyncGenerator<RagEvent> {
    const started = Date.now();

    /* Salutation ou remerciement : réponse immédiate, même sans modèle */
    const direct = (extras.images?.length ? undefined : smallTalk(question)) ?? this.refuseImages(extras);
    if (direct) {
      yield { event: 'token', data: { text: direct } };
      yield { event: 'done', data: { mode: 'live', usedMs: Date.now() - started, kind: 'chat' } };
      return;
    }

    yield { event: 'status', data: { phase: 'searching', label: 'Recherche dans vos cours…', mode: this.mode } };

    if (this.mode !== 'live') {
      yield* this.mockStream(question, scope, started, signal);
      return;
    }

    let received = false;

    try {
      const res = await fetch(`${this.aiUrl}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...this.headers() },
        body: JSON.stringify(this.askBody(question, scope, history, true, extras)),
        signal,
      });

      if (!res.ok || !res.body) throw new NoAnswerError((await explanation(res)) ?? NO_ANSWER);

      for await (const message of readSse(res.body)) {
        if (signal?.aborted) return;
        if (!UPSTREAM_EVENTS.has(message.event)) continue;

        const data = JSON.parse(message.data) as unknown;
        if (message.event === 'token') received = true;
        /* Fin sans un mot : la recherche locale va répondre */
        if (!received && message.event === 'error') throw new NoAnswerError((data as { message: string }).message);
        if (!received && message.event === 'done') break;
        yield { event: message.event, data } as RagEvent;
      }

      if (!received) throw new NoAnswerError(NO_ANSWER);
    } catch (err) {
      if (signal?.aborted) return;

      const reason = err instanceof Error ? err.message : String(err);

      if (!received) {
        this.logger.warn(`Service IA indisponible (${reason}), repli sur le mode mock`);
        yield {
          event: 'status',
          data: { phase: 'writing', label: 'Modèle indisponible, recherche locale…', mode: 'mock' },
        };
        const fallback = err instanceof NoAnswerError ? reason : "Le service IA n'est pas démarré.";
        yield* this.mockStream(question, scope, started, signal, fallback);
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

  /** Texte d'une page scannée, lue par le modèle. Aucun passage si la page n'a pas de texte. */
  async readScan(file: Buffer, page: number): Promise<ExtractedDocument['passages']> {
    const { passages } = await this.call<Pick<ExtractedDocument, 'passages'>>(`/documents/ocr?page=${page}`, {
      body: new Uint8Array(file),
      contentType: 'application/octet-stream',
      timeoutMs: SCAN_TIMEOUT_MS,
      down: "Le service IA n'est pas démarré : il est nécessaire pour lire les pages scannées.",
      failed: 'La lecture de cette page a échoué.',
    });
    return passages;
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

  /** Nom de la matière d'un cours, existante ou nouvelle ; vide si l'IA ne sait pas. */
  async classify(title: string, text: string, subjects: Array<{ name: string; examples: string[] }>): Promise<string> {
    const { subject } = await this.call<{ subject: string }>('/documents/classify', {
      body: JSON.stringify({ title: title.slice(0, 300), text: text.slice(0, 5000), subjects }),
      contentType: 'application/json',
      timeoutMs: CLASSIFY_TIMEOUT_MS,
      down: "Le service IA n'est pas démarré.",
      failed: 'Le classement a échoué.',
    });
    return subject;
  }

  /** Exécute du code Python approuvé par un administrateur (ai-service/app/python_runner.py). */
  runPython(code: string, timeout: number): Promise<PythonRun> {
    return this.call('/python/run', {
      body: JSON.stringify({ code, timeout }),
      contentType: 'application/json',
      timeoutMs: (timeout + 20) * 1000,
      down: "Le service IA n'est pas démarré : il exécute le code Python.",
      failed: "L'exécution n'a pas pu être lancée.",
    });
  }

  /** Version corrigée d'un code qui a échoué, rédigée par le modèle. */
  async fixPython(code: string, error: string, question: string): Promise<string> {
    const fixed = await this.call<{ code: string }>('/python/fix', {
      body: JSON.stringify({ code, error, question }),
      contentType: 'application/json',
      timeoutMs: GENERATE_TIMEOUT_MS,
      down: "Le service IA n'est pas démarré.",
      failed: "Le modèle n'a pas proposé de correction.",
    });
    return fixed.code;
  }

  /** Modèles proposés par un fournisseur en ligne. */
  listModels(headers: Record<string, string>): Promise<{ models: string[] }> {
    return this.call('/llm/models', { method: 'GET', headers, timeoutMs: 20_000, down: KEY_CHECK_DOWN, failed: KEY_CHECK_FAILED });
  }

  /** Pose une question au modèle choisi : échoue avec une explication si la clé ou le modèle ne convient pas. */
  checkModel(headers: Record<string, string>): Promise<{ vision: boolean }> {
    return this.call('/llm/check', { headers, timeoutMs: 150_000, down: KEY_CHECK_DOWN, failed: KEY_CHECK_FAILED });
  }

  private async call<T>(
    path: string,
    options: {
      method?: 'GET';
      body?: BodyInit;
      contentType?: string;
      headers?: Record<string, string>;
      timeoutMs: number;
      down: string;
      failed: string;
    },
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.aiUrl + path, {
        method: options.method ?? 'POST',
        headers: {
          ...(options.contentType && { 'Content-Type': options.contentType }),
          ...(options.headers ?? this.headers()),
        },
        body: options.body,
        signal: AbortSignal.timeout(options.timeoutMs),
      });
    } catch (err) {
      this.logger.warn(`Service IA injoignable (${(err as Error).message})`);
      throw new AiUnavailableError(options.down);
    }
    if (res.ok) return (await res.json()) as T;

    /* 422 et 503 portent une explication rédigée pour l'étudiant */
    const detail = await explanation(res);
    if (res.status === 503 && detail) throw new AiUnavailableError(detail);
    if (res.status === 422 && detail) throw new AiServiceError(detail);
    this.logger.warn(`Service IA : HTTP ${res.status} sur ${path.split('?')[0]}`);
    throw new AiServiceError(options.failed);
  }

  /** Modèles installés dans Ollama ; aucun s'il est arrêté. */
  async localModels(): Promise<string[]> {
    try {
      const res = await fetch(`${this.aiUrl}/llm/local-models`, { signal: AbortSignal.timeout(6000) });
      return res.ok ? ((await res.json()) as { models: string[] }).models : [];
    } catch {
      return [];
    }
  }

  /** Le modèle local peut-il rédiger ? */
  async isOllamaUp(): Promise<boolean> {
    try {
      const res = await fetch(`${this.aiUrl}/health`, { signal: AbortSignal.timeout(4000) });
      return res.ok && ((await res.json()) as { ollama?: boolean }).ollama === true;
    } catch {
      return false;
    }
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

  /** Pourquoi une image ne peut pas être lue ; undefined si elle peut l'être (ou s'il n'y en a pas). */
  private refuseImages(extras: AskExtras): string | undefined {
    if (!extras.images?.length) return undefined;
    if (this.mode !== 'live') return NO_MODEL_FOR_IMAGES;
    if (this.settings.online && !this.settings.describe().vision) return NO_VISION_ONLINE;
    return undefined;
  }

  private askBody(question: string, scope: string, history: ChatTurn[], stream: boolean, extras: AskExtras = {}): RagAskBody {
    const passages = this.candidates(question, scope, history);
    const courses = [...new Set(passages.map(p => p.documentId))];
    const textOf = (id: string) => this.db.data.passages.filter(p => p.documentId === id).map(p => p.text);
    const acronyms = Object.fromEntries(courses.map(id => [id, glossary(textOf(id))]));
    const settings = this.assistant.get();
    const options = {
      generalKnowledge: settings.generalKnowledge,
      webSearch: settings.webSearch,
      thinking: settings.thinking,
      rewriteFollowUps: settings.rewriteFollowUps,
      python: settings.python && extras.admin === true,
    };
    return { question, scope, passages, acronyms, history, stream, options, images: extras.images ?? [] };
  }

  /** Repli local : réponse extractive, diffusée mot à mot sur le même contrat. */
  private async *mockStream(question: string, scope: string, started: number, signal?: AbortSignal, fallback?: string): AsyncGenerator<RagEvent> {
    yield { event: 'status', data: { phase: 'writing', label: 'Rédaction de la réponse…', mode: 'mock' } };

    const answer = this.mockAnswer(question, scope);
    yield { event: 'sources', data: { sources: answer.sources, mode: 'mock' } };
    for (const text of chunkWords(answer.content, 4)) {
      if (signal?.aborted) return;
      yield { event: 'token', data: { text } };
    }

    yield { event: 'done', data: { mode: 'mock', usedMs: Date.now() - started, ...(fallback && { fallback }) } };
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
