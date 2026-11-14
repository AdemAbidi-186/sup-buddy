import { Injectable, Logger } from '@nestjs/common';
import { DbService } from '../storage/db.service';
import { Citation } from '../storage/db.types';

export interface RagAnswer {
  content: string;
  sources: Citation[];
  mode: 'live' | 'mock';
}

/* Mots trop fréquents (ou propres à la formulation d'une question) pour aider au classement.
   Comparés après suppression des accents. */
const STOP_WORDS = new Set(
  (
    'le la les un une des de du d l et ou en au aux a est sont etre ete que qui quoi quel quelle quels quelles ' +
    'comment pourquoi quand dont dans sur sous pour par avec sans entre vers selon apres avant chez ' +
    'ce cet cette ces se sa son ses leur leurs on il elle ils elles je tu nous vous me te moi lui eux y ne pas plus ' +
    'mais donc car alors ainsi aussi tres bien tout tous toute toutes peut faut faire fait avoir cela ca ' +
    'difference differences definition definir expliquer explique donner donne calculer calcule dire dit cours'
  ).split(' '),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(t => t.length > 1 && !STOP_WORDS.has(t));
}

/**
 * Client du service IA.
 *
 * - Mode « live » (RAG_MODE=live) : la question est transmise au service FastAPI
 *   (ai-service), qui reprendra le moteur RAG d'ASK.
 * - Mode « mock » (par défaut) : recherche par mots-clés (score de type BM25) dans
 *   les passages indexés, et réponse extractive citant le document et la page.
 *
 * Le mode mock sert aussi de repli si le service IA ne répond pas.
 */
@Injectable()
export class RagClientService {
  private readonly logger = new Logger(RagClientService.name);
  private readonly aiUrl = process.env.AI_SERVICE_URL ?? 'http://localhost:8000';
  readonly mode: 'live' | 'mock' = process.env.RAG_MODE === 'live' ? 'live' : 'mock';

  constructor(private readonly db: DbService) {}

  async ask(question: string, scope: string): Promise<RagAnswer> {
    if (this.mode === 'live') {
      try {
        const res = await fetch(`${this.aiUrl}/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question, scope }),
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

  async isAiServiceUp(): Promise<boolean> {
    try {
      const res = await fetch(`${this.aiUrl}/health`, { signal: AbortSignal.timeout(1500) });
      return res.ok;
    } catch {
      return false;
    }
  }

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
    const df = new Map(terms.map(t => [t, tokenized.filter(tok => tok.includes(t)).length]));
    const k1 = 1.4;
    const b = 0.75;

    return pool
      .map((passage, i) => {
        const tokens = tokenized[i];
        const score = terms.reduce((sum, term) => {
          const tf = tokens.filter(t => t === term).length;
          if (!tf) return sum;
          const idf = Math.log(1 + (pool.length - df.get(term)! + 0.5) / (df.get(term)! + 0.5));
          return sum + (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * tokens.length) / avgLen));
        }, 0);
        return { passage, document: docs.get(passage.documentId)!, score };
      })
      .filter(r => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  private mockAnswer(question: string, scope: string): RagAnswer {
    const hits = this.search(question, scope, 2);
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
