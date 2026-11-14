import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from './api';

describe('apiErrorMessage', () => {
  it('reprend le premier message de validation renvoyé par NestJS', () => {
    const err = new HttpErrorResponse({ status: 400, error: { message: ['Adresse e-mail invalide', 'Mot de passe trop court'] } });
    expect(apiErrorMessage(err)).toBe('Adresse e-mail invalide');
  });

  it('reprend un message simple', () => {
    const err = new HttpErrorResponse({ status: 409, error: { message: 'Un compte existe déjà avec cette adresse' } });
    expect(apiErrorMessage(err)).toBe('Un compte existe déjà avec cette adresse');
  });

  it("signale un serveur injoignable", () => {
    expect(apiErrorMessage(new HttpErrorResponse({ status: 0 }))).toContain('injoignable');
  });

  it('utilise le message par défaut sinon', () => {
    expect(apiErrorMessage(new Error('x'), 'Oups')).toBe('Oups');
  });
});
