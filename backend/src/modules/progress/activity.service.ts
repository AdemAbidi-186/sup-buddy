import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DbService } from '../../storage/db.service';
import { ActivityRecord } from '../../storage/db.types';
import { UsersService } from '../users/users.service';

/* Journal d'activité : alimente le temps d'étude, la courbe hebdomadaire et l'historique */
@Injectable()
export class ActivityService {
  constructor(
    private readonly db: DbService,
    private readonly users: UsersService,
  ) {}

  log(userId: string, type: ActivityRecord['type'], label: string, minutes: number) {
    this.db.data.activity.push({ id: randomUUID(), userId, type, label, minutes, at: new Date().toISOString() });
    this.users.touch(userId);
    this.db.save();
  }
}
