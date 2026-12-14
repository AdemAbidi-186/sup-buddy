import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { RagClientService } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';
import { FlashcardRecord, QuizQuestionRecord } from '../../storage/db.types';
import { ActivityService } from '../progress/activity.service';
import { sm2 } from './sm2';

/* Les questions envoyées au navigateur ne contiennent pas la bonne réponse */
export const hideAnswer = ({ correctAnswerIndex, explanation, createdBy, documentId, ...q }: QuizQuestionRecord) => q;

/* La banque est partagée : on ne retire que ses propres questions, sauf l'administration */
const canRemove = (user: AuthUser, q: QuizQuestionRecord) => !!q.createdBy && (q.createdBy === user.sub || user.role === 'admin');

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

@Injectable()
export class StudyService {
  constructor(
    private readonly db: DbService,
    private readonly rag: RagClientService,
    private readonly activity: ActivityService,
  ) {}

  /* ---------- Quiz ---------- */

  quiz(subject: string | undefined, count: number) {
    const pool = this.db.data.quizQuestions.filter(q => !subject || q.subject === subject);
    return shuffle(pool).slice(0, count).map(hideAnswer);
  }

  answer(user: AuthUser, questionId: string, answerIndex: number) {
    const q = this.question(questionId);
    const correct = q.correctAnswerIndex === answerIndex;
    this.db.data.quizAttempts.push({ id: randomUUID(), userId: user.sub, questionId, correct, answeredAt: new Date().toISOString() });
    this.db.save();
    return {
      correct,
      correctAnswerIndex: q.correctAnswerIndex,
      explanation: q.explanation,
      sourceDoc: q.sourceDoc,
      sourcePage: q.sourcePage,
      documentId: this.sourceId(q),
      removable: canRemove(user, q),
    };
  }

  /* Retire une question générée fausse ou mal posée, avec les réponses qui y ont été données */
  removeQuestion(user: AuthUser, questionId: string) {
    if (!canRemove(user, this.question(questionId))) throw new ForbiddenException('Vous ne pouvez retirer que les questions que vous avez générées');
    this.db.data.quizQuestions = this.db.data.quizQuestions.filter(q => q.id !== questionId);
    this.db.data.quizAttempts = this.db.data.quizAttempts.filter(a => a.questionId !== questionId);
    this.db.save();
  }

  finishQuiz(userId: string, subject: string | undefined, score: number, total: number) {
    this.activity.log(userId, 'quiz', `Quiz ${subject ?? 'toutes matières'} : ${score}/${total}`, Math.max(2, total * 2));
  }

  /* ---------- Examen blanc ---------- */

  exam(subject: string | undefined, count: number) {
    const questions = this.quiz(subject, count);
    return { id: randomUUID(), subject: subject ?? 'Toutes matières', durationMinutes: questions.length * 2, questions };
  }

  submitExam(userId: string, subject: string, answers: Array<{ questionId: string; answerIndex: number | null }>, minutes: number) {
    const details = answers.map(a => {
      const q = this.question(a.questionId);
      const correct = a.answerIndex === q.correctAnswerIndex;
      this.db.data.quizAttempts.push({ id: randomUUID(), userId, questionId: q.id, correct, answeredAt: new Date().toISOString() });
      return { questionId: q.id, question: q.question, options: q.options, answerIndex: a.answerIndex, correctAnswerIndex: q.correctAnswerIndex, correct, explanation: q.explanation, sourceDoc: q.sourceDoc, sourcePage: q.sourcePage, documentId: this.sourceId(q) };
    });
    const score = details.filter(d => d.correct).length;
    const grade = details.length ? Math.round((score / details.length) * 200) / 10 : 0;
    this.activity.log(userId, 'exam', `Examen blanc ${subject} : ${grade}/20`, Math.max(1, Math.round(minutes)));
    return { score, total: details.length, grade, details };
  }

  /* ---------- Flashcards ---------- */

  flashcards(userId: string, dueOnly: boolean) {
    const now = new Date().toISOString();
    return this.db.data.flashcards
      .filter(c => c.userId === userId && (!dueOnly || c.dueDate <= now))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map(c => this.publicCard(c));
  }

  createFlashcard(userId: string, card: { subject: string; front: string; back: string }) {
    const record: FlashcardRecord = { id: randomUUID(), userId, ...card, easiness: 2.5, interval: 0, repetitions: 0, dueDate: new Date().toISOString() };
    this.db.data.flashcards.push(record);
    this.db.save();
    return this.publicCard(record);
  }

  review(userId: string, id: string, grade: number) {
    const card = this.db.data.flashcards.find(c => c.id === id && c.userId === userId);
    if (!card) throw new NotFoundException('Carte introuvable');
    Object.assign(card, sm2(card, grade));
    card.dueDate = new Date(Date.now() + card.interval * 86_400_000).toISOString();
    this.activity.log(userId, 'flashcard', `Révision : ${card.front}`, 1);
    return this.publicCard(card);
  }

  removeFlashcard(userId: string, id: string) {
    const before = this.db.data.flashcards.length;
    this.db.data.flashcards = this.db.data.flashcards.filter(c => !(c.id === id && c.userId === userId));
    if (this.db.data.flashcards.length === before) throw new NotFoundException('Carte introuvable');
    this.db.save();
  }

  /* ---------- Fiche de synthèse et résolution ---------- */

  summary(documentId: string) {
    const doc = this.db.data.documents.find(d => d.id === documentId);
    if (!doc) throw new NotFoundException('Document introuvable');
    if (doc.status !== 'indexed') throw new BadRequestException("Le document n'est pas encore indexé");
    const passages = this.db.data.passages.filter(p => p.documentId === documentId).sort((a, b) => a.page - b.page);
    return {
      documentId,
      title: doc.title,
      subject: doc.subject,
      /* Fiche extractive : la première phrase de chaque passage, avec sa page */
      points: passages.map(p => ({ page: p.page, text: p.text.split(/(?<=[.!?])\s/)[0] })),
    };
  }

  async solve(userId: string, question: string, scope: string) {
    const answer = await this.rag.ask(question, scope);
    this.activity.log(userId, 'exam', 'Résolution guidée', 5);
    return answer;
  }

  private publicCard({ userId: _, ...card }: FlashcardRecord) {
    return { ...card, documentId: this.sourceId(card) };
  }

  /* Cours à ouvrir pour une source. Les questions de départ ne connaissent que le titre : parmi les
     cours du même nom, on prend celui qui contient la page citée. Absent si le cours a été supprimé. */
  private sourceId({ documentId, sourceDoc, sourcePage }: { documentId?: string; sourceDoc?: string; sourcePage?: number }) {
    if (documentId) return this.db.data.documents.some(d => d.id === documentId) ? documentId : undefined;
    const sameTitle = this.db.data.documents.filter(d => d.title === sourceDoc);
    const withPage = sameTitle.find(d => this.db.data.passages.some(p => p.documentId === d.id && p.page === sourcePage));
    return (withPage ?? sameTitle[0])?.id;
  }

  private question(id: string) {
    const q = this.db.data.quizQuestions.find(x => x.id === id);
    if (!q) throw new NotFoundException('Question introuvable');
    return q;
  }
}
