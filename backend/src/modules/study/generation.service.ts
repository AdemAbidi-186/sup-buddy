import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AiServiceError, GeneratedItems, RagClientService, SourcePassage } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';
import { FlashcardRecord, PassageRecord, QuizQuestionRecord } from '../../storage/db.types';
import { hideAnswer } from './study.service';

export interface GenerationRequest {
  kind: 'quiz' | 'flashcards';
  count: number;
  subject: string;
  /* Absent : toute la matière */
  documentId?: string;
  topic: string;
}

type PublicQuestion = ReturnType<typeof hideAnswer>;
type PublicCard = Omit<FlashcardRecord, 'userId'>;

interface Job {
  id: string;
  userId: string;
  status: 'running' | 'done' | 'error';
  message?: string;
  questions: PublicQuestion[];
  cards: PublicCard[];
}

/* Sous cette taille, un passage est souvent un titre ou un sommaire */
const MIN_PASSAGE_LENGTH = 200;
/* Le service IA travaille par lots de 6 passages pour 5 éléments ; 2 lots de réserve */
const passagesNeeded = (count: number) => (Math.ceil(count / 5) + 2) * 6;
/* Un résultat reste consultable 10 minutes ; les exercices, eux, sont déjà enregistrés */
const JOB_TTL_MS = 10 * 60_000;

/** Génère QCM et flashcards en arrière-plan à partir des passages d'un cours ou d'une matière. */
@Injectable()
export class GenerationService {
  private readonly logger = new Logger(GenerationService.name);
  private readonly jobs = new Map<string, Job>();

  constructor(
    private readonly db: DbService,
    private readonly rag: RagClientService,
  ) {}

  start(userId: string, request: GenerationRequest) {
    if ([...this.jobs.values()].some(j => j.userId === userId && j.status === 'running')) {
      throw new ConflictException('Une génération est déjà en cours. Attendez qu’elle se termine.');
    }
    const passages = this.pickPassages(request);
    const job: Job = { id: randomUUID(), userId, status: 'running', questions: [], cards: [] };
    this.jobs.set(job.id, job);
    void this.run(job, request, passages);
    return toPublic(job);
  }

  status(userId: string, id: string) {
    const job = this.jobs.get(id);
    if (!job || job.userId !== userId) throw new NotFoundException('Génération introuvable');
    return toPublic(job);
  }

  private async run(job: Job, request: GenerationRequest, passages: SourcePassage[]) {
    try {
      const { quizQuestions, flashcards } = this.db.data;
      const inSubject = quizQuestions.filter(q => q.subject === request.subject);
      const items = await this.rag.generate({
        kind: request.kind,
        count: request.count,
        topic: request.topic,
        passages,
        knownTopics: [...new Set(inSubject.map(q => q.topic))].slice(-40),
        avoid: (request.kind === 'quiz'
          ? inSubject.map(q => q.question)
          : flashcards.filter(c => c.userId === job.userId && c.subject === request.subject).map(c => c.front)
        ).slice(-200),
      });
      this.store(job, request, items);
      job.status = 'done';
    } catch (err) {
      if (!(err instanceof AiServiceError)) this.logger.error(`Génération ${job.id} : ${(err as Error).message}`);
      job.status = 'error';
      job.message = err instanceof AiServiceError ? err.message : 'La génération a échoué. Réessayez.';
    }
    setTimeout(() => this.jobs.delete(job.id), JOB_TTL_MS).unref();
  }

  private store(job: Job, { subject }: GenerationRequest, items: GeneratedItems) {
    /* Un cours supprimé pendant la génération ne doit plus être cité */
    const documents = new Set(this.db.data.documents.map(d => d.id));

    for (const q of items.questions) {
      if (!documents.has(q.documentId)) continue;
      const record: QuizQuestionRecord = {
        id: randomUUID(),
        subject,
        topic: q.topic,
        question: q.question,
        options: q.options,
        correctAnswerIndex: q.correctAnswerIndex,
        explanation: q.explanation,
        sourceDoc: q.documentName,
        sourcePage: q.pageNumber,
        documentId: q.documentId,
        createdBy: job.userId,
      };
      this.db.data.quizQuestions.push(record);
      job.questions.push(hideAnswer(record));
    }

    for (const c of items.cards) {
      const card: PublicCard = {
        id: randomUUID(),
        subject,
        front: c.front,
        back: c.back,
        documentId: c.documentId,
        sourceDoc: c.documentName,
        sourcePage: c.pageNumber,
        easiness: 2.5,
        interval: 0,
        repetitions: 0,
        dueDate: new Date().toISOString(),
      };
      this.db.data.flashcards.push({ userId: job.userId, ...card });
      job.cards.push(card);
    }
    this.db.save();
  }

  /** Passages de la notion demandée, sinon répartis du début à la fin des cours. */
  private pickPassages({ subject, documentId, topic, count }: GenerationRequest): SourcePassage[] {
    const documents = new Map(
      this.db.data.documents
        .filter(d => d.status === 'indexed' && d.subject === subject && (!documentId || d.id === documentId))
        .map(d => [d.id, d.title]),
    );
    if (!documents.size) throw new BadRequestException("Aucun cours lu dans cette sélection : importez d'abord un cours dans « Mes cours ».");

    const limit = passagesNeeded(count);
    let picked: PassageRecord[];
    if (topic) {
      picked = this.rag.search(topic, documentId ?? subject, limit).map(hit => hit.passage);
      if (!picked.length) throw new BadRequestException(`Aucun passage ne parle de « ${topic} » dans cette sélection.`);
    } else {
      const all = this.db.data.passages.filter(p => documents.has(p.documentId));
      const long = all.filter(p => p.text.length >= MIN_PASSAGE_LENGTH);
      picked = spread(long.length ? long : all, limit);
    }
    return picked.map(p => ({ documentId: p.documentId, documentName: documents.get(p.documentId)!, pageNumber: p.page, text: p.text }));
  }
}

const toPublic = ({ userId: _, ...job }: Job) => job;

/**
 * `limit` éléments répartis sur toute la liste, tirés au hasard dans chaque tranche :
 * deux générations sur le même cours ne posent pas les mêmes questions. L'ordre est ensuite
 * entrelacé pour que chaque lot de 6 couvre tout le cours, et pas seulement son début.
 */
export function spread<T>(items: T[], limit: number, random = Math.random): T[] {
  const size = Math.min(limit, items.length);
  /* Bornes entières : deux tranches voisines ne partagent aucun élément */
  const start = (i: number) => Math.floor((i * items.length) / size);
  const picked = Array.from({ length: size }, (_, i) => items[start(i) + Math.floor(random() * (start(i + 1) - start(i)))]);
  const lots = Math.ceil(size / 6);
  return Array.from({ length: lots }, (_, lot) => picked.filter((_, i) => i % lots === lot)).flat();
}
