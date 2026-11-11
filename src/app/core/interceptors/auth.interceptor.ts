import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const user = authService.currentUser();

  // Si l'utilisateur est connecté, on injecte un jeton fictif (ou réel) dans les en-têtes HTTP
  if (user) {
    const authReq = req.clone({
      setHeaders: {
        Authorization: `Bearer mock-jwt-token-for-${user.id}`
      }
    });
    return next(authReq);
  }

  return next(req);
};