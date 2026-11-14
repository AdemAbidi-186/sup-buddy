import { HttpErrorResponse } from '@angular/common/http';

/* En développement, /api est relayé vers http://localhost:3000 par proxy.conf.json */
export const API_URL = '/api';

/* Extrait un message lisible d'une erreur de l'API NestJS */
export function apiErrorMessage(err: unknown, fallback = 'Une erreur est survenue.'): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return "Le serveur est injoignable. Vérifiez que l'API est démarrée.";
    const message = err.error?.message;
    if (Array.isArray(message)) return message[0];
    if (typeof message === 'string') return message;
  }
  return fallback;
}
