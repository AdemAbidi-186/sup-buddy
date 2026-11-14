import { Injectable } from '@nestjs/common';
import { DbService } from '../../storage/db.service';
import { UsersService } from '../users/users.service';

const DAY_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const DAY_MS = 86_400_000;

export type MasteryStatus = 'mastered' | 'review_needed' | 'critical';

export function masteryStatus(pct: number): MasteryStatus {
  return pct >= 80 ? 'mastered' : pct >= 55 ? 'review_needed' : 'critical';
}

@Injectable()
export class ProgressService {
  constructor(
    private readonly db: DbService,
    private readonly users: UsersService,
  ) {}

  stats(userId: string) {
    const { activity, quizAttempts, flashcards } = this.db.data;
    const mine = activity.filter(a => a.userId === userId);
    const attempts = quizAttempts.filter(a => a.userId === userId);
    const since30 = new Date(Date.now() - 30 * DAY_MS).toISOString();
    const now = new Date().toISOString();

    /* Minutes par jour sur les 7 derniers jours (aujourd'hui en dernier) */
    const weeklyActivity = Array.from({ length: 7 }, (_, i) => {
      const day = new Date(Date.now() - (6 - i) * DAY_MS);
      const key = day.toDateString();
      return {
        day: DAY_LABELS[day.getDay()],
        minutes: mine.filter(a => new Date(a.at).toDateString() === key).reduce((n, a) => n + a.minutes, 0),
      };
    });

    const concepts = this.concepts(userId);
    return {
      streakDays: this.users.get(userId).streakDays,
      studyTimeHours: Math.round((mine.filter(a => a.at >= since30).reduce((n, a) => n + a.minutes, 0) / 60) * 10) / 10,
      completedQuizzes: mine.filter(a => a.type === 'quiz' || a.type === 'exam').length,
      averageScore: attempts.length ? Math.round((attempts.filter(a => a.correct).length / attempts.length) * 100) : 0,
      questionsAnswered: attempts.length,
      dueFlashcards: flashcards.filter(c => c.userId === userId && c.dueDate <= now).length,
      weeklyActivity,
      concepts,
      weakPoints: concepts.filter(c => c.status !== 'mastered').slice(0, 4),
      recentActivity: [...mine].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5),
    };
  }

  /* Maîtrise par notion = taux de bonnes réponses aux questions de cette notion */
  concepts(userId: string) {
    const questions = new Map(this.db.data.quizQuestions.map(q => [q.id, q]));
    const byTopic = new Map<string, { subject: string; topic: string; ok: number; total: number }>();
    for (const a of this.db.data.quizAttempts.filter(x => x.userId === userId)) {
      const q = questions.get(a.questionId);
      if (!q) continue;
      const key = `${q.subject}::${q.topic}`;
      const entry = byTopic.get(key) ?? { subject: q.subject, topic: q.topic, ok: 0, total: 0 };
      entry.total++;
      if (a.correct) entry.ok++;
      byTopic.set(key, entry);
    }
    return [...byTopic.values()]
      .map(e => {
        const masteryPercentage = Math.round((e.ok / e.total) * 100);
        return { subject: e.subject, topic: e.topic, attempts: e.total, masteryPercentage, status: masteryStatus(masteryPercentage) };
      })
      .sort((a, b) => a.masteryPercentage - b.masteryPercentage);
  }

  /* Carte du cours : toutes les notions de chaque matière, travaillées ou non */
  courseMap(userId: string) {
    const known = new Map(this.concepts(userId).map(c => [`${c.subject}::${c.topic}`, c]));
    return this.db.data.subjects.map(s => {
      const topics = [...new Set(this.db.data.quizQuestions.filter(q => q.subject === s.name).map(q => q.topic))];
      return {
        subject: s.name,
        color: s.color,
        topics: topics.map(topic => known.get(`${s.name}::${topic}`) ?? { subject: s.name, topic, attempts: 0, masteryPercentage: 0, status: 'not_started' as const }),
      };
    });
  }

  history(userId: string, type?: string, q?: string) {
    const query = q?.toLowerCase().trim();
    return this.db.data.activity
      .filter(a => a.userId === userId)
      .filter(a => !type || a.type === type)
      .filter(a => !query || a.label.toLowerCase().includes(query))
      .sort((a, b) => b.at.localeCompare(a.at));
  }
}
