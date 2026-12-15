import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DbService } from '../storage/db.service';

interface Provider {
  id: string;
  name: string;
  url: string;
  /* Page où créer une clé */
  keyPage?: string;
}

/* Liste fermée : une adresse libre permettrait d'envoyer la clé enregistrée n'importe où */
const PROVIDERS: Provider[] = [
  { id: 'gemini', name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', keyPage: 'https://aistudio.google.com/apikey' },
  { id: 'openai', name: 'OpenAI', url: 'https://api.openai.com/v1', keyPage: 'https://platform.openai.com/api-keys' },
  { id: 'mistral', name: 'Mistral', url: 'https://api.mistral.ai/v1', keyPage: 'https://console.mistral.ai/api-keys' },
  { id: 'groq', name: 'Groq', url: 'https://api.groq.com/openai/v1', keyPage: 'https://console.groq.com/keys' },
  { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai/api/v1', keyPage: 'https://openrouter.ai/settings/keys' },
];

export interface AiCredentials {
  provider: string;
  apiKey: string;
  model: string;
  /* Le modèle lit-il les images, donc les pages scannées ? */
  vision: boolean;
}

/**
 * Choix de l'IA : le modèle local (Ollama) par défaut, ou un fournisseur en ligne avec une clé API.
 *
 * La clé reste dans `data/ai-settings.json`, à part de la base et hors du dépôt. Elle n'est jamais
 * renvoyée au site, et le service IA la reçoit à chaque requête sans la garder.
 */
@Injectable()
export class AiSettingsService {
  private readonly logger = new Logger(AiSettingsService.name);
  private readonly file: string;
  /* Un serveur au même format (LM Studio, vLLM, serveur de l'école) se déclare dans le .env */
  readonly providers: Provider[] = process.env.LLM_API_URL
    ? [...PROVIDERS, { id: 'custom', name: 'Serveur défini dans .env', url: process.env.LLM_API_URL.replace(/\/+$/, '') }]
    : PROVIDERS;
  private saved?: AiCredentials;

  constructor(db: DbService) {
    this.file = join(db.dataDir, 'ai-settings.json');
    if (!existsSync(this.file)) return;
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8')) as AiCredentials;
      if (this.provider(saved.provider) && saved.apiKey && saved.model) this.saved = saved;
      else this.logger.warn('Réglages de l’IA ignorés : fournisseur inconnu ou incomplet');
    } catch (err) {
      this.logger.warn(`Réglages de l'IA illisibles (${(err as Error).message}) : modèle local utilisé`);
    }
  }

  /** Vrai si un fournisseur en ligne remplace le modèle local. */
  get online(): boolean {
    return !!this.saved;
  }

  describe() {
    return {
      provider: this.saved?.provider ?? 'local',
      model: this.saved?.model ?? '',
      vision: this.saved?.vision ?? true,
      keyHint: this.saved ? `…${this.saved.apiKey.slice(-4)}` : '',
      providers: this.providers.map(({ id, name, keyPage }) => ({ id, name, keyPage })),
    };
  }

  /** En-têtes attendus par le service IA (ai-service/app/remote.py) ; aucun pour le modèle local. */
  headers(credentials: Pick<AiCredentials, 'provider' | 'apiKey' | 'model'> | undefined = this.saved): Record<string, string> {
    if (!credentials) return {};
    return {
      'X-LLM-Url': this.provider(credentials.provider)!.url,
      'X-LLM-Key': credentials.apiKey,
      'X-LLM-Model': credentials.model,
    };
  }

  /** Clé saisie, ou clé déjà enregistrée pour ce même fournisseur (jamais pour un autre). */
  resolve(provider: string, apiKey?: string, model = ''): Pick<AiCredentials, 'provider' | 'apiKey' | 'model'> {
    if (!this.provider(provider)) throw new BadRequestException("Fournisseur d'IA inconnu");
    const key = apiKey?.trim() || (this.saved?.provider === provider ? this.saved.apiKey : '');
    if (!key) throw new BadRequestException('Saisissez la clé API de ce fournisseur');
    return { provider, apiKey: key, model };
  }

  save(credentials: AiCredentials) {
    mkdirSync(join(this.file, '..'), { recursive: true });
    writeFileSync(this.file, JSON.stringify(credentials, null, 1), { mode: 0o600 });
    chmodSync(this.file, 0o600);
    this.saved = credentials;
  }

  /** Retour au modèle local ; la clé est effacée du disque. */
  clear() {
    rmSync(this.file, { force: true });
    this.saved = undefined;
  }

  private provider(id: string) {
    return this.providers.find(p => p.id === id);
  }
}
