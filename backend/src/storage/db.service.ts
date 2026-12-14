import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { Database } from './db.types';
import { buildSeed } from './seed';

/**
 * Stockage minimal : la base vit en mémoire et est réécrite dans un fichier JSON
 * après chaque modification. Suffisant pour la démo ; la migration vers PostgreSQL
 * ne touchera que ce service.
 */
@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  readonly dataDir = process.env.DATA_DIR || join(process.cwd(), 'data');
  private readonly file = join(this.dataDir, 'db.json');
  private timer?: NodeJS.Timeout;
  readonly data: Database;

  constructor() {
    if (existsSync(this.file)) {
      this.data = JSON.parse(readFileSync(this.file, 'utf8')) as Database;
    } else {
      this.data = buildSeed();
      this.flush();
      this.logger.log(`Base initialisée avec les données de démonstration : ${this.file}`);
    }
  }

  /* Regroupe les écritures rapprochées en une seule */
  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 100);
  }

  flush() {
    clearTimeout(this.timer);
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.data, null, 1));
  }

  onModuleDestroy() {
    this.flush();
  }
}
