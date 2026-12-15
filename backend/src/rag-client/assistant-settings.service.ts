import { Injectable, Logger } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DbService } from '../storage/db.service';

/** Réglages de l'assistant, comme la fenêtre Settings d'ASK ; modifiés par l'administration. */
export interface AssistantSettings {
  /* Hors des cours : réponse de culture générale, signalée comme telle */
  generalKnowledge: boolean;
  /* Hors des cours : recherche sur Wikipédia (seule la question part) */
  webSearch: boolean;
  /* Laisser un modèle qui raisonne le faire avant de répondre : plus lent */
  thinking: boolean;
  /* Réécrire une question de suivi (« et ses avantages ? ») avant la recherche */
  rewriteFollowUps: boolean;
  /* Modèle Ollama ; vide : LLM_MODEL du .env */
  localModel: string;
  /* Durée pendant laquelle Ollama garde le modèle chargé */
  keepAlive: string;
  /* Lire les pages scannées avec le modèle */
  readScans: boolean;
  /* Exécution du code Python proposé par l'assistant, par les administrateurs seulement */
  python: boolean;
  pythonTimeout: number;
  pythonAutoFix: boolean;
}

export const DEFAULT_SETTINGS: AssistantSettings = {
  generalKnowledge: true,
  webSearch: true,
  thinking: false,
  rewriteFollowUps: true,
  localModel: '',
  keepAlive: '30m',
  readScans: true,
  python: false,
  pythonTimeout: 30,
  pythonAutoFix: true,
};

/* Seules les valeurs modifiées sont gardées : un défaut changé dans une nouvelle version s'applique */
@Injectable()
export class AssistantSettingsService {
  private readonly logger = new Logger(AssistantSettingsService.name);
  private readonly file: string;
  private changed: Partial<AssistantSettings> = {};

  constructor(db: DbService) {
    this.file = join(db.dataDir, 'assistant-settings.json');
    if (!existsSync(this.file)) return;
    try {
      const stored = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, unknown>;
      this.changed = Object.fromEntries(
        Object.entries(stored).filter(([key, value]) => key in DEFAULT_SETTINGS && typeof value === typeof DEFAULT_SETTINGS[key as keyof AssistantSettings]),
      );
    } catch (err) {
      this.logger.warn(`Réglages de l'assistant illisibles (${(err as Error).message}) : valeurs par défaut`);
    }
  }

  get(): AssistantSettings {
    return { ...DEFAULT_SETTINGS, ...this.changed };
  }

  update(values: Partial<AssistantSettings>): AssistantSettings {
    /* Un champ absent du formulaire arrive comme undefined : il garde sa valeur */
    const given = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
    const next = { ...this.get(), ...given };
    this.changed = Object.fromEntries(
      Object.entries(next).filter(([key, value]) => value !== DEFAULT_SETTINGS[key as keyof AssistantSettings]),
    );
    mkdirSync(join(this.file, '..'), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.changed, null, 1));
    return this.get();
  }

  /** En-têtes lus par le service IA (ai-service/app/ollama.py) : modèle local et durée de chargement. */
  headers(): Record<string, string> {
    const { localModel, keepAlive } = this.get();
    return { ...(localModel && { 'X-Local-Model': localModel }), 'X-Keep-Alive': keepAlive };
  }
}
