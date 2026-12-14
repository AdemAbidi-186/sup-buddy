import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DbService } from '../../storage/db.service';
import { Role, UserRecord } from '../../storage/db.types';
import { STARTER_DECK } from '../../storage/seed';

export type PublicUser = Omit<UserRecord, 'passwordHash' | 'sessionsValidFrom'>;

@Injectable()
export class UsersService {
  constructor(private readonly db: DbService) {}

  toPublic({ passwordHash, sessionsValidFrom, ...user }: UserRecord): PublicUser {
    return user;
  }

  findByEmail(email: string) {
    return this.db.data.users.find(u => u.email === email.toLowerCase());
  }

  get(id: string) {
    const user = this.db.data.users.find(u => u.id === id);
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    return user;
  }

  create(fullName: string, email: string, passwordHash: string, role: Role = 'student') {
    const now = new Date().toISOString();
    const user: UserRecord = {
      id: randomUUID(),
      fullName,
      email: email.toLowerCase(),
      passwordHash,
      role,
      createdAt: now,
      lastActiveAt: now,
      streakDays: 1,
    };
    this.db.data.users.push(user);
    /* Chaque nouveau compte reçoit le paquet de cartes de départ */
    this.db.data.flashcards.push(
      ...STARTER_DECK.map(c => ({
        id: randomUUID(),
        userId: user.id,
        ...c,
        easiness: 2.5,
        interval: 0,
        repetitions: 0,
        dueDate: now,
      })),
    );
    this.db.save();
    return user;
  }

  update(id: string, changes: Partial<Pick<UserRecord, 'fullName' | 'role' | 'passwordHash' | 'sessionsValidFrom'>>) {
    const user = this.get(id);
    Object.assign(user, changes);
    this.db.save();
    return user;
  }

  /* Supprime le compte et toutes ses données personnelles */
  remove(id: string) {
    this.get(id);
    const d = this.db.data;
    d.users = d.users.filter(u => u.id !== id);
    d.conversations = d.conversations.filter(c => c.userId !== id);
    d.flashcards = d.flashcards.filter(c => c.userId !== id);
    d.quizAttempts = d.quizAttempts.filter(a => a.userId !== id);
    d.activity = d.activity.filter(a => a.userId !== id);
    /* Ses questions générées restent dans la banque commune, sans son identité */
    for (const q of d.quizQuestions) if (q.createdBy === id) delete q.createdBy;
    this.db.save();
  }

  /* Met à jour la série de jours consécutifs à la première activité de la journée */
  touch(id: string) {
    const user = this.get(id);
    const last = new Date(user.lastActiveAt).toDateString();
    if (last !== new Date().toDateString()) {
      const yesterday = new Date(Date.now() - 86_400_000).toDateString();
      user.streakDays = last === yesterday ? user.streakDays + 1 : 1;
    }
    user.lastActiveAt = new Date().toISOString();
    this.db.save();
  }
}
