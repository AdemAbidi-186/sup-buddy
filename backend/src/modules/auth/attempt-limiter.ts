import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60_000;

/**
 * Limite les essais de mot de passe : 5 par quart d'heure, puis attente.
 * En mémoire : un redémarrage remet les compteurs à zéro, ce qui suffit pour une seule instance de l'API.
 */
@Injectable()
export class AttemptLimiter {
  private readonly attempts = new Map<string, { count: number; until: number }>();

  /** Compte l'essai avant la vérification, pour que des essais simultanés soient tous comptés. */
  take(key: string) {
    const now = Date.now();
    for (const [k, a] of this.attempts) if (a.until <= now) this.attempts.delete(k);

    const attempt = this.attempts.get(key) ?? { count: 0, until: now + WINDOW_MS };
    if (attempt.count >= MAX_ATTEMPTS) {
      const minutes = Math.ceil((attempt.until - now) / 60_000);
      throw new HttpException(
        `Trop d'essais. Réessayez dans ${minutes} minute${minutes > 1 ? 's' : ''}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    attempt.count++;
    this.attempts.set(key, attempt);
  }

  /** Bon mot de passe : les essais ratés sont oubliés. */
  clear(key: string) {
    this.attempts.delete(key);
  }
}
