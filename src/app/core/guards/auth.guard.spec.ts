import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { signal } from '@angular/core';
import { AuthService } from '../services/auth';
import { adminGuard, authGuard, guestGuard } from './auth.guard';

describe('gardes de navigation', () => {
  const loggedIn = signal(false);
  const admin = signal(false);

  const run = (guard: typeof authGuard, url = '/dashboard') =>
    TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
  const serialize = (result: unknown) => TestBed.inject(Router).serializeUrl(result as UrlTree);

  beforeEach(() => {
    loggedIn.set(false);
    admin.set(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { isLoggedIn: loggedIn, isAdmin: admin } }],
    });
  });

  it('renvoie un visiteur vers la connexion en gardant la page demandée', () => {
    expect(serialize(run(authGuard, '/study?tab=exam'))).toBe('/login?returnUrl=%2Fstudy%3Ftab%3Dexam');
  });

  it('laisse passer un utilisateur connecté', () => {
    loggedIn.set(true);
    expect(run(authGuard)).toBe(true);
  });

  it("réserve l'administration aux administrateurs", () => {
    loggedIn.set(true);
    expect(serialize(run(adminGuard))).toBe('/dashboard');
    admin.set(true);
    expect(run(adminGuard)).toBe(true);
  });

  it("évite la page de connexion à quelqu'un de déjà connecté", () => {
    loggedIn.set(true);
    expect(serialize(run(guestGuard))).toBe('/dashboard');
  });
});
