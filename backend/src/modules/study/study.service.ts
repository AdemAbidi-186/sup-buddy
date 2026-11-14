import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { RagClientService } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';
import { QuizQuestionRecord } from '../../storage/db.types';
import { ActivityService } from '../progress/activity.service';
import { sm2 } from './sm2';

/* Les questions envoyées au navigateur ne contiennent pas la bonne réponse */
const hideAnswer = ({ correctAnswerIndex, explanation, ...q }: QuizQuestionRecord) => q;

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

  answer(userId: string, questionId: string, answerIndex: number) {
    const q = this.question(questionId);
    const correct = q.correctAnswerIndex === answerIndex;
    this.db.data.quizAttempts.push({ id: randomUUID(), userId, questionId, correct, answeredAt: new Date().toISOString() });
    this.db.save();
    return { correct, correctAnswerIndex: q.correctAnswerIndex, explanation: q.explanation, sourceDoc: q.sourceDoc, sourcePage: q.sourcePage };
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
      return { questionId: q.id, question: q.question, options: q.options, answerIndex: a.answerIndex, correctAnswerIndex: q.correctAnswerIndex, correct, explanation: q.explanation, sourceDoc: q.sourceDoc, sourcePage: q.sourcePage };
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
      .map(({ userId: _, ...c }) => c);
  }

  createFlashcard(userId: string, card: { subject: string; front: string; back: string }) {
    const record = { id: randomUUID(), userId, ...card, easiness: 2.5, interval: 0, repetitions: 0, dueDate: new Date().toISOString() };
    this.db.data.flashcards.push(record);
    this.db.save();
    const { userId: _, ...c } = record;
    return c;
  }

  review(userId: string, id: string, grade: number) {
    const card = this.db.data.flashcards.find(c => c.id === id && c.userId === userId);
    if (!card) throw new NotFoundException('Carte introuvable');
    Object.assign(card, sm2(card, grade));
    card.dueDate = new Date(Date.now() + card.interval * 86_400_000).toISOString();
    this.activity.log(userId, 'flashcard', `Révision : ${card.front}`, 1);
    const { userId: _, ...c } = card;
    return c;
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

  private question(id: string) {
    const q = this.db.data.quizQuestions.find(x => x.id === id);
    if (!q) throw new NotFoundException('Question introuvable');
    return q;
  }
}
